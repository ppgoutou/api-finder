package service

import (
	"fmt"
	"maps"
	"math"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"

	"github.com/bytedance/gopkg/util/gopool"
	"github.com/gin-gonic/gin"
)

// contextKeyRouteMargin holds the margin floor's decision on a request it
// kept off at least one line.
const contextKeyRouteMargin = "route_margin_decision"

// RouteMarginDecision is what the margin floor decided on one request, kept
// for the admin's log: each line's gross margin on this request's price.
type RouteMarginDecision struct {
	Floor float64           `json:"floor"`
	Lines []RouteMarginLine `json:"lines"`
}

type RouteMarginLine struct {
	ChannelID int     `json:"channel_id"`
	Margin    float64 `json:"margin"`
	Excluded  bool    `json:"excluded,omitempty"`
}

// AddRouteMarginFilter keeps a routed model's request off every line that
// would earn less than the minimum margin on it: the customer's price of
// this request, by their group or partner margin, against what the request
// costs on the line. A request no line can serve at the floor fails rather
// than run at a loss, retries and backups included. A margin-priced partner's
// request also keeps off lines under the partner's margin while at least one
// line earns it; when none does, the partner's price is raised to it by the
// partner price task, and the site's floor alone applies meanwhile. A request
// paid with video cards is judged on what its cards sell for, and only while
// the card pool is set to stop at a loss.
func AddRouteMarginFilter(c *gin.Context, modelName string) {
	if c == nil {
		return
	}
	floor, routed := model.ModelRouteMinMargin(modelName)
	partnerFloor := 0.0
	if partner, ok := operation_setting.GetPartnerPricing(common.GetContextKeyString(c, constant.ContextKeyUserGroup)); ok && partner.PricesModel(modelName) {
		partnerFloor = partner.ModelFloor(modelName)
	}
	if !routed || max(floor, partnerFloor) <= 0 {
		return
	}
	usage := requestRouteUsage(c)
	if usage == nil {
		return
	}
	cardSetting := operation_setting.GetVideoCardSetting()
	_, cardModel := cardSetting.Pool[modelName]
	paidWithCards := cardModel && model.VideoCardsOpenTo(c.GetInt("id"))
	cardValue := 0.0
	if paidWithCards {
		value, onSale := model.VideoCardValue()
		if !onSale || !cardSetting.StopAtLoss {
			return
		}
		cardValue = value / common.QuotaPerUnit
	}
	// A request that leaves an option such as the resolution out is served at
	// the plugin's default, which it does not show, so a line must earn the
	// floor at every value: its margin here is its lowest one.
	margins := map[int]float64{}
	lowestCharge := 0.0
	variants, _ := model.RouteUsageVariants(modelName, usage)
	for _, variant := range variants {
		costs := model.RouteRequestLineCosts(modelName, variant)
		if len(costs) == 0 {
			return
		}
		charge, ok := 0.0, false
		if paidWithCards {
			resolution, videos := videoCardUsage(variant)
			cards, offered := cardSetting.CardsFor(modelName, resolution)
			if !offered {
				// The request is refused at this option, on any line.
				continue
			}
			charge, ok = cardValue*float64(cards*videos), true
		} else {
			charge, ok = routeRequestCharge(c, modelName, variant)
		}
		if !ok || charge <= 0 {
			return
		}
		if lowestCharge == 0 || charge < lowestCharge {
			lowestCharge = charge
		}
		for channelID, cost := range costs {
			margin := 1 - cost/charge
			if previous, seen := margins[channelID]; !seen || margin < previous {
				margins[channelID] = margin
			}
		}
	}
	if partnerFloor > floor {
		for _, margin := range margins {
			if margin >= partnerFloor {
				floor = partnerFloor
				break
			}
		}
	}
	if floor <= 0 {
		return
	}
	decision := &RouteMarginDecision{Floor: floor}
	excluded := make([]int, 0, len(margins))
	for _, channelID := range slices.Sorted(maps.Keys(margins)) {
		line := RouteMarginLine{ChannelID: channelID, Margin: math.Round(margins[channelID]*10000) / 10000}
		if margins[channelID] < floor {
			line.Excluded = true
			excluded = append(excluded, channelID)
		}
		decision.Lines = append(decision.Lines, line)
	}
	if len(excluded) == 0 {
		return
	}
	c.Set(contextKeyRouteMargin, decision)
	logger.LogInfo(c, common.LogText("route margin floor keeps %s off channels %v: request price %.6f, floor %.0f%%", modelName, excluded, lowestCharge, floor*100))
	GetChannelConstraints(c).AddFilter(dto.ChannelFilter{Kind: dto.FilterRouteMargin, ExcludedChannelIds: excluded})
}

// RouteMarginDecisionOf is the margin floor's decision on the request, nil
// when it kept the request off no line.
func RouteMarginDecisionOf(c *gin.Context) *RouteMarginDecision {
	if c == nil {
		return nil
	}
	decision, _ := c.Get(contextKeyRouteMargin)
	found, _ := decision.(*RouteMarginDecision)
	return found
}

