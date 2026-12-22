package controller

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/service"
)

// lineResumeInterval is how often lines paused until their supplier recovers
// are checked against the supplier's model health.
const lineResumeInterval = 10 * time.Minute

// channelPluginKey is the task plugin a channel is bound to. It reads the
// setting column without GetSetting, which rewrites a malformed setting.
func channelPluginKey(channel *model.Channel) string {
	var binding dto.ChannelSettings
	if channel.Setting != nil && *channel.Setting != "" {
		_ = common.UnmarshalJsonStr(*channel.Setting, &binding)
	}
	return binding.TaskPluginKey
}

// reportsLineHealth reports whether the channel's supplier says which of its
// models are healthy, so a line on it can be paused until it recovers. Only
// MaxForAI does, on its price list.
func reportsLineHealth(channelID int) bool {
	channel, err := model.GetChannelById(channelID, false)
	return err == nil && channelPluginKey(channel) == maxforaiPluginKey
}

// fetchMaxforaiHealthy lists the site's models that take orders now: listed
// as ready and reported available.
func fetchMaxforaiHealthy(ctx context.Context, baseURL, key string) (map[string]bool, error) {
	ctx, cancel := context.WithTimeout(ctx, onboardingPriceFetchTimeout)
	defer cancel()
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, strings.TrimRight(baseURL, "/")+"/v1/pricing", nil)
	if err != nil {
		return nil, err
	}
	request.Header.Set("Authorization", "Bearer "+key)
	response, err := service.GetHttpClient().Do(request)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	body, err := io.ReadAll(io.LimitReader(response.Body, onboardingPriceMaxResponseBytes))
	if err != nil {
		return nil, err
	}
	var list struct {
		Data []struct {
			Model   string `json:"model"`
			Pricing struct {
				Status string `json:"status"`
			} `json:"pricing"`
			Health struct {
				Status string `json:"status"`
			} `json:"health"`
		} `json:"data"`
	}
	if response.StatusCode != http.StatusOK || common.Unmarshal(body, &list) != nil {
		return nil, fmt.Errorf("maxforai /v1/pricing returned HTTP %d", response.StatusCode)
	}
	if len(list.Data) == 0 {
		return nil, errors.New("maxforai lists no models")
	}
	healthy := make(map[string]bool, len(list.Data))
	for _, entry := range list.Data {
		// "operational" is the site's word for a model with recent orders
		// that went through; "available" for one without recent orders.
		healthy[entry.Model] = entry.Pricing.Status == "ready" && (entry.Health.Status == "available" || entry.Health.Status == "operational")
	}
	return healthy, nil
}

// resumingLines lists, per channel, the models whose line on it is paused
// until the supplier recovers.
func resumingLines() map[int][]string {
	waiting := make(map[int][]string)
	for name, route := range model.GetModelRoutes() {
		for _, line := range route.Lines {
			if line.Off && line.ResumeWhenHealthy {
				waiting[line.ChannelID] = append(waiting[line.ChannelID], name)
			}
		}
	}
	return waiting
}

// resumeHealthyLines turns back on every line paused until its supplier
// recovers whose model the supplier now reports healthy, and returns them
// as "model · channel name (channel id) · supplier model".
func resumeHealthyLines(ctx context.Context) ([]string, error) {
	generation := jsplugin.DefaultRegistry.Generation()
	var resumed []string
	var failures []error
	for channelID, names := range resumingLines() {
		channel, err := model.GetChannelById(channelID, true)
		if err != nil {
			failures = append(failures, fmt.Errorf("channel %d: %w", channelID, err))
			continue
		}
		if channelPluginKey(channel) != maxforaiPluginKey {
			continue
		}
		key := ""
		if keys := channel.GetKeys(); len(keys) > 0 {
			key = strings.TrimSpace(keys[0])
		}
		healthy, err := fetchMaxforaiHealthy(ctx, channel.GetBaseURL(), key)
		if err != nil {
			failures = append(failures, fmt.Errorf("channel %d: %w", channelID, err))
			continue
		}
		slices.Sort(names)
		for _, name := range names {
			upstream := upstreamModelName(generation, channel, name)
			if !healthy[upstream] {
				continue
			}
			route := model.GetModelRoutes()[name]
			at := slices.IndexFunc(route.Lines, func(line model.ModelRouteLine) bool { return line.ChannelID == channelID })
			if at < 0 || !route.Lines[at].Off || !route.Lines[at].ResumeWhenHealthy {
				continue
			}
			route.Lines = slices.Clone(route.Lines)
			route.Lines[at].Off, route.Lines[at].ResumeWhenHealthy = false, false
			if err := saveModelRoute(name, route); err != nil {
				failures = append(failures, fmt.Errorf("model %s channel %d: %w", name, channelID, err))
				continue
			}
			resumed = append(resumed, fmt.Sprintf("%s · %s（渠道 %d）· 上游 %s", name, channel.Name, channelID, upstream))
		}
	}
	slices.Sort(resumed)
	return resumed, errors.Join(failures...)
}

// lineResumeHandler runs the check every ten minutes while some line waits
// for its supplier to recover.
type lineResumeHandler struct{}

func (lineResumeHandler) Type() string { return model.SystemTaskTypeLineResume }

func (lineResumeHandler) Enabled() bool { return len(resumingLines()) > 0 }

func (lineResumeHandler) Interval() time.Duration { return lineResumeInterval }

func (lineResumeHandler) NewPayload() any { return nil }

func (lineResumeHandler) Run(ctx context.Context, task *model.SystemTask, runnerID string) {
	resumed, err := resumeHealthyLines(ctx)
	if len(resumed) > 0 {
		service.NotifyFeishu("line resume notice", "✅ 上游已恢复，线路已自动打开\n"+strings.Join(resumed, "\n"))
	}
	result := map[string]any{"resumed": resumed}
	if err != nil {
		common.SysLog(common.LogText("line resume check failed: %s", err.Error()))
		finishSystemTaskHandler(task, runnerID, model.SystemTaskStatusFailed, result, err)
		return
	}
	finishSystemTaskHandler(task, runnerID, model.SystemTaskStatusSucceeded, result, nil)
}
