package controller

import (
	"context"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/usererror"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/system_setting"
)

const (
	feishuDigestFailedLimit = 5000
	feishuDigestTopLines    = 5
	feishuDigestTopUsers    = 3
)

// feishuDigestLine is one model on one channel failing one way.
type feishuDigestLine struct {
	ChannelId int
	Model     string
	Category  string
}

// feishuDigest is one period of the run digest: everything that happened and
// was handled without anyone, so the messages sent at once are only the ones
// someone has to act on.
type feishuDigest struct {
	Start     time.Time
	End       time.Time
	Submitted int64
	Succeeded int64
	Failed    int64
	// Ours counts failed tasks caused upstream or on our side, Customer those
	// the customer caused; cancelled tasks are in neither.
	Ours     int
	Customer int
	// Upstream counts the upstream failures that were retried, moved to
	// another line or paused by the breaker on their own.
	Upstream      map[feishuDigestLine]int
	UpstreamTotal int
	// Notes are the automatic actions other parts recorded for the digest.
	Notes []string
	// CustomerErrors counts customer-caused failed requests and tasks by kind.
	CustomerErrors map[string]int
	CustomerTotal  int
	CustomerUsers  map[string]int
}

// collectFeishuDigest counts the tasks of one period and sorts its failures
// into what was handled automatically and what the customers caused. A
// request tried more than once on one channel counts once.
func collectFeishuDigest(start, end time.Time, submitted int64, counts []model.TaskStatusCount, failedTasks []*model.Task, events []taskErrorEvent) feishuDigest {
	digest := feishuDigest{
		Start: start, End: end, Submitted: submitted,
		Upstream: map[feishuDigestLine]int{}, CustomerErrors: map[string]int{}, CustomerUsers: map[string]int{},
	}
	for _, count := range counts {
		switch count.Status {
		case model.TaskStatusSuccess:
			digest.Succeeded += count.Count
		case model.TaskStatusFailure:
			digest.Failed += count.Count
		}
	}
	for _, task := range failedTasks {
		if task.FinishTime < start.Unix() || task.FinishTime >= end.Unix() {
			continue
		}
		switch task.UserFailure().AlertSeverity() {
		case usererror.SeverityCritical, usererror.SeverityUpstream:
			digest.Ours++
		case usererror.SeverityUser:
			digest.Customer++
		}
	}
	counted := map[string]bool{}
	for _, event := range events {
		if event.At < start.Unix() || event.At >= end.Unix() {
			continue
		}
		if event.Source == taskErrorSourceRequest && event.RefId != "" {
			key := event.RefId + "|" + strconv.Itoa(event.ChannelId)
			if counted[key] {
				continue
			}
			counted[key] = true
		}
		category := event.Result.AlertCategory()
		switch event.Result.AlertSeverity() {
		case usererror.SeverityUpstream:
			if slices.Contains(realtimeUpstreamCategories, category) {
				continue
			}
			digest.Upstream[feishuDigestLine{ChannelId: event.ChannelId, Model: event.Model, Category: category}]++
			digest.UpstreamTotal++
		case usererror.SeverityUser:
			digest.CustomerErrors[category]++
			digest.CustomerTotal++
			digest.CustomerUsers[fmt.Sprintf("%s (#%d)", event.Username, event.UserId)]++
		}
	}
	return digest
}

func feishuDigestChannelName(channelId int) string {
	if channelId <= 0 {
		return "-"
	}
	if found, err := model.CacheGetChannel(channelId); err == nil && found != nil {
		return fmt.Sprintf("%s (#%d)", found.Name, channelId)
	}
	return "#" + strconv.Itoa(channelId)
}

func feishuDigestCategory(category string) string {
	return i18n.Translate(balanceAlertLanguage, "task_error_alert.category."+category, nil)
}