// RouteMarginExcluded reports whether the margin floor kept the request off
// any line.
func RouteMarginExcluded(c *gin.Context) bool {
	return RouteMarginDecisionOf(c) != nil
}

// routeMarginRefusals counts, per model, the requests the margin floor
// failed in the current clock hour on this node.
var routeMarginRefusals = struct {
	sync.Mutex
	byModel map[string]*routeMarginRefusalCount
}{byModel: map[string]*routeMarginRefusalCount{}}

type routeMarginRefusalCount struct {
	hour  int64
	count int
}

// RecordRouteMarginRefusal counts a request the margin floor failed, and
// tells the Feishu bot once a model's refusals in one hour reach the alert
// threshold, with each line's margin on the latest one.
func RecordRouteMarginRefusal(c *gin.Context, modelName string) {
	decision := RouteMarginDecisionOf(c)
	if decision == nil {
		return
	}
	model.RecordRouteMarginRefusalStat(modelName)
	threshold := system_setting.GetModelRouteSettings().MarginAlertPerHour
	if threshold <= 0 {
		return
	}
	hour := time.Now().Unix() / 3600
	routeMarginRefusals.Lock()
	counter := routeMarginRefusals.byModel[modelName]
	if counter == nil || counter.hour != hour {
		counter = &routeMarginRefusalCount{hour: hour}
		routeMarginRefusals.byModel[modelName] = counter
	}
	counter.count++
	reached := counter.count == threshold
	routeMarginRefusals.Unlock()
	if !reached {
		return
	}
	lines := make([]string, 0, len(decision.Lines))
	for _, line := range decision.Lines {
		lines = append(lines, fmt.Sprintf("%s %.1f%%", modelBreakerChannelName(line.ChannelID), line.Margin*100))
	}
	notifyModelBreaker(i18n.Translate(modelBreakerNoticeLanguage, i18n.MsgRouteMarginAlert, map[string]any{
		"System": common.SystemName,
		"Model":  modelName,
		"Count":  threshold,
		"Floor":  int(math.Round(decision.Floor * 100)),
		"Lines":  strings.Join(lines, "; "),
	}))
}

// routeRequestCharge is what the customer pays for the request, in the same
// unit as line costs: the model's price on the request's usage times the
// group ratio. A margin-priced partner pays the price set for it. An auto
// group takes its cheapest group, so the floor holds whichever group serves.
func routeRequestCharge(c *gin.Context, modelName string, usage map[string]any) (float64, bool) {
	userGroup := common.GetContextKeyString(c, constant.ContextKeyUserGroup)
	if price, ok := model.PartnerModelPrice(userGroup, modelName); ok {
		if price.Fixed() {
			return price.BasePrice, true
		}
		return model.ExpressionRequestCost(price.BaseExpr, usage)
	}

	var base float64
	if billing_setting.GetBillingMode(modelName) == billing_setting.BillingModeTieredExpr {
		expression, ok := billing_setting.GetBillingExpr(modelName)
		if !ok {
			return 0, false
		}
		if base, ok = model.ExpressionRequestCost(expression, usage); !ok {
			return 0, false
		}
	} else {
		price, ok := ratio_setting.GetModelPrice(modelName, false)
		if !ok {
			return 0, false
		}
		base = price
	}

	groups := []string{common.GetContextKeyString(c, constant.ContextKeyUsingGroup)}
	if groups[0] == "auto" {
		groups = GetRequestAutoGroups(c, userGroup)
	}
	ratio := -1.0
	for _, group := range groups {
		groupRatio, special := ratio_setting.GetGroupGroupRatio(userGroup, group)
		if !special {
			groupRatio = ratio_setting.GetGroupRatio(group)
		}
		if ratio < 0 || groupRatio < ratio {
			ratio = groupRatio
		}
	}
	if ratio < 0 {
		return 0, false
	}
	return base * ratio, true
}

var routeLineStatFlushOnce sync.Once

// StartRouteLineStatFlush writes the hourly line results gathered in memory
// to their rows every minute. Every node runs it: each counts the attempts
// it served.
func StartRouteLineStatFlush() {
	routeLineStatFlushOnce.Do(func() {
		gopool.Go(func() {
			if common.IsMasterNode {
				if rows, err := model.BackfillRouteLineStats(); err != nil {
					common.SysError(common.LogText("failed to fill route line stats from past tasks: %s", err.Error()))
				} else if rows > 0 {
					common.SysLog(common.LogText("filled %d hourly route line stats from past tasks", rows))
				}
				if rows, err := model.BackfillRouteLineGenerationTimes(); err != nil {
					common.SysError(common.LogText("failed to fill route line generation times from past tasks: %s", err.Error()))
				} else if rows > 0 {
					common.SysLog(common.LogText("filled the generation times of %d hourly route line stats from past tasks", rows))
				}
			}
			ticker := time.NewTicker(time.Minute)
			defer ticker.Stop()
			for range ticker.C {
				model.FlushRouteLineStats()
			}
		})
	})
}
