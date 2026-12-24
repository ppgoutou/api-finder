package controller

import (
	"maps"
	"slices"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"

	"github.com/gin-gonic/gin"
)

func filterPricingByUsableGroups(pricing []model.Pricing, usableGroup map[string]string) []model.Pricing {
	if len(pricing) == 0 {
		return pricing
	}
	if len(usableGroup) == 0 {
		return []model.Pricing{}
	}

	// Each kept entry lists only the groups the viewer may use, plus the
	// other half of a VIP pair one of them belongs to: the pricing page
	// compares standard and VIP prices by both groups, and /api/membership
	// already publishes the pairs. Other groups are internal routing or
	// customer groups the viewer must not see.
	shownGroup := make(map[string]bool, len(usableGroup))
	for group := range usableGroup {
		shownGroup[group] = true
	}
	for _, pair := range model.MembershipGroupPairs() {
		_, baseUsable := usableGroup[pair.Base]
		_, vipUsable := usableGroup[pair.Vip]
		if baseUsable || vipUsable {
			shownGroup[pair.Base] = true
			shownGroup[pair.Vip] = true
		}
	}
	filtered := make([]model.Pricing, 0, len(pricing))
	for _, item := range pricing {
		if common.StringsContains(item.EnableGroup, "all") {
			filtered = append(filtered, item)
			continue
		}
		usable := false
		groups := make([]string, 0, len(item.EnableGroup))
		for _, group := range item.EnableGroup {
			if _, ok := usableGroup[group]; ok {
				usable = true
			}
			if shownGroup[group] {
				groups = append(groups, group)
			}
		}
		if !usable {
			continue
		}
		item.EnableGroup = groups
		filtered = append(filtered, item)
	}
	return filtered
}

// withoutHiddenCardModels takes out the models kept for the video card testers.
// The list is changed in place, so pass a copy of the cached one.
func withoutHiddenCardModels(pricing []model.Pricing, userId int) []model.Pricing {
	hidden := model.HiddenCardModels(userId)
	return slices.DeleteFunc(pricing, func(item model.Pricing) bool { return hidden(item.ModelName) })
}

// VisitorPricing is the model list the pricing page shows a visitor who is
// not signed in.
func VisitorPricing() []model.Pricing {
	pricing := filterPricingByUsableGroups(model.GetPublicPricing(), service.GetUserUsableGroups(""))
	pricing = withoutHiddenCardModels(pricing, 0)
	if operation_setting.GetVideoCardSetting().OpenToEveryone() {
		pricing = model.SoldForVideoCards(pricing, false)
	}
	return pricing
}

func GetPricing(c *gin.Context) {
	// Base prices are the site's supply cost: only administrators read them.
	seesBasePrices := c.GetInt("role") >= common.RoleAdminUser
	var pricing []model.Pricing
	if seesBasePrices {
		pricing = model.GetPricing()
	} else {
		pricing = model.GetPublicPricing()
	}
	userId, exists := c.Get("id")
	usableGroup := map[string]string{}
	groupRatio := map[string]float64{}
	maps.Copy(groupRatio, ratio_setting.GetGroupRatioCopy())
	var group string
	if exists {
		user, err := model.GetUserCache(userId.(int))
		if err == nil {
			group = user.Group
			for g := range groupRatio {
				ratio, ok := ratio_setting.GetGroupGroupRatio(group, g)
				if ok {
					groupRatio[g] = ratio
				}
			}
		}
	}

	usableGroup = service.GetUserUsableGroups(group)
	// A margin-priced partner uses only the lines of the group it shares, at
	// its own prices: it sees that group alone, so no other group's or VIP
	// price is offered.
	partner, isPartner := operation_setting.GetPartnerPricing(group)
	if isPartner {
		usableGroup = map[string]string{partner.ChannelGroup: usableGroup[partner.ChannelGroup]}
	}
	// The filter copies the cached entries, so inheriting here leaves the
	// shared pricing cache untouched.
	pricing = withoutHiddenCardModels(filterPricingByUsableGroups(pricing, usableGroup), c.GetInt("id"))
	if isPartner {
		pricing = onlyPartnerChannelGroup(pricing, partner.ChannelGroup)
	}
	categories := savedPricingCategories()
	inheritCategoryOfficialPrices(pricing, categories)
	forCards := operation_setting.GetVideoCardSetting().OpenToEveryone()
	if exists {
		forCards = model.VideoCardsOpenTo(c.GetInt("id"))
	}
	if forCards {
		pricing = model.SoldForVideoCards(pricing, seesBasePrices)
	}
	if seesBasePrices {
		model.SetApartCardModels(pricing)
	}
	// check groupRatio contains usableGroup
	for group := range ratio_setting.GetGroupRatioCopy() {
		if _, ok := usableGroup[group]; !ok {
			delete(groupRatio, group)
		}
	}
	if !seesBasePrices {
		for group, ratio := range groupRatio {
			groupRatio[group] = ratio_setting.PublicGroupRatio(ratio)
		}
	}

	if isPartner {
		showPartnerPrices(pricing, group, groupRatio[partner.ChannelGroup])
	}

	c.JSON(200, gin.H{
		"success":            true,
		"data":               pricing,
		"vendors":            model.GetVendors(),
		"categories":         publicPricingCategories(pricing, categories),
		"group_ratio":        groupRatio,
		"usable_group":       usableGroup,
		"supported_endpoint": model.GetSupportedEndpointMap(),
		"auto_groups":        service.GetUserAutoGroup(group),
		"pricing_version":    "a42d372ccf0b5dd13ecf71203521f9d2",
	})
}

func ResetModelRatio(c *gin.Context) {
	defaultStr := ratio_setting.DefaultModelRatio2JSONString()
	err := model.UpdateOption("ModelRatio", defaultStr)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	err = ratio_setting.UpdateModelRatioByJSONString(defaultStr)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccessT(c, "Model ratios reset", nil)
}