// feishuDigestText is the digest message, or "" when the period had nothing
// to tell.
func feishuDigestText(digest feishuDigest) string {
	finished := digest.Succeeded + digest.Failed
	if digest.Submitted == 0 && finished == 0 && digest.UpstreamTotal == 0 && len(digest.Notes) == 0 && digest.CustomerTotal == 0 {
		return ""
	}
	translate := func(key string, args map[string]any) string {
		return i18n.Translate(balanceAlertLanguage, key, args)
	}
	parts := []string{translate(i18n.MsgFeishuDigestTitle, map[string]any{
		"Period": service.FeishuClock(digest.Start, "01-02 15:04") + "–" + service.FeishuClock(digest.End, "15:04"),
	})}

	if digest.Submitted > 0 || finished > 0 {
		rate := "-"
		if finished > 0 {
			rate = fmt.Sprintf("%.1f%%", float64(digest.Succeeded)*100/float64(finished))
		}
		parts = append(parts, translate(i18n.MsgFeishuDigestTasks, map[string]any{
			"Submitted": digest.Submitted, "Finished": finished, "Rate": rate,
			"Failed": digest.Failed, "Ours": digest.Ours, "Customer": digest.Customer,
		}))
	}

	if digest.UpstreamTotal > 0 || len(digest.Notes) > 0 {
		var auto strings.Builder
		auto.WriteString(translate(i18n.MsgFeishuDigestAuto, nil))
		if digest.UpstreamTotal > 0 {
			labels := make(map[string]int, len(digest.Upstream))
			for line, count := range digest.Upstream {
				labels[fmt.Sprintf("%s · %s · %s", feishuDigestChannelName(line.ChannelId), line.Model, feishuDigestCategory(line.Category))] = count
			}
			auto.WriteString("\n· " + translate(i18n.MsgFeishuDigestUpstream, map[string]any{"Total": digest.UpstreamTotal}))
			for _, line := range rankAlertCounts(labels, feishuDigestTopLines) {
				auto.WriteString("\n  " + line)
			}
		}
		for _, note := range digest.Notes {
			auto.WriteString("\n· " + strings.ReplaceAll(note, "\n", "\n  "))
		}
		parts = append(parts, auto.String())
	}

	if digest.CustomerTotal > 0 {
		kinds := make([]string, 0, len(digest.CustomerErrors))
		for _, category := range usererror.AlertCategories {
			if count := digest.CustomerErrors[category]; count > 0 {
				kinds = append(kinds, fmt.Sprintf("%s %d", feishuDigestCategory(category), count))
			}
		}
		parts = append(parts, translate(i18n.MsgFeishuDigestCustomer, map[string]any{
			"Total": digest.CustomerTotal,
			"Kinds": strings.Join(kinds, "、"),
			"Users": topAlertCounts(digest.CustomerUsers, feishuDigestTopUsers),
		}))
	}
	return strings.Join(parts, "\n")
}

var (
	feishuDigestMu       sync.Mutex
	feishuDigestSentEnd  time.Time
	feishuBalanceSentEnd time.Time
)

// feishuBalanceReportEvery is how often the upstream balances go to the
// group, on their own and apart from the run digest.
const feishuBalanceReportEvery = time.Hour

// feishuBalanceReportText is the hourly upstream balance message, or "" when
// no balance has been read.
func feishuBalanceReportText(at time.Time, lines []string) string {
	if len(lines) == 0 {
		return ""
	}
	title := i18n.Translate(balanceAlertLanguage, i18n.MsgFeishuDigestBalances, map[string]any{"Time": service.FeishuClock(at, "01-02 15:04")})
	return title + "\n· " + strings.Join(lines, "\n· ")
}

