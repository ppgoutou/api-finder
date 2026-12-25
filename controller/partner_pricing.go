package controller

import (
	"fmt"
	"maps"
	"net/http"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/billingexpr"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"

	"github.com/gin-gonic/gin"
	"github.com/shopspring/decimal"
)

const partnerPricingOption = operation_setting.PartnerPricingOptionKey

// GetPartnerPricing lists the margin-priced partner groups, the groups that
// exist with their user counts, and the markup of every model whose price is still its supply price
// plus that markup: partners pay that supply price over one minus their
// margin. A model missing from supply keeps the site's price for partners.
func GetPartnerPricing(c *gin.Context) {
	// A model sold for video cards alone has no wallet price to agree on.
	cards := operation_setting.GetVideoCardSetting()
	supply := map[string]onboardingMarkup{}
	for name := range readOnboardingOption[map[string]onboardingMarkup](onboardingMarkupOption) {
		if cards.SoldForCardsAlone(name) {
			continue
		}
		if markup, ok := model.GetCurrentSupplyPrice(name); ok {
			supply[name] = markup
		}
	}
	groups := slices.Sorted(maps.Keys(ratio_setting.GetGroupRatioCopy()))
	partners := operation_setting.GetPartnerPricingSetting().Groups
	userCounts, err := model.CountUsersByGroup(groups)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	// The models on sale in each group, as its users see them on the
	// pricing list: a partner is shown only those of the group it shares.
	liveModels := map[string][]string{}
	for _, item := range model.GetPricing() {
		if cards.SoldForCardsAlone(item.ModelName) {
			continue
		}
		for _, group := range groups {
			if slices.Contains(item.EnableGroup, group) || slices.Contains(item.EnableGroup, "all") {
				liveModels[group] = append(liveModels[group], item.ModelName)
			}
		}
	}
	common.ApiSuccess(c, gin.H{
		"live_models":  liveModels,
		"groups":       partners,
		"user_counts":  userCounts,
		"group_names":  groups,
		"supply":       supply,
		"price_factor": ratio_setting.PublicPriceFactor(),
	})
}

// SetPartnerPricing adds, changes or removes one margin-priced partner group.
// A null pricing removes it; the group then goes back to its usual price and
// channels. Previous is the pricing the admin started from, null when adding
// a group: a change made elsewhere since then is refused rather than
// overwritten, and adding never replaces a group's existing pricing.
func SetPartnerPricing(c *gin.Context) {
	var request struct {
		Group    string                            `json:"group"`
		Pricing  *operation_setting.PartnerPricing `json:"pricing"`
		Previous *operation_setting.PartnerPricing `json:"previous"`
	}
	if err := common.DecodeJson(c.Request.Body, &request); err != nil || strings.TrimSpace(request.Group) == "" {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid request parameter format"))
		return
	}
	group := strings.TrimSpace(request.Group)
	unlock := service.LockPartnerPricing()
	defer func() { unlock() }()
	groups := maps.Clone(operation_setting.GetPartnerPricingSetting().Groups)
	if groups == nil {
		groups = map[string]operation_setting.PartnerPricing{}
	}
	stored, exists := groups[group]
	if request.Previous == nil && exists {
		common.ApiErrorStatus(c, http.StatusConflict, common.NewMessage("This group already has a partner price"))
		return
	}
	if request.Previous != nil && !samePartnerPricing(stored, exists, *request.Previous) {
		common.ApiErrorStatus(c, http.StatusConflict, common.NewMessage("This partner price was changed elsewhere. Reload and try again."))
		return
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
	if request.Pricing != nil {
		for modelName, price := range request.Pricing.Prices {
			if _, err := model.ComposePartnerPrice(price); err != nil {
				common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage(fmt.Sprintf("%s: %s", modelName, err.Error())))
				return
			}
		}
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
	// Price the models the save left unpriced before answering, so the page
	// shows the prices the customer pays.
	unlock()
	unlock = func() {}
	GetPartnerPricing(c)
}

// showPartnerPrices rewrites a margin-priced partner's pricing list to the
// prices it pays, divided by shownRatio, the group ratio the list publishes
// for the partner's channel group, so the page's price times that ratio is
// the partner price. Models left at the standard price keep the standard
// entry. The entries must be copies: the shared pricing cache is not touched.
func showPartnerPrices(pricing []model.Pricing, group string, shownRatio float64) {
	if shownRatio <= 0 {
		return
	}
	scale := decimal.NewFromInt(1).Div(decimal.NewFromFloat(shownRatio))
	for i := range pricing {
		item := &pricing[i]
		price, ok := model.PartnerModelPrice(group, item.ModelName)
		if !ok {
			continue
		}
		if price.Fixed() {
			item.ModelPrice = scale.Mul(decimal.NewFromFloat(price.BasePrice)).InexactFloat64()
			continue
		}
		expr, err := billingexpr.PublishPrices(price.BaseExpr, scale)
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

// samePartnerPricing tells whether the stored pricing of a group is still the
// one an admin started editing from.
func samePartnerPricing(stored operation_setting.PartnerPricing, exists bool, previous operation_setting.PartnerPricing) bool {
	if !exists {
		return false
	}
	normalize := func(pricing operation_setting.PartnerPricing) string {
		pricing.StandardModels = slices.Sorted(slices.Values(pricing.StandardModels))
		if len(pricing.Models) == 0 {
			pricing.Models = nil
		}
		if len(pricing.StandardModels) == 0 {
			pricing.StandardModels = nil
		}
		encoded, _ := common.Marshal(pricing)
		return string(encoded)
	}
	return normalize(stored) == normalize(previous)
}
