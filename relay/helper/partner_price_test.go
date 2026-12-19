package helper

import (
	"math"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/setting/config"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
	"github.com/shopspring/decimal"
	"github.com/stretchr/testify/require"
)

// partnerGroupsFixture is group "bigco" at a 28% margin, one model at its own
// 50%, one left at the standard price and one priced at a fixed $0.07 since.
const partnerGroupsFixture = `{"bigco":{"margin":0.28,"channel_group":"default","models":{"partner-own-margin":0.5},` +
	`"standard_models":["partner-standard"],"prices":{"partner-set":{"base_price":0.07}}}}`

// setPartnerPricingFixture prices group "bigco" as partnerGroupsFixture, with
// the site's default group ratio 1.3 as the markup factor, and the given
// markups and configured prices.
func setPartnerPricingFixture(t *testing.T, markups string, options map[string]string, modelPrices map[string]float64) {
	t.Helper()
	saved := map[string]string{}
	require.NoError(t, config.GlobalConfig.SaveToDB(func(key, value string) error {
		saved[key] = value
		return nil
	}))
	savedGroupRatios := ratio_setting.GroupRatio2JSONString()
	savedModelPrices := ratio_setting.ModelPrice2JSONString()
	previousOptions := common.OptionMap
	common.OptionMapRWMutex.Lock()
	common.OptionMap = map[string]string{model.OnboardingMarkupOption: markups}
	common.OptionMapRWMutex.Unlock()
	t.Cleanup(func() {
		common.OptionMapRWMutex.Lock()
		common.OptionMap = previousOptions
		common.OptionMapRWMutex.Unlock()
		require.NoError(t, config.GlobalConfig.LoadFromDB(saved))
		require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(savedGroupRatios))
		require.NoError(t, ratio_setting.UpdateModelPriceByJSONString(savedModelPrices))
	})

	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1.3,"bigco":1}`))
	prices, err := common.Marshal(modelPrices)
	require.NoError(t, err)
	require.NoError(t, ratio_setting.UpdateModelPriceByJSONString(string(prices)))
	options["partner_pricing_setting.groups"] = partnerGroupsFixture
	require.NoError(t, config.GlobalConfig.LoadFromDB(options))
}

func partnerRelayInfo(modelName, userGroup string) (*gin.Context, *relaycommon.RelayInfo) {
	ctx, _ := gin.CreateTestContext(httptest.NewRecorder())
	ctx.Set("group", userGroup)
	return ctx, &relaycommon.RelayInfo{
		OriginModelName: modelName,
		UserGroup:       userGroup,
		UsingGroup:      "default",
	}
}

func TestPartnerMarginPricingFixedPrice(t *testing.T) {
	gin.SetMode(gin.TestMode)
	factor := decimal.NewFromFloat(1.3)
	marked := model.OnboardingMarkup{BasePrice: 0.04, PerRequest: 0.013}
	sale, err := model.ComposeMarkupPrice(marked, factor)
	require.NoError(t, err)
	markups := `{"partner-fixed":{"base_price":0.04,"per_request":0.013},` +
		`"partner-own-margin":{"base_price":0.04,"per_request":0.013},` +
		`"partner-standard":{"base_price":0.04,"per_request":0.013},` +
		`"partner-hand-priced":{"base_price":0.04,"per_request":0.013},` +
		`"partner-set":{"base_price":0.04,"per_request":0.013}}`
	setPartnerPricingFixture(t, markups, map[string]string{}, map[string]float64{
		"partner-set":         sale,
		"partner-fixed":       sale,
		"partner-own-margin":  sale,
		"partner-standard":    sale,
		"partner-hand-priced": 0.06,
	})

	tests := []struct {
		name      string
		model     string
		group     string
		wantQuota float64
		wantRatio float64
	}{
		{name: "a model not priced yet costs supply over one minus margin", model: "partner-fixed", group: "bigco", wantQuota: 0.04 / 0.72 * common.QuotaPerUnit, wantRatio: 1},
		{name: "a set price is charged whatever the supply price", model: "partner-set", group: "bigco", wantQuota: 0.07 * common.QuotaPerUnit, wantRatio: 1},
		{name: "model margin overrides the group margin before pricing", model: "partner-own-margin", group: "bigco", wantQuota: 0.04 / 0.5 * common.QuotaPerUnit, wantRatio: 1},
		{name: "a price edited by hand keeps the site price of the shared lines", model: "partner-hand-priced", group: "bigco", wantQuota: 0.06 * 1.3 * common.QuotaPerUnit, wantRatio: 1.3},
		{name: "a model left at the standard price keeps the site price", model: "partner-standard", group: "bigco", wantQuota: sale * 1.3 * common.QuotaPerUnit, wantRatio: 1.3},
		{name: "other groups keep the site price", model: "partner-fixed", group: "default", wantQuota: sale * 1.3 * common.QuotaPerUnit, wantRatio: 1.3},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			ctx, info := partnerRelayInfo(tt.model, tt.group)
			priceData, err := ModelPriceHelper(ctx, info, 100, &types.TokenCountMeta{})
			require.NoError(t, err)
			require.True(t, priceData.UsePrice)
			require.InDelta(t, tt.wantRatio, priceData.GroupRatioInfo.GroupRatio, 1e-9)
			require.InDelta(t, tt.wantQuota, float64(priceData.QuotaToPreConsume), 1)

			ctx, info = partnerRelayInfo(tt.model, tt.group)
			perCall, err := ModelPriceHelperPerCall(ctx, info)
			require.NoError(t, err)
			require.InDelta(t, tt.wantQuota, float64(perCall.Quota), 1)
		})
	}
}

func TestPartnerMarginPricingTieredExpr(t *testing.T) {
	gin.SetMode(gin.TestMode)
	// The video tier is never reached by a chat request, whose usage has no
	// seconds; the markup on it still makes the sale expression differ.
	supply := `len > 1000000 ? tier("video", u("seconds") * 0.1) : tier("base", p * 2)`
	marked := model.OnboardingMarkup{BaseExpr: supply, Tiers: map[string]model.TierMarkup{
		"video": {Field: "seconds", PerSecond: 0.05},
	}}
	sale, err := model.ComposeMarkupExpr(marked, decimal.NewFromFloat(1.3))
	require.NoError(t, err)
	require.NotEqual(t, supply, sale)
	markupJSON, err := common.Marshal(map[string]model.OnboardingMarkup{"partner-tiered": marked, "partner-stale": marked})
	require.NoError(t, err)
	exprs, err := common.Marshal(map[string]string{"partner-tiered": sale, "partner-stale": `tier("base", p * 9)`})
	require.NoError(t, err)
	setPartnerPricingFixture(t, string(markupJSON), map[string]string{
		"billing_setting.billing_mode": `{"partner-tiered":"tiered_expr","partner-stale":"tiered_expr"}`,
		"billing_setting.billing_expr": string(exprs),
	}, map[string]float64{})

	tests := []struct {
		name      string
		model     string
		group     string
		wantExpr  string
		wantRatio float64
	}{
		{name: "partner is charged the supply expression over one minus margin", model: "partner-tiered", group: "bigco",
			wantExpr: `len > 1000000 ? tier("video", u("seconds") * 0.13888888888888889) : tier("base", p * 2.7777777777777778)`, wantRatio: 1},
		{name: "a stale markup keeps the configured expression", model: "partner-stale", group: "bigco", wantExpr: `tier("base", p * 9)`, wantRatio: 1.3},
		{name: "other groups keep the sale expression", model: "partner-tiered", group: "default", wantExpr: sale, wantRatio: 1.3},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			ctx, info := partnerRelayInfo(tt.model, tt.group)
			_, err := ModelPriceHelper(ctx, info, 1000, &types.TokenCountMeta{})
			require.NoError(t, err)
			require.NotNil(t, info.TieredBillingSnapshot)
			require.Equal(t, tt.wantExpr, info.TieredBillingSnapshot.ExprString)
			require.InDelta(t, tt.wantRatio, info.TieredBillingSnapshot.GroupRatio, 1e-9)
			require.False(t, math.IsNaN(info.TieredBillingSnapshot.GroupRatio))
		})
	}
}

func TestPartnerMarginPricingNamesThePartnerForTheLog(t *testing.T) {
	gin.SetMode(gin.TestMode)
	sale, err := model.ComposeMarkupPrice(model.OnboardingMarkup{BasePrice: 0.04}, decimal.NewFromFloat(1.3))
	require.NoError(t, err)
	setPartnerPricingFixture(t, `{"partner-fixed":{"base_price":0.04},"partner-own-margin":{"base_price":0.04}}`,
		map[string]string{}, map[string]float64{"partner-fixed": sale, "partner-own-margin": sale})

	ctx, info := partnerRelayInfo("partner-own-margin", "bigco")
	got := HandleGroupRatio(ctx, info)
	require.Equal(t, "bigco", got.PartnerGroup)
	require.InDelta(t, 0.28, got.PartnerMargin, 1e-9, "the log names the minimum margin, not the one a model was first priced at")

	ctx, info = partnerRelayInfo("partner-fixed", "default")
	require.Empty(t, HandleGroupRatio(ctx, info).PartnerGroup, "other groups are not partners")
}
