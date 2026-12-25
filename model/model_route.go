package model

import (
	"cmp"
	"fmt"
	"maps"
	"math/rand"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/pkg/billingexpr"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
)

// Option keys of per-model routing. ModelRoutes is the admin's choice;
// ModelRouteCosts is each serving line's reference supply cost, rewritten by
// the supplier price check, so every node ranks lines the same way.
const (
	ModelRoutesOption     = "ModelRoutes"
	ModelRouteCostsOption = "ModelRouteCosts"
	// ModelRouteCostExprsOption holds the supply price expression of each
	// line priced by usage, so a cost-first route can price the request it
	// is routing (its resolution, its length) on every line.
	ModelRouteCostExprsOption = "ModelRouteCostExprs"
)

// Route modes. A model without a route follows the default mode.
const (
	RouteModeFailover = "failover"
	RouteModeWeighted = "weighted"
	// RouteModeTiered shares requests by weight among the lines of a tier and
	// goes on to the next tier once every line of this one failed.
	RouteModeTiered  = "tiered"
	RouteModeCost    = "cost"
	RouteModeSuccess = "success"
	RouteModeDefault = RouteModeSuccess
)

// Session modes a route can set in place of the session rules' own. An empty
// mode follows the rules.
const (
	RouteSessionOff    = "off"
	RouteSessionPrefer = "prefer"
	RouteSessionStrict = "strict"
)

const (
	// MaxRouteTier bounds the tiers of a tiered route.
	MaxRouteTier = 9
	// MaxRouteRetryTimes bounds a model's own retry count.
	MaxRouteRetryTimes = 99
)

var routeModes = []string{RouteModeFailover, RouteModeWeighted, RouteModeTiered, RouteModeCost, RouteModeSuccess}

// ModelRouteLine is one supplier line of a model's route. Lines are kept in
// the admin's order, which is the failover order and the tie-break of the
// ranked modes. An off line never serves the model. ResumeWhenHealthy marks
// an off line to be turned back on once its supplier reports the model
// healthy again.
type ModelRouteLine struct {
	ChannelID int `json:"channel_id"`
	Weight    int `json:"weight,omitempty"`
	// Tier is the line's place in a tiered route, 1 first; 0 counts as 1.
	Tier              int  `json:"tier,omitempty"`
	Off               bool `json:"off,omitempty"`
	ResumeWhenHealthy bool `json:"resume_when_healthy,omitempty"`
}

type ModelRoute struct {
	Mode  string           `json:"mode"`
	Lines []ModelRouteLine `json:"lines"`
	// MinMarginPercent replaces the routing settings' margin floor for this
	// model; nil follows it.
	MinMarginPercent *int `json:"min_margin_percent,omitempty"`
	// GroupRoutes gives the requests of a user group their own mode and turns
	// lines off for them alone, such as a stable line only for VIP.
	GroupRoutes map[string]ModelRouteGroup `json:"group_routes,omitempty"`
	// SessionMode replaces the session rules' mode for this model; empty
	// follows them.
	SessionMode string `json:"session_mode,omitempty"`
	// RetryTimes and MaxWaitSeconds replace the routing settings' values for
	// this model; nil follows them. 0 does not retry, and 0 is no wait limit.
	RetryTimes     *int `json:"retry_times,omitempty"`
	MaxWaitSeconds *int `json:"max_wait_seconds,omitempty"`
}

// HasOwnSettings reports whether the route sets anything besides its mode
// and lines.
func (r ModelRoute) HasOwnSettings() bool {
	return r.MinMarginPercent != nil || len(r.GroupRoutes) > 0 ||
		r.SessionMode != "" || r.RetryTimes != nil || r.MaxWaitSeconds != nil
}

// ModelRouteGroup is one user group's own take on a model's route: its mode
// and the lines it does not use, on top of the lines paused for everyone.
type ModelRouteGroup struct {
	Mode string `json:"mode"`
	Off  []int  `json:"off,omitempty"`
}

// Normalized is the route with the default mode wherever it names none, as a
// model without a route and routes saved before the default mode had a name do.
func (r ModelRoute) Normalized() ModelRoute {
	r.Mode = cmp.Or(r.Mode, RouteModeDefault)
	if len(r.GroupRoutes) == 0 {
		return r
	}
	groups := make(map[string]ModelRouteGroup, len(r.GroupRoutes))
	for group, override := range r.GroupRoutes {
		override.Mode = cmp.Or(override.Mode, RouteModeDefault)
		groups[group] = override
	}
	r.GroupRoutes = groups
	return r
}

