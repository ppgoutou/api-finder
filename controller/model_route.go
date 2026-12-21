package controller

import (
	"maps"
	"net/http"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/billingexpr"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/setting/billing_setting"

	"github.com/gin-gonic/gin"
)

type modelRouteLineView struct {
	ChannelID   int    `json:"channel_id"`
	ChannelName string `json:"channel_name"`
	Enabled     bool   `json:"enabled"`
	Priority    int64  `json:"priority"`
	Weight      int    `json:"weight"`
	// Cost is the line's supply cost of the reference request, in the
	// site's price unit; absent before its supplier's prices were read.
	Cost    *float64           `json:"cost,omitempty"`
	Success model.RouteSuccess `json:"success"`
	// Groups are the user groups the channel serves. A request only picks
	// among the channels of its own group.
	Groups []string `json:"groups"`
	// Routable is false for a line that shares no group with another line
	// of the model, such as a channel set up for one customer's group: it
	// is the only choice there, so a route has nothing to decide for it.
	Routable bool `json:"routable"`
}

// modelRouteGroupOrder is the channel order one group's requests get.
type modelRouteGroupOrder struct {
	Group string  `json:"group"`
	Order [][]int `json:"order"`
}

type modelRouteView struct {
	ModelName string           `json:"model_name"`
	Route     model.ModelRoute `json:"route"`
	// CostExample names the usage the line costs were worked out for.
	CostExample string               `json:"cost_example,omitempty"`
	Lines       []modelRouteLineView `json:"lines"`
	// Orders is the channel order the route gives the enabled lines now,
	// for each group two or more lines serve.
	Orders []modelRouteGroupOrder `json:"orders"`
}

// routeChannels reads every channel with the fields routing needs.
func routeChannels() ([]*model.Channel, error) {
	var channels []*model.Channel
	err := model.DB.Select("id", "name", "status", "models", "group", "priority", "weight").Order("id").Find(&channels).Error
	return channels, err
}

// modelRouteCosts works out each serving line's supply cost of one reference
// request per model: the model's first usage example, or one unit of every
// usage field its expression reads. exprs keeps the supply expression of the
// lines priced by usage, for pricing each request on them.
func modelRouteCosts(rows []upstreamPriceChannel, snapshots map[string]upstreamPriceSnapshot) (costs map[string]map[int]float64, examples map[string]string, exprs map[string]map[int]string) {
	generation := jsplugin.DefaultRegistry.Generation()
	costs = make(map[string]map[int]float64)
	examples = make(map[string]string)
	exprs = make(map[string]map[int]string)
	for name, lines := range upstreamModelLines(rows, snapshots, nil) {
		facts := map[string]any{}
		if plugin, ok := generation.GetByModel(name); ok {
			if _, usageExamples := plugin.Meta.UsageForModel(name); len(usageExamples) > 0 {
				maps.Copy(facts, usageExamples[0].Facts)
				examples[name] = usageExamples[0].Label
			}
		}
		for _, line := range lines {
			pricing := line.Latest
			if len(pricing) == 0 {
				pricing = line.Baseline
			}
			if !line.Serving || len(pricing) == 0 {
				continue
			}
			cost, ok := referenceRequestCost(pricing, facts)
			if !ok {
				continue
			}
			if costs[name] == nil {
				costs[name] = make(map[int]float64)
			}
			costs[name][line.ChannelID] = cost
			if expression, ok := pricing["billing_setting.billing_expr"].(string); ok && len(billingexpr.UsedUsageKeys(expression)) > 0 {
				if exprs[name] == nil {
					exprs[name] = make(map[int]string)
				}
				exprs[name][line.ChannelID] = expression
			}
		}
	}
	addSupplyPriceLineCosts(costs, examples, exprs)
	return costs, examples, exprs
}

