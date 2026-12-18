package service

import (
	"slices"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"

	"github.com/gin-gonic/gin"
)

// contextKeyRouteMarginExcluded marks a request the margin floor kept off
// at least one line, so a request left with no line fails with its own text.
const contextKeyRouteMarginExcluded = "route_margin_excluded"

// AddRouteMarginFilter keeps a routed model's request off every line that
// would earn less than the minimum margin on it: the customer's price of
// this request, by their group or partner margin, against what the request
// costs on the line. A request no line can serve at the floor fails rather
// than run at a loss, retries and backups included.
func AddRouteMarginFilter(c *gin.Context, modelName string) {
	floor := system_setting.GetModelRouteSettings().MinMargin()
	if c == nil || floor <= 0 {
		return
	}
	usage := requestRouteUsage(c)
	if usage == nil {
		return
	}
	costs, routed := model.RouteRequestLineCosts(modelName, usage)
	if !routed || len(costs) == 0 {
		return
	}
	charge, ok := routeRequestCharge(c, modelName, usage)
	if !ok || charge <= 0 {
		return
	}
	excluded := make([]int, 0, len(costs))
	for channelID, cost := range costs {
		if cost > charge*(1-floor) {
			excluded = append(excluded, channelID)
		}
	}
	if len(excluded) == 0 {
		return
	}
	slices.Sort(excluded)
	c.Set(contextKeyRouteMarginExcluded, true)
	logger.LogInfo(c, common.LogText("route margin floor keeps %s off channels %v: request price %.6f, floor %.0f%%", modelName, excluded, charge, floor*100))
	GetChannelConstraints(c).AddFilter(dto.ChannelFilter{Kind: dto.FilterRouteMargin, ExcludedChannelIds: excluded})
}

// RouteMarginExcluded reports whether the margin floor kept the request off
// any line.
func RouteMarginExcluded(c *gin.Context) bool {
	return c.GetBool(contextKeyRouteMarginExcluded)
}

// routeRequestCharge is what the customer pays for the request, in the same
// unit as line costs: the model's price on the request's usage times the
// group ratio. A margin-priced partner pays the supply price times its
// margin ratio. An auto group takes its cheapest group, so the floor holds
// whichever group serves.
func routeRequestCharge(c *gin.Context, modelName string, usage map[string]any) (float64, bool) {
	userGroup := common.GetContextKeyString(c, constant.ContextKeyUserGroup)
	if pricing, ok := operation_setting.GetPartnerPricing(userGroup); ok && pricing.PricesModel(modelName) {
		if supply, ok := model.GetCurrentSupplyPrice(modelName); ok {
			ratio := 1 / (1 - pricing.ModelMargin(modelName))
			if supply.Fixed() {
				return supply.BasePrice * ratio, true
			}
			base, ok := model.ExpressionRequestCost(supply.BaseExpr, usage)
			return base * ratio, ok
		}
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