// ForGroup is the route requests of a user group follow: the group's own
// mode and paused lines when it has them, the model's route otherwise.
func (r ModelRoute) ForGroup(group string) ModelRoute {
	override, ok := r.GroupRoutes[group]
	if !ok {
		return r
	}
	lines := make([]ModelRouteLine, 0, len(r.Lines))
	for _, line := range r.Lines {
		line.Off = line.Off || slices.Contains(override.Off, line.ChannelID)
		lines = append(lines, line)
	}
	r.Mode, r.Lines, r.GroupRoutes = override.Mode, lines, nil
	return r
}

// customized reports whether the admin set more than paused lines on the
// route: another mode, a margin floor or a user group's own route.
func (r ModelRoute) customized() bool {
	return r.Mode != RouteModeDefault || r.MinMarginPercent != nil || len(r.GroupRoutes) > 0
}

// pricesPerRequest reports whether some group's requests follow a
// cost-first route, the only mode that reads a request's usage.
func (r ModelRoute) pricesPerRequest() bool {
	if r.Mode == RouteModeCost {
		return true
	}
	for _, override := range r.GroupRoutes {
		if override.Mode == RouteModeCost {
			return true
		}
	}
	return false
}

var (
	modelRoutes         atomic.Pointer[map[string]ModelRoute]
	modelRouteCosts     atomic.Pointer[map[string]map[int]float64]
	modelRouteCostExprs atomic.Pointer[map[string]map[int]string]
)

// LoadModelRoutes replaces the routes in use with the stored option value.
func LoadModelRoutes(raw string) error {
	routes := map[string]ModelRoute{}
	if strings.TrimSpace(raw) != "" {
		if err := common.UnmarshalJsonStr(raw, &routes); err != nil {
			return err
		}
	}
	for name, route := range routes {
		routes[name] = route.Normalized()
	}
	if err := ValidateModelRoutes(routes); err != nil {
		return err
	}
	modelRoutes.Store(&routes)
	return nil
}

// LoadModelRouteCosts replaces the line costs used by cost-first routes.
func LoadModelRouteCosts(raw string) error {
	costs := map[string]map[int]float64{}
	if strings.TrimSpace(raw) != "" {
		if err := common.UnmarshalJsonStr(raw, &costs); err != nil {
			return err
		}
	}
	modelRouteCosts.Store(&costs)
	return nil
}

// LoadModelRouteCostExprs replaces the line supply expressions used to price
// each request on a cost-first route.
func LoadModelRouteCostExprs(raw string) error {
	exprs := map[string]map[int]string{}
	if strings.TrimSpace(raw) != "" {
		if err := common.UnmarshalJsonStr(raw, &exprs); err != nil {
			return err
		}
	}
	modelRouteCostExprs.Store(&exprs)
	return nil
}

func GetModelRouteCostExprs() map[string]map[int]string {
	if exprs := modelRouteCostExprs.Load(); exprs != nil {
		return maps.Clone(*exprs)
	}
	return map[string]map[int]string{}
}

// RoutesPricePerRequest reports whether the model has a cost-first route
// with a line priced by usage, the only routes that read a request's usage.
func RoutesPricePerRequest(modelName string) bool {
	if !modelRouteOf(modelName).pricesPerRequest() {
		return false
	}
	exprs := modelRouteCostExprs.Load()
	return exprs != nil && len((*exprs)[modelName]) > 0
}

