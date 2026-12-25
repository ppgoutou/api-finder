package controller

import (
	"maps"
	"math"
	"net/http"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/billingexpr"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"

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
	// Hourly is the line's results in each of the last 24 clock hours,
	// oldest first; absent when it served nothing in them.
	Hourly []model.RouteLineHour `json:"hourly,omitempty"`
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

// modelRouteSpec is the model's price and each line's cost of one request at
// one value of the options that change the price, such as a resolution.
type modelRouteSpec struct {
	// Label joins the option values; empty when no option changes the price,
	// and for the row of the values no option list names.
	Label string `json:"label"`
	// Price is the sale price before the group ratio; absent for a model
	// without a per-request or expression price.
	Price *float64 `json:"price,omitempty"`
	// Costs is each costed line's supply cost, by channel id, without the
	// lines whose plugin does not take the row's option values.
	Costs map[int]float64 `json:"costs"`
	// Cards is how many video cards the request takes and CardCharge what
	// they bring in, for a model of the card pool at an option it offers.
	Cards      int      `json:"cards,omitempty"`
	CardCharge *float64 `json:"card_charge,omitempty"`
	// usage is the request the row prices.
	usage map[string]any
}

// maxModelRouteSpecs bounds the rows of a model with many priced options.
const maxModelRouteSpecs = 24

// modelRouteSpecs prices one request of the model at every value of its
// priced options: the usage example's quantities, or one unit of each usage
// field without reference media when the plugin gives no example.
func modelRouteSpecs(name string, facts map[string]any, costs map[int]float64, exprs map[int]string) []modelRouteSpec {
	expression, tiered := "", billing_setting.GetBillingMode(name) == billing_setting.BillingModeTieredExpr
	if tiered {
		expression, tiered = billing_setting.GetBillingExpr(name)
	}
	base := map[string]any{}
	for key, value := range facts {
		if _, text := value.(string); !text {
			base[key] = value
		}
	}
	if len(facts) == 0 {
		used := billingexpr.UsedUsageKeys(expression)
		for _, lineExpr := range exprs {
			maps.Copy(used, billingexpr.UsedUsageKeys(lineExpr))
		}
		for key := range used {
			if strings.HasPrefix(key, "input_") {
				base[key] = 0.0
			}
		}
	}
	variants, listed := model.RouteUsageVariants(name, base)
	if len(variants) > maxModelRouteSpecs {
		variants = variants[:maxModelRouteSpecs]
	}
	// Where no plugin lists the options, the usage without any is priced
	// too: an expression's last branch can be a value none names. It gets a
	// row of its own when no named value costs the same.
	if !listed && len(variants) > 0 && len(variants[0]) > len(base) {
		variants = append(variants, base)
	}
	specs := make([]modelRouteSpec, 0, len(variants))
	for _, variant := range variants {
		labels := make([]string, 0)
		for _, key := range slices.Sorted(maps.Keys(variant)) {
			if value, text := variant[key].(string); text {
				labels = append(labels, value)
			}
		}
		spec := modelRouteSpec{Label: strings.Join(labels, " · "), Costs: map[int]float64{}, usage: variant}
		if tiered {
			if price, ok := model.ExpressionRequestCost(expression, variant); ok {
				spec.Price = &price
			}
		} else if price, ok := ratio_setting.GetModelPrice(name, false); ok {
			spec.Price = &price
		}
		for channelID, cost := range costs {
			if !model.RouteLineTakes(name, channelID, variant) {
				continue
			}
			if lineExpr, ok := exprs[channelID]; ok {
				if priced, ok := model.ExpressionRequestCost(lineExpr, variant); ok {
					cost = priced
				}
			}
			spec.Costs[channelID] = cost
		}
		unnamed := len(variant) == len(base) && len(specs) > 0
		if unnamed && slices.ContainsFunc(specs, func(named modelRouteSpec) bool {
			samePrice := named.Price == nil && spec.Price == nil || named.Price != nil && spec.Price != nil && *named.Price == *spec.Price
			return samePrice && maps.Equal(named.Costs, spec.Costs)
		}) {
			continue
		}
		specs = append(specs, spec)
	}
	return specs
}

// cardCharge is what the cards of the row's request bring in, in the unit of
// its costs, each card at the least it is sold for, and how many cards that
// is. ok is false when the card pool does not offer the model at the row's
// resolution, or no pack is on sale.
func (spec modelRouteSpec) cardCharge(name string) (charge float64, cards int, ok bool) {
	value, onSale := model.VideoCardValue()
	if !onSale {
		return 0, 0, false
	}
	resolution, _ := spec.usage["resolution"].(string)
	perVideo, offered := operation_setting.GetVideoCardSetting().CardsFor(name, strings.ToLower(strings.TrimSpace(resolution)))
	if !offered {
		return 0, 0, false
	}
	cards = perVideo
	if videos, counted := spec.usage["videos"].(float64); counted && videos >= 1 && videos <= operation_setting.MaxVideoCardsPerVideo && videos == math.Trunc(videos) {
		cards *= int(videos)
	}
	return value / common.QuotaPerUnit * float64(cards), cards, true
}

type modelRouteView struct {
	ModelName string           `json:"model_name"`
	Route     model.ModelRoute `json:"route"`
	// Specs is the price and line costs at each priced option value.
	Specs []modelRouteSpec `json:"specs"`
	// GroupRatios is the price ratio of each user group the lines serve.
	GroupRatios map[string]float64 `json:"group_ratios"`
	// CardsAlone marks a model nobody pays for from the wallet: its margins
	// are those of its video cards, the same for every group.
	CardsAlone bool `json:"cards_alone,omitempty"`
	// Refusals24h counts the requests the margin floor refused in the last
	// 24 hours.
	Refusals24h int64 `json:"refusals_24h"`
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

// competingRouteLines lists, per model and user group, the channels that
// serve the model in the group. Lines compete only inside a group, so only
// groups with two or more of a model's lines are listed, and only models
// with such a group.
func competingRouteLines(channels []*model.Channel) map[string]map[string][]*model.Channel {
	competing := make(map[string]map[string][]*model.Channel)
	for _, channel := range channels {
		for _, name := range servedModels(channel) {
			if competing[name] == nil {
				competing[name] = make(map[string][]*model.Channel)
			}
			for _, group := range channel.GetGroups() {
				if group != "" {
					competing[name][group] = append(competing[name][group], channel)
				}
			}
		}
	}
	maps.DeleteFunc(competing, func(_ string, byGroup map[string][]*model.Channel) bool {
		maps.DeleteFunc(byGroup, func(_ string, lines []*model.Channel) bool { return len(lines) < 2 })
		return len(byGroup) == 0
	})
	return competing
}

// dropSingleLineRoutes removes the route of every model whose lines no longer
// compete in any group, so a line added later starts without old settings.
// A line paused for everyone stays paused while its channel still serves the
// model: dropping the route must not send it requests again. A disabled
// channel still counts as a line.
func dropSingleLineRoutes(channels []*model.Channel) error {
	competing := competingRouteLines(channels)
	for name, route := range model.GetModelRoutes() {
		if len(competing[name]) > 0 {
			continue
		}
		paused := slices.DeleteFunc(pausedOnly(route.Lines), func(line model.ModelRouteLine) bool {
			return !slices.ContainsFunc(channels, func(channel *model.Channel) bool {
				return channel.Id == line.ChannelID && slices.Contains(servedModels(channel), name)
			})
		})
		kept := model.ModelRoute{Mode: model.RouteModeDefault, Lines: paused}
		if route.Mode == kept.Mode && !route.HasOwnSettings() &&
			len(paused) > 0 && slices.Equal(route.Lines, paused) {
			continue
		}
		if err := saveModelRoute(name, kept); err != nil {
			return err
		}
	}
	return nil
}

// GetModelRoutes lists every model two or more channels serve in one user
// group, with each line's cost, recent results and the order the route gives
// them now.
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
	costs, examples, exprs := modelRouteCosts(rows, snapshots)
	refreshModelRouteCosts(rows, snapshots)
	// The routes stay editable when the results cannot be read.
	hourly, refusals, err := model.RouteLineHours(24)
	if err != nil {
		common.SysError(common.LogText("failed to read route line stats: %s", err.Error()))
	}
	generation := jsplugin.DefaultRegistry.Generation()

	serving := make(map[string][]*model.Channel)
	for _, channel := range channels {
		for _, name := range channel.GetModels() {
			if name = strings.TrimSpace(name); name != "" {
				serving[name] = append(serving[name], channel)
			}
		}
	}
	if err := dropSingleLineRoutes(channels); err != nil {
		common.SysError(common.LogText("failed to drop the routes of single-line models: %s", err.Error()))
	}
	competing := competingRouteLines(channels)
	routes := model.GetModelRoutes()
	names := slices.Sorted(maps.Keys(competing))

	views := make([]modelRouteView, 0, len(names))
	for _, name := range names {
		view := modelRouteView{ModelName: name, Route: routes[name].Normalized(), CostExample: examples[name],
			Lines: []modelRouteLineView{}, Orders: []modelRouteGroupOrder{},
			GroupRatios: map[string]float64{}, Refusals24h: refusals[name]}
		var facts map[string]any
		if plugin, ok := generation.GetByModel(name); ok {
			if _, usageExamples := plugin.Meta.UsageForModel(name); len(usageExamples) > 0 {
				facts = usageExamples[0].Facts
			}
		}
		view.Specs = modelRouteSpecs(name, facts, costs[name], exprs[name])
		view.CardsAlone = operation_setting.GetVideoCardSetting().SoldForCardsAlone(name)
		for i := range view.Specs {
			if charge, cards, ok := view.Specs[i].cardCharge(name); ok {
				view.Specs[i].Cards, view.Specs[i].CardCharge = cards, &charge
			}
		}
		shared := competing[name]
		priorities := make(map[int]int64)
		for _, channel := range serving[name] {
			line := modelRouteLineView{
				ChannelID: channel.Id, ChannelName: channel.Name,
				Enabled:  channel.Status == common.ChannelStatusEnabled,
				Priority: channel.GetPriority(), Weight: channel.GetWeight(),
				Success: model.ModelRouteSuccess(channel.Id, name),
				Hourly:  hourly[name][channel.Id],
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
			for _, group := range channel.GetGroups() {
				if group != "" {
					view.GroupRatios[group] = ratio_setting.GetGroupRatio(group)
				}
			}
		}
		for _, group := range slices.Sorted(maps.Keys(shared)) {
			route := view.Route.ForGroup(group)
			candidates := make([]int, 0, len(shared[group]))
			for _, channel := range shared[group] {
				if channel.Status == common.ChannelStatusEnabled {
					candidates = append(candidates, channel.Id)
				}
			}
			order := model.ModelRouteOrder(route, name, candidates, func(id int) int64 { return priorities[id] })
			view.Orders = append(view.Orders, modelRouteGroupOrder{Group: group, Order: order})
		}
		views = append(views, view)
	}
	common.ApiSuccess(c, views)
}

// pausedOnly keeps the paused lines of a route, the only line setting the
// default mode uses: it ranks every other line by its results.
func pausedOnly(lines []model.ModelRouteLine) []model.ModelRouteLine {
	paused := make([]model.ModelRouteLine, 0)
	for _, line := range lines {
		if line.Off {
			paused = append(paused, model.ModelRouteLine{ChannelID: line.ChannelID, Off: true, ResumeWhenHealthy: line.ResumeWhenHealthy})
		}
	}
	return paused
}

// SetModelRoute saves one model's route (saveModelRoute).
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
	route := request.ModelRoute.Normalized()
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