// runFeishuBalanceReport sends the latest upstream balances once each hour
// ends. Like the digest, after a restart it waits for the hour under way.
func runFeishuBalanceReport(ctx context.Context) error {
	_, end := service.FeishuDigestWindow(time.Now(), feishuBalanceReportEvery)
	feishuDigestMu.Lock()
	defer feishuDigestMu.Unlock()
	if feishuBalanceSentEnd.IsZero() {
		feishuBalanceSentEnd = end
	}
	if !end.After(feishuBalanceSentEnd) {
		return nil
	}
	feishuBalanceSentEnd = end
	bot := system_setting.GetBalanceAlertSettings()
	if !bot.Enabled {
		return nil
	}
	text := feishuBalanceReportText(end, currentDigestBalanceLines(bot.Monitors))
	if text == "" || ctx.Err() != nil {
		return ctx.Err()
	}
	return service.SendFeishuText(bot.FeishuWebhookURL, bot.FeishuSignSecret, text)
}

// runFeishuDigest sends the digest of the last full period once it is over.
// After a restart it waits for the period under way to end, so no period is
// sent twice; notes recorded before the restart are lost.
func runFeishuDigest(ctx context.Context) (feishuDigestSummary, error) {
	alertSettings := system_setting.GetTaskErrorAlertSettings()
	start, end := service.FeishuDigestWindow(time.Now(), alertSettings.DigestInterval())
	feishuDigestMu.Lock()
	defer feishuDigestMu.Unlock()
	if feishuDigestSentEnd.IsZero() {
		feishuDigestSentEnd = end
	}
	if !end.After(feishuDigestSentEnd) {
		return feishuDigestSummary{}, nil
	}

	counts, err := model.CountTasksFinishedBetween(start.Unix(), end.Unix())
	if err != nil {
		return feishuDigestSummary{}, err
	}
	submitted, err := model.CountTasksCreatedBetween(start.Unix(), end.Unix())
	if err != nil {
		return feishuDigestSummary{}, err
	}
	failed := model.GetFailedTasksFinishedSince(start.Unix(), feishuDigestFailedLimit)
	events, err := loadTaskErrorEvents(start.Unix())
	if err != nil {
		return feishuDigestSummary{}, err
	}
	digest := collectFeishuDigest(start, end, submitted, counts, failed, events)
	bot := system_setting.GetBalanceAlertSettings()
	digest.Notes = service.TakeFeishuDigestNotes()
	feishuDigestSentEnd = end

	summary := feishuDigestSummary{Submitted: digest.Submitted, Succeeded: digest.Succeeded, Failed: digest.Failed}
	text := feishuDigestText(digest)
	if text == "" {
		return summary, nil
	}
	if ctx.Err() != nil {
		return summary, ctx.Err()
	}
	if err := service.SendFeishuText(bot.FeishuWebhookURL, bot.FeishuSignSecret, text); err != nil {
		return summary, err
	}
	summary.Sent = true
	return summary, nil
}

// feishuDigestHandler checks every minute and sends the run digest to the
// balance alert's Feishu bot when a period ends. It keeps the task type of
// the hourly task report it replaces.
type feishuDigestHandler struct{}

func (feishuDigestHandler) Type() string { return model.SystemTaskTypeTaskStats }

func (feishuDigestHandler) Enabled() bool {
	return system_setting.GetTaskErrorAlertSettings().HourlyStatsEnabled &&
		strings.TrimSpace(system_setting.GetBalanceAlertSettings().FeishuWebhookURL) != ""
}

func (feishuDigestHandler) Interval() time.Duration { return time.Minute }

func (feishuDigestHandler) NewPayload() any { return nil }

type feishuDigestSummary struct {
	Submitted int64 `json:"submitted"`
	Succeeded int64 `json:"succeeded"`
	Failed    int64 `json:"failed"`
	Sent      bool  `json:"sent"`
}

func (feishuDigestHandler) Run(ctx context.Context, task *model.SystemTask, runnerID string) {
	if err := runFeishuBalanceReport(ctx); err != nil {
		common.SysLog(common.LogText("failed to send upstream balance report: %s", err.Error()))
	}
	summary, err := runFeishuDigest(ctx)
	if err != nil {
		finishSystemTaskHandler(task, runnerID, model.SystemTaskStatusFailed, summary, err)
		return
	}
	finishSystemTaskHandler(task, runnerID, model.SystemTaskStatusSucceeded, summary, nil)
}