// addSupplyPriceLineCosts costs a serving line whose supplier lists no price
// for the model (a per-video deal line, say) at the supply price under the
// model's own price: the markup's line when it names one, else the model's
// only line still without a cost. Lines priced from a supplier list keep
// that price.
func addSupplyPriceLineCosts(costs map[string]map[int]float64, examples map[string]string, exprs map[string]map[int]string) {
	channels, err := routeChannels()
	if err != nil {
		common.SysError(common.LogText("failed to read channels for route costs: %s", err.Error()))
		return
	}
	unpriced := make(map[string][]int)
	for _, channel := range channels {
		for _, name := range channel.GetModels() {
			name = strings.TrimSpace(name)
			if _, priced := costs[name][channel.Id]; name != "" && !priced && !slices.Contains(unpriced[name], channel.Id) {
				unpriced[name] = append(unpriced[name], channel.Id)
			}
		}
	}
	generation := jsplugin.DefaultRegistry.Generation()
	for name, channelIDs := range unpriced {
		supply, ok := model.GetCurrentSupplyPrice(name)
		if !ok {
			continue
		}
		channelID := supply.ChannelID
		if channelID == 0 {
			if len(channelIDs) != 1 {
				continue
			}
			channelID = channelIDs[0]
		}
		if !slices.Contains(channelIDs, channelID) {
			continue
		}
		pricing := model.PricingValues{}
		if supply.Fixed() {
			pricing["ModelPrice"] = supply.BasePrice
		} else {
			pricing["billing_setting.billing_mode"] = billing_setting.BillingModeTieredExpr
			pricing["billing_setting.billing_expr"] = supply.BaseExpr
		}
		facts := map[string]any{}
		if plugin, found := generation.GetByModel(name); found {
			if _, usageExamples := plugin.Meta.UsageForModel(name); len(usageExamples) > 0 {
				maps.Copy(facts, usageExamples[0].Facts)
				examples[name] = usageExamples[0].Label
			}
		}
		cost, ok := referenceRequestCost(pricing, facts)
		if !ok {
			continue
		}
		if costs[name] == nil {
			costs[name] = make(map[int]float64)
		}
		costs[name][channelID] = cost
		if !supply.Fixed() && len(billingexpr.UsedUsageKeys(supply.BaseExpr)) > 0 {
			if exprs[name] == nil {
				exprs[name] = make(map[int]string)
			}
			exprs[name][channelID] = supply.BaseExpr
		}
	}
}

// referenceRequestCost prices one request: a per-request price as it is, an
// expression on the given usage facts with one unit for each field they
// lack. Token expressions are priced on 1M input and 1M output tokens.
func referenceRequestCost(pricing model.PricingValues, facts map[string]any) (float64, bool) {
	if expression, ok := pricing["billing_setting.billing_expr"].(string); ok && strings.TrimSpace(expression) != "" {
		return model.ExpressionRequestCost(expression, facts)
	}
	if price, ok := pricing["ModelPrice"].(float64); ok {
		return price, true
	}
	return 0, false
}

// refreshModelRouteCosts stores the line costs cost-first routes rank by,
// when they changed.
func refreshModelRouteCosts(rows []upstreamPriceChannel, snapshots map[string]upstreamPriceSnapshot) {
	costs, _, exprs := modelRouteCosts(rows, snapshots)
	if !maps.EqualFunc(costs, model.GetModelRouteCosts(), maps.Equal) {
		saveRouteOption(model.ModelRouteCostsOption, costs)
	}
	if !maps.EqualFunc(exprs, model.GetModelRouteCostExprs(), maps.Equal) {
		saveRouteOption(model.ModelRouteCostExprsOption, exprs)
	}
}

func saveRouteOption(key string, value any) {
	encoded, err := common.Marshal(value)
	if err == nil {
		err = model.UpdateOption(key, string(encoded))
	}
	if err != nil {
		common.SysError(common.LogText("failed to save model route costs: %s", err.Error()))
	}
}

