package operation_setting

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestValidatePartnerPricing(t *testing.T) {
	exists := func(group string) bool { return group == "default" || group == "bigco" || group == "vip" }
	tests := []struct {
		name    string
		groups  map[string]PartnerPricing
		wantErr bool
	}{
		{name: "28% margin on the default lines", groups: map[string]PartnerPricing{"bigco": {Margin: 0.28, ChannelGroup: "default"}}},
		{name: "a model margin", groups: map[string]PartnerPricing{"bigco": {Margin: 0.28, ChannelGroup: "default", Models: map[string]float64{"m": 0.4}}}},
		{name: "margin over the bound", groups: map[string]PartnerPricing{"bigco": {Margin: 0.95, ChannelGroup: "default"}}, wantErr: true},
		{name: "negative margin", groups: map[string]PartnerPricing{"bigco": {Margin: -0.1, ChannelGroup: "default"}}, wantErr: true},
		{name: "model margin over the bound", groups: map[string]PartnerPricing{"bigco": {Margin: 0.28, ChannelGroup: "default", Models: map[string]float64{"m": 1}}}, wantErr: true},
		{name: "a model floor", groups: map[string]PartnerPricing{"bigco": {Margin: 0.28, ChannelGroup: "default", Floors: map[string]float64{"m": 0.14}}}},
		{name: "model floor over the bound", groups: map[string]PartnerPricing{"bigco": {Margin: 0.28, ChannelGroup: "default", Floors: map[string]float64{"m": 0.95}}}, wantErr: true},
		{name: "routes in its own group", groups: map[string]PartnerPricing{"bigco": {Margin: 0.28, ChannelGroup: "bigco"}}, wantErr: true},
		{name: "routes in a missing group", groups: map[string]PartnerPricing{"bigco": {Margin: 0.28, ChannelGroup: "nowhere"}}, wantErr: true},
		{name: "a set fixed price", groups: map[string]PartnerPricing{"bigco": {Margin: 0.28, ChannelGroup: "default", Prices: map[string]PartnerPrice{"m": {BasePrice: 0.1}}}}},
		{name: "a set price with neither expression nor fixed price", groups: map[string]PartnerPricing{"bigco": {Margin: 0.28, ChannelGroup: "default", Prices: map[string]PartnerPrice{"m": {}}}}, wantErr: true},
		{name: "a set price with both expression and fixed price", groups: map[string]PartnerPricing{"bigco": {Margin: 0.28, ChannelGroup: "default", Prices: map[string]PartnerPrice{"m": {BaseExpr: `tier("a", u("seconds") * 1)`, BasePrice: 0.1}}}}, wantErr: true},
		{name: "a VIP pair group", groups: map[string]PartnerPricing{"vip": {Margin: 0.28, ChannelGroup: "default"}}, wantErr: true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := ValidatePartnerPricing(tt.groups, exists, []string{"default", "vip"})
			if tt.wantErr {
				require.Error(t, err)
				return
			}
			require.NoError(t, err)
		})
	}
}

func TestMarginPricedGroupsAreKeptOutOfPromotions(t *testing.T) {
	previous := partnerPricingSetting.Groups
	t.Cleanup(func() { partnerPricingSetting.Groups = previous })
	partnerPricingSetting.Groups = map[string]PartnerPricing{"bigco": {Margin: 0.28, ChannelGroup: "default", Models: map[string]float64{"m": 0.4}}}

	require.True(t, IsPartnerGroup("bigco"))
	require.False(t, IsPartnerGroup("default"))
	pricing, ok := GetPartnerPricing("bigco")
	require.True(t, ok)
	require.Equal(t, 0.4, pricing.ModelMargin("m"))
	require.Equal(t, 0.28, pricing.ModelMargin("other"))
}
