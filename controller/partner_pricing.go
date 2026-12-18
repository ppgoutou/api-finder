package controller

import (
	"maps"
	"net/http"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/billingexpr"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"

	"github.com/gin-gonic/gin"
	"github.com/shopspring/decimal"
)

const partnerPricingOption = "partner_pricing_setting.groups"

// GetPartnerPricing lists the margin-priced partner groups, the groups that
// exist, and the markup of every model whose price is still its supply price
// plus that markup: partners pay that supply price over one minus their
// margin. A model missing from supply keeps the site's price for partners.
func GetPartnerPricing(c *gin.Context) {
	supply := map[string]onboardingMarkup{}
	for name := range readOnboardingOption[map[string]onboardingMarkup](onboardingMarkupOption) {
		if markup, ok := model.GetCurrentSupplyPrice(name); ok {
			supply[name] = markup
		}
	}
	groups := slices.Sorted(maps.Keys(ratio_setting.GetGroupRatioCopy()))
	common.ApiSuccess(c, gin.H{
		"groups":       operation_setting.GetPartnerPricingSetting().Groups,
		"group_names":  groups,
		"supply":       supply,
		"price_factor": ratio_setting.PublicPriceFactor(),
	})
}

// SetPartnerPricing adds, changes or removes one margin-priced partner group.
// A null pricing removes it; the group then goes back to its usual price and
// channels.
func SetPartnerPricing(c *gin.Context) {
	var request struct {
		Group   string                            `json:"group"`
		Pricing *operation_setting.PartnerPricing `json:"pricing"`
	}
	if err := common.DecodeJson(c.Request.Body, &request); err != nil || strings.TrimSpace(request.Group) == "" {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid request parameter format"))
		return
	}
	group := strings.TrimSpace(request.Group)
	groups := maps.Clone(operation_setting.GetPartnerPricingSetting().Groups)
	if groups == nil {
		groups = map[string]operation_setting.PartnerPricing{}
	}
	if request.Pricing == nil {
		delete(groups, group)
	} else {
		if !ratio_setting.ContainsGroupRatio(group) {
			common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Create the group with a group ratio first"))
			return
		}
		groups[group] = *request.Pricing
	}
	if err := operation_setting.ValidatePartnerPricing(groups, ratio_setting.ContainsGroupRatio, operation_setting.GetMembershipSetting().PairedGroups()); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage(err.Error()))
		return
	}
	encoded, err := common.Marshal(groups)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if err := model.UpdateOption(partnerPricingOption, string(encoded)); err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "partner.pricing.update", map[string]any{"group": group, "removed": request.Pricing == nil})
	GetPartnerPricing(c)
}

// showPartnerPrices rewrites a margin-priced partner's pricing list to the
// prices it pays: supply / (1 - margin) for every model priced at a margin,
// divided by shownRatio, the group ratio the list publishes for the partner's
// channel group, so the page's price times that ratio is the partner price.
// Models left at the standard price keep the standard entry. The entries
// must be copies: the shared pricing cache is not touched.
func showPartnerPrices(pricing []model.Pricing, partner operation_setting.PartnerPricing, shownRatio float64) {
	if shownRatio <= 0 {
		return
	}
	for i := range pricing {
		item := &pricing[i]
		if !partner.PricesModel(item.ModelName) {
			continue
		}
		supply, ok := model.GetCurrentSupplyPrice(item.ModelName)
		if !ok {
			continue
		}
		scale := decimal.NewFromInt(1).
			Div(decimal.NewFromFloat(1 - partner.ModelMargin(item.ModelName))).
			Div(decimal.NewFromFloat(shownRatio))
		if supply.Fixed() {
			item.ModelPrice = scale.Mul(decimal.NewFromFloat(supply.BasePrice)).InexactFloat64()
			continue
		}
		expr, err := billingexpr.PublishPrices(supply.BaseExpr, scale)
		if err != nil {
			common.SysError(common.LogText("partner price of model %s not shown: %s", item.ModelName, err.Error()))
			continue
		}
		item.BillingExpr = expr
		item.BillingPluginVariants = slices.Clone(item.BillingPluginVariants)
		for j := range item.BillingPluginVariants {
			if item.BillingPluginVariants[j].BillingExpr != "" {
				item.BillingPluginVariants[j].BillingExpr = expr
			}
		}
	}
}

// onlyPartnerChannelGroup keeps the models a partner's channel group serves,
// each listing that group alone: the VIP group paired with it is not the
// partner's to use, so no VIP price is offered.
func onlyPartnerChannelGroup(pricing []model.Pricing, channelGroup string) []model.Pricing {
	kept := make([]model.Pricing, 0, len(pricing))
	for _, item := range pricing {
		if !slices.Contains(item.EnableGroup, channelGroup) && !slices.Contains(item.EnableGroup, "all") {
			continue
		}
		item.EnableGroup = []string{channelGroup}
		kept = append(kept, item)
	}
	return kept
}
