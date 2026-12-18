package controller

import (
	"fmt"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/billingexpr"
	"github.com/QuantumNous/new-api/setting/config"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"

	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/shopspring/decimal"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

type publicPricingResponse struct {
	Data       []model.Pricing    `json:"data"`
	GroupRatio map[string]float64 `json:"group_ratio"`
}

func requestAs(t *testing.T, handler gin.HandlerFunc, userID, role int, response any) string {
	t.Helper()
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest("GET", "/", nil)
	if userID != 0 {
		c.Set("id", userID)
		c.Set("role", role)
	}
	handler(c)
	require.Equal(t, 200, recorder.Code)
	require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), response))
	return recorder.Body.String()
}

func setupPublicPricingFixture(t *testing.T) (commonUserID, adminUserID int) {
	t.Helper()
	previousDB, previousRedis, previousMemoryCache := model.DB, common.RedisEnabled, common.MemoryCacheEnabled
	previousRatios := ratio_setting.GroupRatio2JSONString()
	savedSettings := map[string]string{}
	require.NoError(t, config.GlobalConfig.SaveToDB(func(key, value string) error {
		savedSettings[key] = value
		return nil
	}))
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&model.User{}, &model.Channel{}, &model.Ability{}, &model.Model{}, &model.Vendor{}))
	model.DB = db
	common.RedisEnabled = false
	common.MemoryCacheEnabled = false
	t.Cleanup(func() {
		model.DB = previousDB
		common.RedisEnabled = previousRedis
		common.MemoryCacheEnabled = previousMemoryCache
		require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(previousRatios))
		require.NoError(t, config.GlobalConfig.LoadFromDB(savedSettings))
		model.InvalidatePricingCache()
	})

	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":2.5,"vip":2}`))
	require.NoError(t, config.GlobalConfig.LoadFromDB(map[string]string{
		"billing_setting.billing_mode": `{"priced-model":"tiered_expr","unscalable-model":"tiered_expr"}`,
		"billing_setting.billing_expr": `{"priced-model":"len <= 1000 ? tier(\"short\", p * 2 + c * 8) : tier(\"long\", p * 4 + c * 16)","unscalable-model":"tier(\"base\", p + c)"}`,
	}))
	require.NoError(t, db.Create(&model.Channel{Id: 1, Name: "fixture", Key: "unused", Status: common.ChannelStatusEnabled}).Error)
	for _, name := range []string{"priced-model", "unscalable-model"} {
		require.NoError(t, db.Create(&model.Ability{Group: "default", Model: name, ChannelId: 1, Enabled: true}).Error)
	}
	// A customer's own group must never reach other viewers.
	require.NoError(t, db.Create(&model.Ability{Group: "acme-private", Model: "priced-model", ChannelId: 1, Enabled: true}).Error)
	commonUser := &model.User{Username: "pricing-user", AffCode: "pricing-user", Password: "unused", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, Group: "default"}
	require.NoError(t, db.Create(commonUser).Error)
	adminUser := &model.User{Username: "pricing-admin", AffCode: "pricing-admin", Password: "unused", Role: common.RoleAdminUser, Status: common.UserStatusEnabled, Group: "default"}
	require.NoError(t, db.Create(adminUser).Error)
	model.InvalidatePricingCache()
	return commonUser.Id, adminUser.Id
}

func pricingModelByName(t *testing.T, items []model.Pricing, name string) model.Pricing {
	t.Helper()
	for _, item := range items {
		if item.ModelName == name {
			return item
		}
	}
	require.Failf(t, "model missing", "%s", name)
	return model.Pricing{}
}