// ExpressionRequestCost prices one request on a usage expression. A usage
// field the facts lack counts one unit; token expressions are priced on 1M
// input and 1M output tokens. A text fact takes the expression's own spelling
// of the value: requests are read in lower case, prices may test "2K".
func ExpressionRequestCost(expression string, facts map[string]any) (float64, bool) {
	used := billingexpr.UsedUsageKeys(expression)
	usage := maps.Clone(facts)
	if usage == nil {
		usage = map[string]any{}
	}
	for key := range used {
		if _, ok := usage[key]; !ok {
			usage[key] = 1.0
		}
	}
	for key, values := range billingexpr.UsageTextValues(expression) {
		text, ok := usage[key].(string)
		if !ok || slices.Contains(values, text) {
			continue
		}
		if index := slices.IndexFunc(values, func(value string) bool { return strings.EqualFold(value, text) }); index >= 0 {
			usage[key] = values[index]
		}
	}
	cost, _, err := billingexpr.RunExprWithRequest(expression,
		billingexpr.TokenParams{P: 1_000_000, C: 1_000_000, Len: 1_000_000},
		billingexpr.RequestInput{Usage: usage})
	if err != nil || cost < 0 {
		return 0, false
	}
	if len(used) == 0 {
		cost /= 1_000_000
	}
	return cost, true
}

// RouteUsageVariants is the request's usage once for each value a text usage
// field it leaves out can take, such as every resolution when it names none.
// The plugin that serves it fills in its own default, which the request does
// not show, so a line has to hold on each of them. The fields are the ones the
// model's price or its lines' costs test; their values are the options the
// plugins declare and still sell, or the tested ones when no plugin lists any.
// The request's usage alone when it names every such field.
//
// listed is true when plugins declare the options of every such field. No
// request can then take a value outside the variants. Pricing one anyway would
// compare the last branch of the price with the last branch of a cost, which
// may be different options: 480p on one side and 2K on the other.
func RouteUsageVariants(modelName string, usage map[string]any) (variants []map[string]any, listed bool) {
	tested := map[string][]string{}
	addOption := func(options map[string][]string, key, value string) {
		value = strings.TrimSpace(value)
		if _, named := usage[key]; !named && value != "" &&
			!slices.ContainsFunc(options[key], func(known string) bool { return strings.EqualFold(known, value) }) {
			options[key] = append(options[key], value)
		}
	}
	expressions := []string{}
	if expression, ok := billing_setting.GetBillingExpr(modelName); ok {
		expressions = append(expressions, expression)
	}
	if exprs := modelRouteCostExprs.Load(); exprs != nil {
		for _, channelID := range slices.Sorted(maps.Keys((*exprs)[modelName])) {
			expressions = append(expressions, (*exprs)[modelName][channelID])
		}
	}
	for _, expression := range expressions {
		for key, values := range billingexpr.UsageTextValues(expression) {
			for _, value := range values {
				addOption(tested, key, value)
			}
		}
	}

	declared := map[string][]string{}
	if len(tested) > 0 {
		schemas := []map[string]jsplugin.UsageFieldSchema{}
		for _, pricing := range GetPricing() {
			if pricing.ModelName != modelName {
				continue
			}
			schemas = append(schemas, pricing.BillingUsageSchema)
			for _, variant := range pricing.BillingPluginVariants {
				schemas = append(schemas, variant.BillingUsageSchema)
			}
			break
		}
		// The price list may show one plugin's options for all the lines.
		for _, plugin := range jsplugin.DefaultRegistry.Generation().PluginsByModel(modelName) {
			schema, _ := plugin.Meta.UsageForModel(modelName)
			schemas = append(schemas, schema)
		}
		withdrawn := GetModelWithdrawnOptions()[modelName]
		for _, schema := range schemas {
			for key := range tested {
				for _, value := range schema[key].Enum {
					if !slices.Contains(withdrawn[key], value) {
						addOption(declared, key, value)
					}
				}
			}
		}
	}
	listed = true
	options := tested
	for key := range tested {
		if len(declared[key]) > 0 {
			options[key] = declared[key]
		} else {
			listed = false
		}
	}

	variants = []map[string]any{usage}
	for _, key := range slices.Sorted(maps.Keys(options)) {
		expanded := make([]map[string]any, 0, len(variants)*len(options[key]))
		for _, variant := range variants {
			for _, value := range options[key] {
				next := maps.Clone(variant)
				if next == nil {
					next = map[string]any{}
				}
				next[key] = value
				expanded = append(expanded, next)
			}
		}
		variants = expanded
	}
	return variants, listed
}

