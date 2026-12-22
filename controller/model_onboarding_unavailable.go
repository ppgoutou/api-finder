package controller

import (
	"errors"
	"maps"
	"net/http"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// Reasons shown on a model marked unavailable because its supplier reports
// it cannot serve it now. A listed model gets the first one and is listed
// again by the price check once the supplier serves it; the mark is cleared
// only while that text is still there, so a reason an administrator wrote
// over it is never undone. A hidden model gets the second one and waits for
// an administrator, who chose to hide it.
const (
	upstreamUnavailableReason       = "上游暂不可用，恢复后自动上线 / Temporarily unavailable upstream"
	upstreamUnavailableHiddenReason = "上游暂不可用 / Temporarily unavailable upstream"
)

// upstreamUnavailableLine is a serving supplier line whose model the supplier
// still lists but reports it cannot serve now. Nothing is changed for it: the
// admin marks the model unavailable on the model updates page.
type upstreamUnavailableLine struct {
	ModelName   string `json:"model_name"`
	ChannelID   int    `json:"channel_id"`
	ChannelName string `json:"channel_name"`
	// State is the supplier's word for it, such as "unavailable".
	State string `json:"state"`
	// OtherLines counts the model's other lines that still take requests.
	OtherLines int `json:"other_lines"`
}

// upstreamUnavailableLines lists the serving lines whose supplier reports the
// model down and that wait for review, in model then channel order. A line
// already paused, and a model already marked unavailable, are handled and
// left out. Other lines are the enabled channels serving the model that are
// neither paused nor reported down or dropped by their own supplier.
func upstreamUnavailableLines(lines map[string][]upstreamModelLine) ([]upstreamUnavailableLine, error) {
	down := make([]upstreamUnavailableLine, 0)
	routes := model.GetModelRoutes()
	for _, name := range slices.Sorted(maps.Keys(lines)) {
		for _, line := range lines[name] {
			paused := slices.ContainsFunc(routes[name].Lines, func(routed model.ModelRouteLine) bool { return routed.ChannelID == line.ChannelID && routed.Off })
			if line.Serving && line.State != "" && !paused {
				down = append(down, upstreamUnavailableLine{ModelName: name, ChannelID: line.ChannelID, ChannelName: line.ChannelName, State: line.State})
			}
		}
	}
	if len(down) == 0 {
		return down, nil
	}
	names := make([]string, 0, len(down))
	for _, line := range down {
		names = append(names, line.ModelName)
	}
	var marked []string
	if err := model.DB.Model(&model.Model{}).Where("model_name IN ? AND status = ?", names, model.ModelStatusUnavailable).Pluck("model_name", &marked).Error; err != nil {
		return nil, err
	}
	down = slices.DeleteFunc(down, func(line upstreamUnavailableLine) bool { return slices.Contains(marked, line.ModelName) })
	var enabled []*model.Channel
	if err := model.DB.Select("id", "models").Where("status = ?", common.ChannelStatusEnabled).Find(&enabled).Error; err != nil {
		return nil, err
	}
	for i := range down {
		name := down[i].ModelName
		for _, channel := range enabled {
			if !slices.Contains(servedModels(channel), name) {
				continue
			}
			paused := slices.ContainsFunc(routes[name].Lines, func(routed model.ModelRouteLine) bool { return routed.ChannelID == channel.Id && routed.Off })
			failing := slices.ContainsFunc(lines[name], func(line upstreamModelLine) bool {
				return line.ChannelID == channel.Id && line.Serving && (line.Gone || line.State != "")
			})
			if !paused && !failing {
				down[i].OtherLines++
			}
		}
	}
	return down, nil
}

// restoreUpstreamUnavailableModels lists again every model that carries the
// supplier-unavailable mark and has a serving line its supplier no longer
// reports down, and announces them.
func restoreUpstreamUnavailableModels(lines map[string][]upstreamModelLine) {
	var marked []string
	err := model.DB.Model(&model.Model{}).
		Where("status = ? AND unavailable_reason = ?", model.ModelStatusUnavailable, upstreamUnavailableReason).
		Pluck("model_name", &marked).Error
	if err != nil {
		common.SysError(common.LogText("failed to read the models marked unavailable upstream: %s", err.Error()))
		return
	}
	slices.Sort(marked)
	restored := make([]string, 0)
	for _, name := range marked {
		serves := slices.ContainsFunc(lines[name], func(line upstreamModelLine) bool { return line.Serving && !line.Gone && line.State == "" })
		if !serves {
			continue
		}
		if err := model.ClearModelOutOfStock(name, upstreamUnavailableReason); err != nil {
			common.SysError(common.LogText("failed to list model %s again after its supplier recovered: %s", name, err.Error()))
			continue
		}
		restored = append(restored, name)
	}
	if len(restored) > 0 {
		service.NotifyFeishu("upstream recovered notice", "✅ 上游已恢复，模型已自动恢复可用\n"+strings.Join(restored, "\n"))
	}
}

// MarkOnboardingUpstreamUnavailable handles a line whose supplier reports the
// model down. While another line still takes the model's requests only this
// line is paused, and reopened by itself when its supplier reports health.
// Otherwise the model's status becomes unavailable: it stays listed and its
// requests are refused before a channel is picked.
func MarkOnboardingUpstreamUnavailable(c *gin.Context) {
	request, ok := decodeModelLineRequest(c)
	if !ok {
		return
	}
	name := request.ModelName
	channels, err := upstreamPriceChannels()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	rows := upstreamPriceChannelRows(channels)
	snapshots := readOnboardingOption[map[string]upstreamPriceSnapshot](onboardingPriceSnapshotOption)
	waiting, err := upstreamUnavailableLines(upstreamModelLines(rows, snapshots, nil))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	at := slices.IndexFunc(waiting, func(line upstreamUnavailableLine) bool {
		return line.ModelName == name && line.ChannelID == request.ChannelID
	})
	if at < 0 {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("The supplier does not report this model unavailable on this channel"))
		return
	}
	otherLines := waiting[at].OtherLines > 0
	route := model.GetModelRoutes()[name]
	if otherLines {
		at := slices.IndexFunc(route.Lines, func(line model.ModelRouteLine) bool { return line.ChannelID == request.ChannelID })
		resume := reportsLineHealth(request.ChannelID)
		route.Lines = slices.Clone(route.Lines)
		if at >= 0 {
			route.Lines[at].Off, route.Lines[at].ResumeWhenHealthy = true, resume
		} else {
			route.Lines = append(route.Lines, model.ModelRouteLine{ChannelID: request.ChannelID, Off: true, ResumeWhenHealthy: resume})
		}
		if err := saveModelRoute(name, route); err != nil {
			common.ApiError(c, err)
			return
		}
	} else {
		var meta model.Model
		err := model.DB.Where("model_name = ?", name).First(&meta).Error
		switch {
		case errors.Is(err, gorm.ErrRecordNotFound):
			meta = model.Model{ModelName: name, Status: model.ModelStatusUnavailable, UnavailableReason: upstreamUnavailableReason}
			err = meta.Insert()
		case err == nil && meta.Status != model.ModelStatusUnavailable:
			reason := upstreamUnavailableReason
			if meta.Status == model.ModelStatusDisabled {
				reason = upstreamUnavailableHiddenReason
			}
			err = model.DB.Model(&model.Model{}).Where("id = ?", meta.Id).
				Updates(map[string]any{"status": model.ModelStatusUnavailable, "unavailable_reason": reason}).Error
		}
		if err != nil {
			common.ApiError(c, err)
			return
		}
		// The administrator's status wins over the breaker's own pauses.
		service.ClearModelBreaker(name)
		model.RefreshPricing()
	}
	recordManageAudit(c, "model.upstream_unavailable", map[string]any{"model": name, "channel_id": request.ChannelID, "line_paused": otherLines})
	respondUpstreamPriceReport(c, rows)
}
