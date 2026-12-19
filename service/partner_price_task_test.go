package service

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// setPartnerSupplyFixture gives each model a supply price of base and a site
// price of base × 1.3, the default group ratio, so its supply price is current.
func setPartnerSupplyFixture(t *testing.T, bases map[string]float64) {
	t.Helper()
	savedGroupRatios := ratio_setting.GroupRatio2JSONString()
	savedModelPrices := ratio_setting.ModelPrice2JSONString()
	common.OptionMapRWMutex.Lock()
	previousOptions := common.OptionMap
	common.OptionMapRWMutex.Unlock()
	t.Cleanup(func() {
		common.OptionMapRWMutex.Lock()
		common.OptionMap = previousOptions
		common.OptionMapRWMutex.Unlock()
		require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(savedGroupRatios))
		require.NoError(t, ratio_setting.UpdateModelPriceByJSONString(savedModelPrices))
	})

	markups := map[string]model.OnboardingMarkup{}
	prices := map[string]float64{}
	for name, base := range bases {
		markups[name] = model.OnboardingMarkup{BasePrice: base}
		prices[name] = base
	}
	encodedMarkups, err := common.Marshal(markups)
	require.NoError(t, err)
	encodedPrices, err := common.Marshal(prices)
	require.NoError(t, err)
	common.OptionMapRWMutex.Lock()
	common.OptionMap = map[string]string{model.OnboardingMarkupOption: string(encodedMarkups)}
	common.OptionMapRWMutex.Unlock()
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1.3}`))
	require.NoError(t, ratio_setting.UpdateModelPriceByJSONString(string(encodedPrices)))
}

func TestUpdatedPartnerGroups(t *testing.T) {
	// m-new is not priced yet; m-own was first priced at its own 50%;
	// m-cheaper got cheaper since it was priced at 0.1 (cost 0.074);
	// m-dearer now costs 0.0814, so 0.1 earns under 26%.
	setPartnerSupplyFixture(t, map[string]float64{"m-new": 0.074, "m-own": 0.05, "m-cheaper": 0.05, "m-dearer": 0.0814})
	stored := map[string]operation_setting.PartnerPricing{"bigco": {
		Margin: 0.26, ChannelGroup: "default",
		Models: map[string]float64{"m-own": 0.5},
		Prices: map[string]operation_setting.PartnerPrice{
			"m-cheaper": {BasePrice: 0.1},
			"m-dearer":  {BasePrice: 0.1},
		},
	}}
	onSale := []model.Pricing{
		{ModelName: "m-new", EnableGroup: []string{"default"}},
		{ModelName: "m-own", EnableGroup: []string{"default"}},
		{ModelName: "m-cheaper", EnableGroup: []string{"default"}},
		{ModelName: "m-dearer", EnableGroup: []string{"default"}},
		{ModelName: "m-elsewhere", EnableGroup: []string{"vip"}},
	}

	groups, notices, changed := updatedPartnerGroups(stored, onSale)
	require.True(t, changed)
	prices := groups["bigco"].Prices
	assert.InDelta(t, 0.1, prices["m-new"].BasePrice, 1e-12, "a new model is priced at the margin")
	assert.InDelta(t, 0.1, prices["m-own"].BasePrice, 1e-12, "a model's own margin prices it once")
	assert.Nil(t, groups["bigco"].Models, "an own margin is dropped once used")
	assert.InDelta(t, 0.1, prices["m-cheaper"].BasePrice, 1e-12, "a lower cost keeps the price")
	assert.InDelta(t, 0.11, prices["m-dearer"].BasePrice, 1e-9, "a price under the floor rises to it")
	assert.NotContains(t, prices, "m-elsewhere", "a model the partner cannot buy is not priced")
	require.Len(t, notices, 1)
	assert.Contains(t, notices[0], "m-dearer")
	assert.Len(t, stored["bigco"].Prices, 2, "the stored groups are not modified")

	_, _, changedAgain := updatedPartnerGroups(groups, onSale)
	assert.False(t, changedAgain, "a second run changes nothing")

	// Standard by default: only models with a price or an own margin are priced.
	standard := stored["bigco"]
	standard.StandardByDefault = true
	groups, _, _ = updatedPartnerGroups(map[string]operation_setting.PartnerPricing{"bigco": standard}, onSale)
	prices = groups["bigco"].Prices
	assert.NotContains(t, prices, "m-new", "a model without a price keeps the standard price")
	assert.InDelta(t, 0.1, prices["m-own"].BasePrice, 1e-12, "an own margin still prices a model")
	assert.InDelta(t, 0.11, prices["m-dearer"].BasePrice, 1e-9, "a set price still keeps its floor")

	// A model's own floor replaces the group's: 0.1 earns 18.6% over 0.0814.
	ownFloor := stored["bigco"]
	ownFloor.Floors = map[string]float64{"m-dearer": 0.15}
	groups, notices, _ = updatedPartnerGroups(map[string]operation_setting.PartnerPricing{"bigco": ownFloor}, onSale)
	assert.InDelta(t, 0.1, groups["bigco"].Prices["m-dearer"].BasePrice, 1e-12, "a price above its own floor stays")
	assert.Empty(t, notices)
	ownFloor.Floors = map[string]float64{"m-dearer": 0.3}
	groups, _, _ = updatedPartnerGroups(map[string]operation_setting.PartnerPricing{"bigco": ownFloor}, onSale)
	assert.InDelta(t, 0.0814/0.7, groups["bigco"].Prices["m-dearer"].BasePrice, 1e-9, "a price under its own floor rises to it")
}