// routeLineCosts is what each line of the model costs: the request's own
// price on lines priced by usage when the request's usage is known, the
// reference request's cost otherwise. Where the request leaves an option
// out, a line costs what its dearest value of that option does, among the
// values the line takes; a line that takes none of the request's values has
// no cost, as it refuses the request.
func routeLineCosts(modelName string, usage map[string]any) map[int]float64 {
	costs := GetModelRouteCosts()[modelName]
	if usage == nil {
		return costs
	}
	exprs := modelRouteCostExprs.Load()
	if exprs == nil || len((*exprs)[modelName]) == 0 {
		return costs
	}
	priced := maps.Clone(costs)
	if priced == nil {
		priced = map[int]float64{}
	}
	requestPriced := map[int]float64{}
	variants, listed := RouteUsageVariants(modelName, usage)
	if !listed {
		// The usage as sent is priced too: an option it leaves out then takes
		// an expression's last branch, a value no option list names.
		variants = append(variants, usage)
	}
	taken := map[int]bool{}
	for _, variant := range variants {
		for channelID, expression := range (*exprs)[modelName] {
			if !RouteLineTakes(modelName, channelID, variant) {
				continue
			}
			taken[channelID] = true
			cost, ok := ExpressionRequestCost(expression, variant)
			if !ok {
				continue
			}
			if previous, seen := requestPriced[channelID]; !seen || cost > previous {
				requestPriced[channelID] = cost
			}
		}
	}
	maps.Copy(priced, requestPriced)
	for channelID := range (*exprs)[modelName] {
		if !taken[channelID] {
			delete(priced, channelID)
		}
	}
	return priced
}

// RouteLineTakes reports whether a line's task plugin takes the option values
// a usage names for the model, such as its resolution. A plugin that lists
// the values of an option without this one refuses the request before it is
// sent, and the line's cost expression would price it on another value's
// branch. True where the channel, its plugin or the plugin's options for the
// model are not known.
func RouteLineTakes(modelName string, channelID int, usage map[string]any) bool {
	channel, err := CacheGetChannel(channelID)
	if err != nil || channel == nil {
		return true
	}
	plugin, ok := jsplugin.DefaultRegistry.Get(strings.TrimSpace(channel.GetSetting().TaskPluginKey))
	if !ok || !slices.Contains(plugin.Meta.Models, modelName) {
		return true
	}
	schema, _ := plugin.Meta.UsageForModel(modelName)
	for key, value := range usage {
		named, text := value.(string)
		options := schema[key].Enum
		if !text || len(options) == 0 {
			continue
		}
		if !slices.ContainsFunc(options, func(option string) bool { return strings.EqualFold(option, named) }) {
			return false
		}
	}
	return true
}

// RouteLineRequestCost is what one request costs on the line that served it,
// whatever the route says of the line now. perVideo is true when the line has
// one price for a video, which leaves the number of videos to the caller. A
// line priced by usage has no cost for a request that lacks a field it reads.
func RouteLineRequestCost(modelName string, channelID int, usage map[string]any) (cost float64, perVideo bool, ok bool) {
	if expression, byUsage := GetModelRouteCostExprs()[modelName][channelID]; byUsage {
		for key := range billingexpr.UsedUsageKeys(expression) {
			if _, given := usage[key]; !given {
				return 0, false, false
			}
		}
		cost, ok = ExpressionRequestCost(expression, usage)
		return cost, false, ok
	}
	cost, ok = GetModelRouteCosts()[modelName][channelID]
	return cost, true, ok && cost > 0
}

// RouteRequestLineCosts is what one request costs on each line of a model
// priced on the request's own usage where a line is priced by usage. Paused
// lines are left out.
func RouteRequestLineCosts(modelName string, usage map[string]any) map[int]float64 {
	// The stored map is shared, so prune a copy.
	costs := maps.Clone(routeLineCosts(modelName, usage))
	for _, line := range modelRouteOf(modelName).Lines {
		if line.Off {
			delete(costs, line.ChannelID)
		}
	}
	return costs
}