// GetModelRoutes lists every model two or more channels serve, and every
// model with a route, with each line's cost, recent results and the order
// the route gives them now.
func GetModelRoutes(c *gin.Context) {
	channels, err := routeChannels()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	priceChannels, err := upstreamPriceChannels()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	snapshots := readOnboardingOption[map[string]upstreamPriceSnapshot](onboardingPriceSnapshotOption)
	rows := upstreamPriceChannelRows(priceChannels)
	costs, examples, _ := modelRouteCosts(rows, snapshots)
	refreshModelRouteCosts(rows, snapshots)

	serving := make(map[string][]*model.Channel)
	for _, channel := range channels {
		for _, name := range channel.GetModels() {
			if name = strings.TrimSpace(name); name != "" {
				serving[name] = append(serving[name], channel)
			}
		}
	}
	// Lines compete only inside a group, so a model has something to route
	// when one group has two or more of its lines.
	groupLines := func(name string) map[string][]*model.Channel {
		byGroup := make(map[string][]*model.Channel)
		for _, channel := range serving[name] {
			for _, group := range channel.GetGroups() {
				if group != "" {
					byGroup[group] = append(byGroup[group], channel)
				}
			}
		}
		maps.DeleteFunc(byGroup, func(_ string, lines []*model.Channel) bool { return len(lines) < 2 })
		return byGroup
	}
	routes := model.GetModelRoutes()
	names := make([]string, 0)
	for name := range serving {
		if _, routed := routes[name]; routed || len(groupLines(name)) > 0 {
			names = append(names, name)
		}
	}
	for name := range routes {
		if _, ok := serving[name]; !ok {
			names = append(names, name)
		}
	}
	slices.Sort(names)

	views := make([]modelRouteView, 0, len(names))
	for _, name := range names {
		view := modelRouteView{ModelName: name, Route: routes[name], CostExample: examples[name],
			Lines: []modelRouteLineView{}, Orders: []modelRouteGroupOrder{}}
		shared := groupLines(name)
		priorities := make(map[int]int64)
		for _, channel := range serving[name] {
			line := modelRouteLineView{
				ChannelID: channel.Id, ChannelName: channel.Name,
				Enabled:  channel.Status == common.ChannelStatusEnabled,
				Priority: channel.GetPriority(), Weight: channel.GetWeight(),
				Success: model.ModelRouteSuccess(channel.Id, name),
				Groups:  channel.GetGroups(),
				Routable: slices.ContainsFunc(channel.GetGroups(), func(group string) bool {
					return len(shared[group]) > 0
				}),
			}
			if cost, ok := costs[name][channel.Id]; ok {
				line.Cost = &cost
			}
			view.Lines = append(view.Lines, line)
			priorities[channel.Id] = channel.GetPriority()
		}
		for _, group := range slices.Sorted(maps.Keys(shared)) {
			route := view.Route.ForGroup(group)
			if route.Mode == model.RouteModeDefault {
				// Without a route the channels' own priority decides; show it
				// as the failover order it amounts to, less the paused lines.
				route = model.ModelRoute{Mode: model.RouteModeFailover, Lines: pausedOnly(route.Lines)}
			}
			candidates := make([]int, 0, len(shared[group]))
			for _, channel := range shared[group] {
				if channel.Status == common.ChannelStatusEnabled {
					candidates = append(candidates, channel.Id)
				}
			}
			view.Orders = append(view.Orders, modelRouteGroupOrder{
				Group: group,
				Order: model.ModelRouteOrder(route, name, candidates, func(id int) int64 { return priorities[id] }),
			})
		}
		views = append(views, view)
	}
	common.ApiSuccess(c, views)
}

// pausedOnly keeps the paused lines of a route, the only line setting the
// default mode uses.
func pausedOnly(lines []model.ModelRouteLine) []model.ModelRouteLine {
	paused := make([]model.ModelRouteLine, 0)
	for _, line := range lines {
		if line.Off {
			paused = append(paused, model.ModelRouteLine{ChannelID: line.ChannelID, Off: true, ResumeWhenHealthy: line.ResumeWhenHealthy})
		}
	}
	return paused
}

// SetModelRoute saves one model's route; the default mode keeps only its
// paused lines, and is removed when it pauses none.
func SetModelRoute(c *gin.Context) {
	var request struct {
		ModelName string `json:"model_name"`
		model.ModelRoute
	}
	if err := common.DecodeJson(c.Request.Body, &request); err != nil || strings.TrimSpace(request.ModelName) == "" {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid request parameter format"))
		return
	}
	name := strings.TrimSpace(request.ModelName)
	route := request.ModelRoute
	if route.Lines == nil {
		route.Lines = []model.ModelRouteLine{}
	}
	channels, err := routeChannels()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	for _, line := range route.Lines {
		servesModel := slices.ContainsFunc(channels, func(channel *model.Channel) bool {
			return channel.Id == line.ChannelID && slices.ContainsFunc(channel.GetModels(), func(served string) bool {
				return strings.TrimSpace(served) == name
			})
		})
		if !servesModel {
			common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Channel {{id}} does not serve this model", map[string]any{"id": line.ChannelID}))
			return
		}
	}
	routes := model.GetModelRoutes()
	// The route editor does not send the auto resume mark; a line that stays
	// paused keeps it.
	route.Lines = slices.Clone(route.Lines)
	for i, line := range route.Lines {
		stored := slices.IndexFunc(routes[name].Lines, func(old model.ModelRouteLine) bool { return old.ChannelID == line.ChannelID })
		if line.Off && stored >= 0 && routes[name].Lines[stored].Off {
			route.Lines[i].ResumeWhenHealthy = route.Lines[i].ResumeWhenHealthy || routes[name].Lines[stored].ResumeWhenHealthy
		}
		if !line.Off {
			route.Lines[i].ResumeWhenHealthy = false
		}
	}
	routes[name] = route
	if err := model.ValidateModelRoutes(routes); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid route settings"))
		return
	}
	if err := saveModelRoute(name, route); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, route)
}