func TestPricingHidesBasePricesFromNonAdmins(t *testing.T) {
	commonUserID, adminUserID := setupPublicPricingFixture(t)

	var admin publicPricingResponse
	requestAs(t, GetPricing, adminUserID, common.RoleAdminUser, &admin)
	adminModel := pricingModelByName(t, admin.Data, "priced-model")
	assert.Equal(t, `len <= 1000 ? tier("short", p * 2 + c * 8) : tier("long", p * 4 + c * 16)`, adminModel.BillingExpr)
	assert.Equal(t, 2.5, admin.GroupRatio["default"])
	assert.Equal(t, `tier("base", p + c)`, pricingModelByName(t, admin.Data, "unscalable-model").BillingExpr)

	for _, viewer := range []struct {
		name   string
		userID int
	}{{"visitor", 0}, {"common user", commonUserID}} {
		t.Run(viewer.name, func(t *testing.T) {
			var public publicPricingResponse
			body := requestAs(t, GetPricing, viewer.userID, common.RoleCommonUser, &public)
			publicModel := pricingModelByName(t, public.Data, "priced-model")

			assert.Equal(t, `len <= 1000 ? tier("short", p * 5 + c * 20) : tier("long", p * 10 + c * 40)`, publicModel.BillingExpr)
			assert.Equal(t, 1.0, public.GroupRatio["default"])
			assert.Equal(t, 0.8, public.GroupRatio["vip"])
			assert.InDelta(t, adminModel.ModelRatio*2.5, publicModel.ModelRatio, 1e-9)
			assert.NotContains(t, body, "p * 2 ")
			assert.NotContains(t, body, "2.5")
			assert.Equal(t, []string{"default"}, publicModel.EnableGroup)
			assert.NotContains(t, body, "acme-private")

			// A price that cannot be scaled is withheld, never published raw.
			assert.Empty(t, pricingModelByName(t, public.Data, "unscalable-model").BillingExpr)
			assert.NotContains(t, body, "p + c")

			// Every selling price stays what the administrator's numbers give.
			for _, params := range []billingexpr.TokenParams{{P: 500, C: 100, Len: 500}, {P: 2000, C: 100, Len: 2000}} {
				rawCost, _, err := billingexpr.RunExpr(adminModel.BillingExpr, params)
				require.NoError(t, err)
				publicCost, _, err := billingexpr.RunExpr(publicModel.BillingExpr, params)
				require.NoError(t, err)
				for group := range public.GroupRatio {
					assert.InDelta(t, rawCost*admin.GroupRatio[group], publicCost*public.GroupRatio[group], 1e-6, group)
				}
			}
		})
	}

	// A changed group ratio applies at once, without waiting for the pricing cache.
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":2,"vip":2}`))
	var changed publicPricingResponse
	requestAs(t, GetPricing, 0, 0, &changed)
	assert.Contains(t, pricingModelByName(t, changed.Data, "priced-model").BillingExpr, `p * 4 + c * 16`)
	assert.Equal(t, 1.0, changed.GroupRatio["default"])
}

func TestUserGroupsPublishTheRatioMatchingPublicPrices(t *testing.T) {
	commonUserID, adminUserID := setupPublicPricingFixture(t)

	var response struct {
		Data map[string]struct {
			Ratio float64 `json:"ratio"`
		} `json:"data"`
	}
	requestAs(t, GetUserGroups, commonUserID, common.RoleCommonUser, &response)
	assert.Equal(t, 1.0, response.Data["default"].Ratio)

	requestAs(t, GetUserGroups, adminUserID, common.RoleAdminUser, &response)
	assert.Equal(t, 2.5, response.Data["default"].Ratio)
}