func ValidateModelRoutes(routes map[string]ModelRoute) error {
	for name, route := range routes {
		if strings.TrimSpace(name) == "" {
			return fmt.Errorf("route model name is empty")
		}
		if !slices.Contains(routeModes, route.Mode) {
			return fmt.Errorf("model %s: unknown route mode %q", name, route.Mode)
		}
		seen := make(map[int]bool, len(route.Lines))
		for _, line := range route.Lines {
			if line.ChannelID <= 0 || seen[line.ChannelID] {
				return fmt.Errorf("model %s: invalid or repeated channel %d", name, line.ChannelID)
			}
			if line.Tier < 0 || line.Tier > MaxRouteTier {
				return fmt.Errorf("model %s: channel %d has an invalid tier %d", name, line.ChannelID, line.Tier)
			}
			if line.Weight < 0 {
				return fmt.Errorf("model %s: channel %d has a negative weight", name, line.ChannelID)
			}
			seen[line.ChannelID] = true
		}
		if margin := route.MinMarginPercent; margin != nil && (*margin < 0 || *margin > system_setting.MaxModelRouteMinMarginPercent) {
			return fmt.Errorf("model %s: minimum margin %d%% is out of range", name, *margin)
		}
		if !slices.Contains([]string{"", RouteSessionOff, RouteSessionPrefer, RouteSessionStrict}, route.SessionMode) {
			return fmt.Errorf("model %s: unknown session mode %q", name, route.SessionMode)
		}
		if retries := route.RetryTimes; retries != nil && (*retries < 0 || *retries > MaxRouteRetryTimes) {
			return fmt.Errorf("model %s: retry count %d is out of range", name, *retries)
		}
		if wait := route.MaxWaitSeconds; wait != nil && (*wait < 0 || *wait > system_setting.MaxModelRouteMaxWaitSeconds) {
			return fmt.Errorf("model %s: longest wait %d is out of range", name, *wait)
		}
		for group, override := range route.GroupRoutes {
			if strings.TrimSpace(group) == "" || !slices.Contains(routeModes, override.Mode) {
				return fmt.Errorf("model %s: invalid route of group %q", name, group)
			}
			for _, id := range override.Off {
				if !seen[id] {
					return fmt.Errorf("model %s: group %s turns off channel %d the route does not list", name, group, id)
				}
			}
		}
	}
	return nil
}

// ModelRouteMinMargin is the least gross margin, as a fraction, a request
// of the model must earn on the line that serves it: the model's own floor
// when its route sets one, the routing settings' otherwise. ok is false when
// the model is not routed: a single line and no route of its own.
func ModelRouteMinMargin(modelName string) (floor float64, ok bool) {
	route := modelRouteOf(modelName)
	if !route.customized() && !hasCompetingLines(modelName) {
		return 0, false
	}
	if route.MinMarginPercent != nil {
		return float64(*route.MinMarginPercent) / 100, true
	}
	return system_setting.GetModelRouteSettings().MinMargin(), true
}

// ModelRouteRetryTimes is how many more lines a failed request of the model
// tries: the model's own count when its route sets one.
func ModelRouteRetryTimes(modelName string) int {
	if own := modelRouteOf(routedModelName(modelName)).RetryTimes; own != nil {
		return *own
	}
	return common.RetryTimes
}

// ModelRouteMaxWait is how long a request of the model may keep retrying, 0
// when unlimited: the model's own limit when its route sets one.
func ModelRouteMaxWait(modelName string) time.Duration {
	if own := modelRouteOf(routedModelName(modelName)).MaxWaitSeconds; own != nil {
		return time.Duration(*own) * time.Second
	}
	return system_setting.GetModelRouteSettings().MaxWait()
}

// ModelRouteSessionMode is the session mode the model's route sets, empty
// when it follows the session rules.
func ModelRouteSessionMode(modelName string) string {
	return modelRouteOf(routedModelName(modelName)).SessionMode
}

func GetModelRoutes() map[string]ModelRoute {
	if routes := modelRoutes.Load(); routes != nil {
		return maps.Clone(*routes)
	}
	return map[string]ModelRoute{}
}

func GetModelRouteCosts() map[string]map[int]float64 {
	if costs := modelRouteCosts.Load(); costs != nil {
		return maps.Clone(*costs)
	}
	return map[string]map[int]float64{}
}

// modelRouteOf is the route a model's requests follow: the stored one, or the
// default mode over all its lines.
func modelRouteOf(modelName string) ModelRoute {
	if routes := modelRoutes.Load(); routes != nil {
		if route, ok := (*routes)[modelName]; ok {
			return route
		}
	}
	return ModelRoute{Mode: RouteModeDefault}
}

