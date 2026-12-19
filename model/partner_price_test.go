package model

import (
	"testing"

	"github.com/QuantumNous/new-api/pkg/billingexpr"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestPricePartnerAtMargin(t *testing.T) {
	fixed, err := PricePartnerAtMargin(OnboardingMarkup{BasePrice: 0.074}, 0.26)
	require.NoError(t, err)
	assert.InDelta(t, 0.1, fixed.BasePrice, 1e-12)

	tiered, err := PricePartnerAtMargin(OnboardingMarkup{BaseExpr: `tier("480p", u("seconds") * 0.074)`}, 0.26)
	require.NoError(t, err)
	units, err := billingexpr.TierUnitPrices(tiered.BaseExpr)
	require.NoError(t, err)
	assert.InDelta(t, 0.1, units["480p"]["seconds"].InexactFloat64(), 1e-12)
}

func TestComposePartnerPriceAddsTheAdminsTierChange(t *testing.T) {
	composed, err := ComposePartnerPrice(operation_setting.PartnerPrice{
		BaseExpr: `u("resolution") == "720p" ? tier("720p", u("seconds") * 0.2) : tier("480p", u("seconds") * 0.1)`,
		Tiers:    map[string]operation_setting.PartnerTierPrice{"720p": {Field: "seconds", PerSecond: 0.05}},
	})
	require.NoError(t, err)
	assert.Equal(t, `u("resolution") == "720p" ? tier("720p", u("seconds") * 0.25) : tier("480p", u("seconds") * 0.1)`, composed.BaseExpr)
}

func TestRaisePartnerPriceToFloor(t *testing.T) {
	const tiered = `u("resolution") == "720p" ? tier("720p", u("seconds") * 0.2) : tier("480p", u("seconds") * 0.1)`
	tests := []struct {
		name       string
		price      operation_setting.PartnerPrice
		costs      []OnboardingMarkup
		wantExpr   string
		wantPrice  float64
		wantRaises int
	}{
		{
			name:      "a fixed price under the floor on every line rises to the dearest over one minus floor",
			price:     operation_setting.PartnerPrice{BasePrice: 0.1},
			costs:     []OnboardingMarkup{{BasePrice: 0.08}, {BasePrice: 0.0814}},
			wantPrice: 0.11, wantRaises: 1,
		},
		{
			name:      "a fixed price stays while one line still earns the floor",
			price:     operation_setting.PartnerPrice{BasePrice: 0.1},
			costs:     []OnboardingMarkup{{BasePrice: 0.06}, {BasePrice: 0.0814}},
			wantPrice: 0.1,
		},
		{
			name:      "a lower cost leaves a fixed price as it is",
			price:     operation_setting.PartnerPrice{BasePrice: 0.1},
			costs:     []OnboardingMarkup{{BasePrice: 0.05}},
			wantPrice: 0.1,
		},
		{
			name:     "only the tier under the floor on every line rises, to its dearest line",
			price:    operation_setting.PartnerPrice{BaseExpr: tiered},
			costs:    []OnboardingMarkup{{BaseExpr: `tier("480p", u("seconds") * 0.08)`}, {BaseExpr: `u("resolution") == "720p" ? tier("720p", u("seconds") * 0.1) : tier("480p", u("seconds") * 0.0814)`}},
			wantExpr: `u("resolution") == "720p" ? tier("720p", u("seconds") * 0.2) : tier("480p", u("seconds") * 0.11)`, wantRaises: 1,
		},
		{
			name:     "a tier stays while one line still earns the floor",
			price:    operation_setting.PartnerPrice{BaseExpr: tiered},
			costs:    []OnboardingMarkup{{BaseExpr: `tier("480p", u("seconds") * 0.06)`}, {BaseExpr: `tier("480p", u("seconds") * 0.0814)`}},
			wantExpr: tiered,
		},
		{
			name:     "a shared unit price rises once for all its fields",
			price:    operation_setting.PartnerPrice{BaseExpr: `tier("base", (u("seconds") + u("input_video_seconds")) * 0.1)`},
			costs:    []OnboardingMarkup{{BaseExpr: `tier("base", (u("seconds") + u("input_video_seconds")) * 0.0814)`}},
			wantExpr: `tier("base", (u("seconds") + u("input_video_seconds")) * 0.11)`, wantRaises: 1,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			raised, raises, err := RaisePartnerPriceToFloor(tt.price, tt.costs, 0.26)
			require.NoError(t, err)
			assert.Len(t, raises, tt.wantRaises)
			if tt.wantExpr != "" {
				assert.Equal(t, tt.wantExpr, raised.BaseExpr)
				return
			}
			assert.InDelta(t, tt.wantPrice, raised.BasePrice, 1e-9)
		})
	}
}
