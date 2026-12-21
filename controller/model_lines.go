package controller

import (
	"errors"
	"net/http"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/jsplugin"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

const modelLinesQueryMax = 200

// modelLineView is one supplier line behind a model on the model list.
type modelLineView struct {
	ChannelID   int    `json:"channel_id"`
	ChannelName string `json:"channel_name"`
	Enabled     bool   `json:"enabled"`
	// Groups are the user groups the channel serves.
	Groups []string `json:"groups"`
	// UpstreamModel is the name the supplier knows the model by.
	UpstreamModel string `json:"upstream_model"`
	// Cost is the line's supply cost of the reference request, in the
	// site's price unit, as the last supplier price check worked it out.
	Cost    *float64           `json:"cost,omitempty"`
	Success model.RouteSuccess `json:"success"`
	Paused  bool               `json:"paused"`
	// ResumeWhenHealthy: the paused line turns back on once the supplier
	// reports the model healthy. HealthReported: the supplier reports it, so
	// the line can be paused that way.
	ResumeWhenHealthy bool `json:"resume_when_healthy"`
	HealthReported    bool `json:"health_reported"`
	// Position is the attempt the route gives the line now, from 1, inside
	// the user groups it serves; 0 for a line that does not serve: disabled
	// or paused.
	Position int `json:"position"`
	// Routable tells whether a request of one of the line's groups can
	// pick another enabled line instead. A line alone in every group it
	// serves, such as a channel opened for one customer group, has no
	// alternative: routing modes and pausing do not apply to it.
	Routable bool `json:"routable"`
}

type modelLinesView struct {
	Mode  string          `json:"mode"`
	Lines []modelLineView `json:"lines"`
}

func lineChannels() ([]*model.Channel, error) {
	var channels []*model.Channel
	err := model.DB.Select("id", "name", "type", "status", "models", "group", "priority", "weight", "model_mapping", "setting").
		Order("id").Find(&channels).Error
	return channels, err
}

// upstreamModelName is the name the channel sends the model upstream as:
// the channel's own mapping first, then the name its plugin declares.
func upstreamModelName(generation *jsplugin.RoutingGeneration, channel *model.Channel, name string) string {
	if mapping := channel.GetModelMapping(); mapping != "" && mapping != "{}" {
		modelMap := make(map[string]string)
		if err := common.UnmarshalJsonStr(mapping, &modelMap); err == nil && strings.TrimSpace(modelMap[name]) != "" {
			return modelMap[name]
		}
	}
	for _, plugin := range channelPluginsForModel(generation, channel, name) {
		return plugin.Meta.UpstreamModel(name)
	}
	return name
}

// GetModelLines lists the supplier lines behind each requested model: what
// the supplier calls it, its cost and recent results, whether it is paused,
// and the attempt it gets now.
func GetModelLines(c *gin.Context) {
	names := make([]string, 0)
	for _, name := range c.QueryArray("model") {
		if name = strings.TrimSpace(name); name != "" && !slices.Contains(names, name) {
			names = append(names, name)
		}
	}
	if len(names) > modelLinesQueryMax {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid request parameter format"))
		return
	}
	channels, err := lineChannels()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	generation := jsplugin.DefaultRegistry.Generation()
	routes := model.GetModelRoutes()
	costs := model.GetModelRouteCosts()
	views := make(map[string]modelLinesView, len(names))
	for _, name := range names {
		route := routes[name]
		// Lines paused for every group; a group's own paused lines only
		// leave its own order.
		paused := model.PausedRouteLines(name, "")
		resuming := make(map[int]bool)
		for _, line := range route.Lines {
			resuming[line.ChannelID] = line.Off && line.ResumeWhenHealthy
		}
		view := modelLinesView{Mode: route.Mode, Lines: []modelLineView{}}
		byGroup := make(map[string][]int)
		priorities := make(map[int]int64)
		for _, channel := range channels {
			if !slices.Contains(servedModels(channel), name) {
				continue
			}
			line := modelLineView{
				ChannelID: channel.Id, ChannelName: channel.Name,
				Enabled:       channel.Status == common.ChannelStatusEnabled,
				Groups:        channel.GetGroups(),
				UpstreamModel: upstreamModelName(generation, channel, name),
				Success:       model.ModelRouteSuccess(channel.Id, name),
				Paused:        paused[channel.Id],
				// Health comes from the MaxForAI price list.
				ResumeWhenHealthy: paused[channel.Id] && resuming[channel.Id],
				HealthReported:    channelPluginKey(channel) == maxforaiPluginKey,
			}
			if cost, ok := costs[name][channel.Id]; ok {
				line.Cost = &cost
			}
			view.Lines = append(view.Lines, line)
			priorities[channel.Id] = channel.GetPriority()
			if line.Enabled && !line.Paused {
				for _, group := range line.Groups {
					byGroup[group] = append(byGroup[group], channel.Id)
				}
			}
		}
		enabledInGroup := map[string]int{}
		for _, line := range view.Lines {
			if !line.Enabled {
				continue
			}
			for _, group := range line.Groups {
				enabledInGroup[group]++
			}
		}
		for i := range view.Lines {
			line := &view.Lines[i]
			line.Routable = line.Enabled && slices.ContainsFunc(line.Groups, func(group string) bool { return enabledInGroup[group] > 1 })
		}
		// A request only picks among its own group's lines, so a line's
		// attempt is counted inside each group it serves; it shows its
		// earliest one.
		for group, candidates := range byGroup {
			order := route.ForGroup(group)
			if order.Mode == model.RouteModeDefault {
				order = model.ModelRoute{Mode: model.RouteModeFailover, Lines: order.Lines}
			}
			for at, tier := range model.ModelRouteOrder(order, name, candidates, func(id int) int64 { return priorities[id] }) {
				for _, id := range tier {
					index := slices.IndexFunc(view.Lines, func(line modelLineView) bool { return line.ChannelID == id })
					if index >= 0 && (view.Lines[index].Position == 0 || at+1 < view.Lines[index].Position) {
						view.Lines[index].Position = at + 1
					}
				}
			}
		}
		slices.SortStableFunc(view.Lines, func(a, b modelLineView) int {
			// Serving lines first, in the order they are tried.
			if (a.Position == 0) != (b.Position == 0) {
				if a.Position == 0 {
					return 1
				}
				return -1
			}
			return a.Position - b.Position
		})
		views[name] = view
	}
	common.ApiSuccess(c, views)
}

type modelLineRequest struct {
	ModelName string `json:"model_name"`
	ChannelID int    `json:"channel_id"`
	Paused    bool   `json:"paused"`
	// ResumeWhenHealthy, with Paused, turns the line back on once its
	// supplier reports the model healthy; only suppliers that report it.
	ResumeWhenHealthy bool `json:"resume_when_healthy"`
}

// decodeModelLineRequest reads the request and checks the channel serves the
// model.
func decodeModelLineRequest(c *gin.Context) (modelLineRequest, bool) {
	var request modelLineRequest
	if err := common.DecodeJson(c.Request.Body, &request); err != nil || strings.TrimSpace(request.ModelName) == "" || request.ChannelID <= 0 {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid request parameter format"))
		return request, false
	}
	request.ModelName = strings.TrimSpace(request.ModelName)
	channel, err := model.GetChannelById(request.ChannelID, false)
	if errors.Is(err, gorm.ErrRecordNotFound) || (err == nil && !slices.Contains(servedModels(channel), request.ModelName)) {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Channel {{id}} does not serve this model", map[string]any{"id": request.ChannelID}))
		return request, false
	}
	if err != nil {
		common.ApiError(c, err)
		return request, false
	}
	return request, true
}

// saveModelRoute stores one model's route; a default route keeps only its
// paused lines and goes when it pauses none.
func saveModelRoute(name string, route model.ModelRoute) error {
	routes := model.GetModelRoutes()
	if len(route.GroupRoutes) == 0 {
		route.GroupRoutes = nil
	}
	// A group's own route reads the line list, so the list stays whole.
	if route.Mode == model.RouteModeDefault && route.GroupRoutes == nil {
		route.Lines = pausedOnly(route.Lines)
	}
	if route.Mode == model.RouteModeDefault && len(route.Lines) == 0 && route.GroupRoutes == nil {
		delete(routes, name)
	} else {
		routes[name] = route
	}
	if err := model.ValidateModelRoutes(routes); err != nil {
		return err
	}
	encoded, err := common.Marshal(routes)
	if err != nil {
		return err
	}
	return model.UpdateOption(model.ModelRoutesOption, string(encoded))
}

// PauseModelLine stops or resumes one supplier line of a model without
// touching the channel: a paused line takes none of the model's requests.
func PauseModelLine(c *gin.Context) {
	request, ok := decodeModelLineRequest(c)
	if !ok {
		return
	}
	resume := request.Paused && request.ResumeWhenHealthy
	if resume && !reportsLineHealth(request.ChannelID) {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("This supplier does not report model health"))
		return
	}
	route := model.GetModelRoutes()[request.ModelName]
	at := slices.IndexFunc(route.Lines, func(line model.ModelRouteLine) bool { return line.ChannelID == request.ChannelID })
	switch {
	case at >= 0:
		route.Lines = slices.Clone(route.Lines)
		route.Lines[at].Off = request.Paused
		route.Lines[at].ResumeWhenHealthy = resume
	case request.Paused:
		route.Lines = append(slices.Clone(route.Lines), model.ModelRouteLine{ChannelID: request.ChannelID, Off: true, ResumeWhenHealthy: resume})
	}
	if err := saveModelRoute(request.ModelName, route); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, nil)
}

// RemoveModelLine takes the model off one channel, and the line out of the
// model's route. Adding the model to the channel again brings it back.
func RemoveModelLine(c *gin.Context) {
	request, ok := decodeModelLineRequest(c)
	if !ok {
		return
	}
	err := setChannelModels(request.ChannelID, func(served []string) []string {
		return slices.DeleteFunc(served, func(name string) bool { return name == request.ModelName })
	})
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if route, routed := model.GetModelRoutes()[request.ModelName]; routed {
		route.Lines = slices.DeleteFunc(slices.Clone(route.Lines), func(line model.ModelRouteLine) bool { return line.ChannelID == request.ChannelID })
		if err := saveModelRoute(request.ModelName, route); err != nil {
			common.ApiError(c, err)
			return
		}
	}
	model.InitChannelCache()
	model.RefreshPricing()
	common.ApiSuccess(c, nil)
}