func TestPricingListsUsableGroupsWithTheirVipPairs(t *testing.T) {
	previousSetting := *operation_setting.GetMembershipSetting()
	previousRatios := ratio_setting.GroupRatio2JSONString()
	t.Cleanup(func() {
		*operation_setting.GetMembershipSetting() = previousSetting
		require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(previousRatios))
	})
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1,"vip":0.9,"overseas":1.2,"vip-overseas":1.1}`))
	*operation_setting.GetMembershipSetting() = operation_setting.MembershipSetting{
		Enabled: true, BaseGroup: "default", VipGroup: "vip",
		ExtraGroupPairs: map[string]string{"overseas": "vip-overseas"},
	}
	pricing := []model.Pricing{
		{ModelName: "shared", EnableGroup: []string{"default", "vip", "overseas", "vip-overseas", "acme-private"}},
		{ModelName: "standard-only", EnableGroup: []string{"default", "acme-private"}},
	}

	for _, tc := range []struct {
		name   string
		usable map[string]string
		want   map[string][]string
	}{
		{
			// A VIP viewer still sees the standard group beside its VIP group,
			// so the card can compare both prices.
			name:   "vip viewer",
			usable: map[string]string{"vip": "", "vip-overseas": ""},
			want:   map[string][]string{"shared": {"default", "vip", "overseas", "vip-overseas"}},
		},
		{
			name:   "standard viewer",
			usable: map[string]string{"default": ""},
			want: map[string][]string{
				"shared":        {"default", "vip"},
				"standard-only": {"default"},
			},
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := map[string][]string{}
			for _, item := range filterPricingByUsableGroups(pricing, tc.usable) {
				got[item.ModelName] = item.EnableGroup
			}
			assert.Equal(t, tc.want, got)
		})
	}
	// The shared cache keeps every group.
	assert.Contains(t, pricing[0].EnableGroup, "acme-private")
}

func TestPricingShowsMarginPricedPartnersTheirOwnPrices(t *testing.T) {
	_, _ = setupPublicPricingFixture(t)
	previousMembership := *operation_setting.GetMembershipSetting()
	previousPrices := ratio_setting.ModelPrice2JSONString()
	previousOptions := common.OptionMap
	t.Cleanup(func() {
		*operation_setting.GetMembershipSetting() = previousMembership
		require.NoError(t, ratio_setting.UpdateModelPriceByJSONString(previousPrices))
		common.OptionMapRWMutex.Lock()
		common.OptionMap = previousOptions
		common.OptionMapRWMutex.Unlock()
		model.InvalidatePricingCache()
	})
	*operation_setting.GetMembershipSetting() = operation_setting.MembershipSetting{Enabled: true, BaseGroup: "default", VipGroup: "vip"}
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":2.5,"vip":2,"bigco":1}`))

	// Both fixed models are still sold at supply plus markup; one is left at
	// the standard price for the partner.
	markup := model.OnboardingMarkup{BasePrice: 0.04}
	sale, err := model.ComposeMarkupPrice(markup, decimal.NewFromFloat(2.5))
	require.NoError(t, err)
	common.OptionMapRWMutex.Lock()
	common.OptionMap = map[string]string{model.OnboardingMarkupOption: `{"fixed-model":{"base_price":0.04},"standard-model":{"base_price":0.04}}`}
	common.OptionMapRWMutex.Unlock()
	require.NoError(t, ratio_setting.UpdateModelPriceByJSONString(fmt.Sprintf(`{"fixed-model":%v,"standard-model":%v}`, sale, sale)))
	require.NoError(t, config.GlobalConfig.LoadFromDB(map[string]string{
		"partner_pricing_setting.groups": `{"bigco":{"margin":0.28,"channel_group":"default","standard_models":["standard-model"]}}`,
	}))
	for _, name := range []string{"fixed-model", "standard-model"} {
		for _, group := range []string{"default", "vip"} {
			require.NoError(t, model.DB.Create(&model.Ability{Group: group, Model: name, ChannelId: 1, Enabled: true}).Error)
		}
	}
	partnerUser := &model.User{Username: "pricing-partner", AffCode: "pricing-partner", Password: "unused", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, Group: "bigco"}
	require.NoError(t, model.DB.Create(partnerUser).Error)
	model.InvalidatePricingCache()

	var partner publicPricingResponse
	body := requestAs(t, GetPricing, partnerUser.Id, common.RoleCommonUser, &partner)
	assert.Equal(t, map[string]float64{"default": 1}, partner.GroupRatio, "no VIP or own-group price is offered")
	fixed := pricingModelByName(t, partner.Data, "fixed-model")
	assert.Equal(t, []string{"default"}, fixed.EnableGroup)
	assert.InDelta(t, 0.04/0.72, fixed.ModelPrice*partner.GroupRatio["default"], 1e-9, "supply / (1 - margin)")
	standard := pricingModelByName(t, partner.Data, "standard-model")
	assert.InDelta(t, sale*2.5, standard.ModelPrice*partner.GroupRatio["default"], 1e-9, "a model left out keeps the standard price")
	assert.NotContains(t, body, "acme-private")

	// Other viewers keep the standard price, and the cache is untouched.
	var public publicPricingResponse
	requestAs(t, GetPricing, 0, 0, &public)
	assert.InDelta(t, sale*2.5, pricingModelByName(t, public.Data, "fixed-model").ModelPrice, 1e-9)
}
