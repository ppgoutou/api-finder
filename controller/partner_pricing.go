package controller

import (
	"maps"
	"net/http"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"

	"github.com/gin-gonic/gin"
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