// PausedRouteLines lists the channels the admin paused for a model's
// requests in a user group. A paused line never serves them, whatever the
// route mode.
func PausedRouteLines(modelName string, group string) map[int]bool {
	routes := modelRoutes.Load()
	if routes == nil {
		return nil
	}
	stored, ok := (*routes)[routedModelName(modelName)]
	if !ok {
		return nil
	}
	route := stored.ForGroup(group)
	paused := make(map[int]bool)
	for _, line := range route.Lines {
		if line.Off {
			paused[line.ChannelID] = true
		}
	}
	return paused
}

// hasStoredRoute reports whether the model has any stored route, one holding
// only paused lines included.
func hasStoredRoute(modelName string) bool {
	routes := modelRoutes.Load()
	if routes == nil {
		return false
	}
	_, ok := (*routes)[modelName]
	return ok
}

// routedModelName is the name the model's route is stored under: its own, or
// the normalized one its channels are matched by when only that has a route.
func routedModelName(modelName string) string {
	if matched := ratio_setting.RoutingMatchModelName(modelName); !hasStoredRoute(modelName) && hasStoredRoute(matched) {
		return matched
	}
	return modelName
}

type routeChoice struct {
	channelID int
	weight    int
}

// modelRouteTiers orders the candidate channels of a model by the route its
// requests in a user group follow.
func modelRouteTiers(modelName string, group string, candidates []int, priority func(int) int64, filters []dto.ChannelFilter) [][]routeChoice {
	usage, draw := routeRequestFacts(filters)
	return routeTiers(modelRouteOf(modelName).ForGroup(group), modelName, candidates, priority, usage, draw)
}

// routeRequestFacts is what the request's filters tell a route: its usage,
// if known, and its draw for the backup share, -1 when it has none.
func routeRequestFacts(filters []dto.ChannelFilter) (usage map[string]any, draw float64) {
	draw = -1
	for _, filter := range filters {
		switch filter.Kind {
		case dto.FilterRouteUsage:
			usage = filter.RouteUsage
		case dto.FilterRouteDraw:
			draw = filter.RouteDraw
		}
	}
	return usage, draw
}

// ModelRouteOrder is the channel order a route gives the candidates now: one
// group of channel ids per retry.
func ModelRouteOrder(route ModelRoute, modelName string, candidates []int, priority func(int) int64) [][]int {
	tiers := routeTiers(route, modelName, candidates, priority, nil, -1)
	order := make([][]int, 0, len(tiers))
	for _, tier := range tiers {
		ids := make([]int, 0, len(tier))
		for _, choice := range tier {
			ids = append(ids, choice.channelID)
		}
		order = append(order, ids)
	}
	return order
}

// routeTiers orders the candidate channels of a model by a route. A retry
// uses the first tier with a line the request has not tried (pickRouteChoice).
// Lines the route lists come first in the mode's order; a candidate it does
// not list yet, such as a channel added later, follows by its channel
// priority. A success-first route ranks unlisted lines with the rest, since
// as the default mode it usually lists none; lines with equal results then go
// by channel priority. An off line is dropped. A request whose draw falls in
// the backup share of a cost-first or success-first route starts on one of
// the other listed lines, and goes on to the first one on its retry.
func routeTiers(route ModelRoute, modelName string, candidates []int, priority func(int) int64, usage map[string]any, draw float64) (tiers [][]routeChoice) {
	listed := make([]ModelRouteLine, 0, len(route.Lines))
	known := make(map[int]bool, len(route.Lines))
	for _, line := range route.Lines {
		known[line.ChannelID] = true
		if !line.Off && slices.Contains(candidates, line.ChannelID) {
			listed = append(listed, line)
		}
	}
	unlisted := make([]int, 0)
	for _, id := range candidates {
		if !known[id] {
			unlisted = append(unlisted, id)
		}
	}
	slices.SortStableFunc(unlisted, func(a, b int) int {
		return cmp.Or(cmp.Compare(priority(b), priority(a)), cmp.Compare(a, b))
	})

	if route.Mode == RouteModeSuccess {
		for _, id := range unlisted {
			listed = append(listed, ModelRouteLine{ChannelID: id})
		}
		unlisted = nil
	}

	switch route.Mode {
	case RouteModeCost:
		rankLinesByCost(listed, modelName, routeLineCosts(modelName, usage))
	case RouteModeSuccess:
		slices.SortStableFunc(listed, func(a, b ModelRouteLine) int {
			return cmp.Compare(ModelRouteSuccess(b.ChannelID, modelName).Score(), ModelRouteSuccess(a.ChannelID, modelName).Score())
		})
	}
	if share := system_setting.GetModelRouteSettings().BackupShare(); (route.Mode == RouteModeCost || route.Mode == RouteModeSuccess) &&
		len(listed) > 1 && draw >= 0 && draw < share {
		backup := 1 + min(int(draw/share*float64(len(listed)-1)), len(listed)-2)
		chosen := listed[backup]
		listed = slices.Insert(slices.Delete(listed, backup, backup+1), 0, chosen)
	}

	switch route.Mode {
	case RouteModeWeighted, RouteModeTiered:
		// A weighted route is one tier. Lines under the success floor leave
		// their tier and share requests by the same rules after the others;
		// with every line under it, the split stays as set.
		steady, struggling := make(map[int][]routeChoice), make(map[int][]routeChoice)
		for _, line := range listed {
			tier := 1
			if route.Mode == RouteModeTiered {
				tier = max(line.Tier, 1)
			}
			byTier := steady
			if ModelRouteSuccess(line.ChannelID, modelName).underFloor() {
				byTier = struggling
			}
			byTier[tier] = append(byTier[tier], routeChoice{channelID: line.ChannelID, weight: line.Weight})
		}
		for _, byTier := range []map[int][]routeChoice{steady, struggling} {
			for _, tier := range slices.Sorted(maps.Keys(byTier)) {
				tiers = append(tiers, byTier[tier])
			}
		}
	default:
		for _, line := range listed {
			tiers = append(tiers, []routeChoice{{channelID: line.ChannelID}})
		}
	}
	for _, id := range unlisted {
		tiers = append(tiers, []routeChoice{{channelID: id}})
	}
	return tiers
}

// Cost bands of a cost-first route, in the order attempts use them.
const (
	costBandNearCheapest = iota // within the cost tolerance of the cheapest
	costBandPriced
	costBandUnpriced
	costBandStruggling // under the success floor, by cost among themselves
)

// rankLinesByCost orders a cost-first route's lines. A line whose success
// rate in the window is under the success floor, over enough attempts, goes
// last, so a cheap line that keeps failing does not cost the customer a
// failed round first. Among the rest, lines costing within the tolerance of
// the cheapest count as equally cheap and go by success rate, then the
// admin's order; the others go by cost, unpriced lines after them.
func rankLinesByCost(lines []ModelRouteLine, modelName string, costs map[int]float64) {
	tolerance := system_setting.GetModelRouteSettings().CostTolerance()
	success := make(map[int]RouteSuccess, len(lines))
	struggling := make(map[int]bool, len(lines))
	cheapest := -1.0
	for _, line := range lines {
		result := ModelRouteSuccess(line.ChannelID, modelName)
		success[line.ChannelID] = result
		struggling[line.ChannelID] = result.underFloor()
		if cost, known := costs[line.ChannelID]; known && !struggling[line.ChannelID] && (cheapest < 0 || cost < cheapest) {
			cheapest = cost
		}
	}
	band := func(id int) int {
		cost, known := costs[id]
		switch {
		case struggling[id]:
			return costBandStruggling
		case !known:
			return costBandUnpriced
		case tolerance > 0 && cost <= cheapest*(1+tolerance):
			return costBandNearCheapest
		default:
			return costBandPriced
		}
	}
	slices.SortStableFunc(lines, func(a, b ModelRouteLine) int {
		bandA, bandB := band(a.ChannelID), band(b.ChannelID)
		if bandA != bandB {
			return cmp.Compare(bandA, bandB)
		}
		if bandA == costBandNearCheapest {
			return cmp.Compare(success[b.ChannelID].Score(), success[a.ChannelID].Score())
		}
		costA, knownA := costs[a.ChannelID]
		costB, knownB := costs[b.ChannelID]
		if knownA != knownB {
			if knownA {
				return -1
			}
			return 1
		}
		return cmp.Compare(costA, costB)
	})
}

// pickRouteChoice draws a channel of the retry's tier by weight; a tier whose
// weights are all zero is drawn evenly. A request that names the lines it
// already tried goes to the first tier with another one instead: the ranking
// can change between its attempts, so the retry count alone could lead back
// to the line that just failed. With every line tried the count decides.
func pickRouteChoice(tiers [][]routeChoice, retry int, filters []dto.ChannelFilter) int {
	tried := make([]int, 0)
	for _, filter := range filters {
		if filter.Kind == dto.FilterRouteTried {
			tried = append(tried, filter.TriedChannelId)
		}
	}
	if len(tried) > 0 {
		for _, tier := range tiers {
			untried := slices.DeleteFunc(slices.Clone(tier), func(choice routeChoice) bool {
				return slices.Contains(tried, choice.channelID)
			})
			if len(untried) > 0 {
				tiers, retry = [][]routeChoice{untried}, 0
				break
			}
		}
	}
	tier := tiers[min(retry, len(tiers)-1)]
	total := 0
	for _, choice := range tier {
		total += choice.weight
	}
	if total == 0 {
		return tier[rand.Intn(len(tier))].channelID
	}
	draw := rand.Intn(total)
	for _, choice := range tier {
		draw -= choice.weight
		if draw < 0 {
			return choice.channelID
		}
	}
	return tier[len(tier)-1].channelID
}

// Success-first routes rank lines by their outcomes on this node over the
// success window the admin sets (an hour by default), kept in six buckets.
const routeStatBuckets = 6

// routeStatBucketSeconds is the length of one bucket for the current
// success window, at least a minute.
func routeStatBucketSeconds() int64 {
	return max(int64(system_setting.GetModelRouteSettings().SuccessWindow())*60/routeStatBuckets, 60)
}

type routeStatKey struct {
	channelID int
	model     string
}

type routeStatBucket struct {
	// size is the bucket length start counts in, so buckets kept from
	// before the window changed are not mixed in.
	size      int64
	start     int64
	successes int
	total     int
}

type routeStat struct {
	mu      sync.Mutex
	buckets [routeStatBuckets]routeStatBucket
}

var routeStats sync.Map

// RouteSuccess is one line's recent outcome count.
type RouteSuccess struct {
	Successes int `json:"successes"`
	Total     int `json:"total"`
}

// Score is the success rate with one success and one failure added, so a
// line with few results ranks near the middle rather than at either end.
func (s RouteSuccess) Score() float64 {
	return float64(s.Successes+1) / float64(s.Total+2)
}

// underFloor reports whether the success rate is under the success floor,
// over enough attempts to judge.
func (s RouteSuccess) underFloor() bool {
	settings := system_setting.GetModelRouteSettings()
	floor := settings.SuccessFloor()
	return floor > 0 && s.Total >= settings.SuccessFloorRequests() && float64(s.Successes) < floor*float64(s.Total)
}

// RecordModelRouteOutcome counts one finished attempt of a model on a channel.
func RecordModelRouteOutcome(channelID int, modelName string, success bool) {
	if channelID <= 0 || modelName == "" {
		return
	}
	value, _ := routeStats.LoadOrStore(routeStatKey{channelID: channelID, model: modelName}, &routeStat{})
	stat := value.(*routeStat)
	size := routeStatBucketSeconds()
	start := time.Now().Unix() / size
	stat.mu.Lock()
	defer stat.mu.Unlock()
	bucket := &stat.buckets[start%routeStatBuckets]
	if bucket.start != start || bucket.size != size {
		*bucket = routeStatBucket{size: size, start: start}
	}
	bucket.total++
	if success {
		bucket.successes++
	}
	hourly := RouteLineStat{Total: 1}
	if success {
		hourly.Successes = 1
	}
	addRouteLineStat(channelID, modelName, hourly)
}

// ModelRouteSuccess sums a line's outcomes over the success window.
func ModelRouteSuccess(channelID int, modelName string) RouteSuccess {
	value, ok := routeStats.Load(routeStatKey{channelID: channelID, model: modelName})
	if !ok {
		return RouteSuccess{}
	}
	stat := value.(*routeStat)
	size := routeStatBucketSeconds()
	oldest := time.Now().Unix()/size - routeStatBuckets + 1
	var result RouteSuccess
	stat.mu.Lock()
	defer stat.mu.Unlock()
	for _, bucket := range stat.buckets {
		if bucket.size == size && bucket.start >= oldest {
			result.Successes += bucket.successes
			result.Total += bucket.total
		}
	}
	return result
}
