package model

import (
	"maps"
	"math"
	"slices"
	"sync"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/pkg/billingexpr"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/shopspring/decimal"
)

// partnerFloorSlack lets a price earn this much less than the floor, in
// relative terms, before it counts as under it: rewritten literals round at
// the 12th place.
const partnerFloorSlack = 1e-9

// ComposePartnerPrice is the price a partner is charged for a model: its
// expression or fixed price with the admin's changes added, returned as a
// markup with nothing added, so callers read BaseExpr or BasePrice.
func ComposePartnerPrice(price operation_setting.PartnerPrice) (OnboardingMarkup, error) {
	markup := OnboardingMarkup{BaseExpr: price.BaseExpr, BasePrice: price.BasePrice, PerRequest: price.PerRequest}
	if markup.Fixed() {
		composed, err := ComposeMarkupPrice(markup, decimal.NewFromInt(1))
		return OnboardingMarkup{BasePrice: composed}, err
	}
	if len(price.Tiers) == 0 {
		return OnboardingMarkup{BaseExpr: price.BaseExpr}, nil
	}
	markup.Tiers = make(map[string]TierMarkup, len(price.Tiers))
	for name, tier := range price.Tiers {
		markup.Tiers[name] = TierMarkup{Field: tier.Field, PerSecond: tier.PerSecond, TokensPerSecond: tier.TokensPerSecond}
	}
	composed, err := ComposeMarkupExpr(markup, decimal.NewFromInt(1))
	return OnboardingMarkup{BaseExpr: composed}, err
}

// partnerPriceCache keeps composed partner prices by the stored price they
// came from, so a request does not parse the expression again.
var partnerPriceCache sync.Map

func composedPartnerPrice(price operation_setting.PartnerPrice) (OnboardingMarkup, error) {
	key, err := common.Marshal(price)
	if err != nil {
		return OnboardingMarkup{}, err
	}
	if cached, ok := partnerPriceCache.Load(string(key)); ok {
		return cached.(OnboardingMarkup), nil
	}
	composed, err := ComposePartnerPrice(price)
	if err != nil {
		return OnboardingMarkup{}, err
	}
	partnerPriceCache.Store(string(key), composed)
	return composed, nil
}

// PricePartnerAtMargin sets a partner's price for a model from its supply
// price: the supply price / (1 - margin).
func PricePartnerAtMargin(supply OnboardingMarkup, margin float64) (operation_setting.PartnerPrice, error) {
	ratio := decimal.NewFromInt(1).DivRound(decimal.NewFromFloat(1-margin), 16)
	if supply.Fixed() {
		return operation_setting.PartnerPrice{BasePrice: decimal.NewFromFloat(supply.BasePrice).Mul(ratio).InexactFloat64()}, nil
	}
	expr, err := billingexpr.ScalePrices(supply.BaseExpr, ratio)
	if err != nil {
		return operation_setting.PartnerPrice{}, err
	}
	return operation_setting.PartnerPrice{BaseExpr: expr}, nil
}

// PartnerModelPrice is what a user of a margin-priced partner group pays for
// a model, as a markup with nothing added: the price set for the partner, or
// for a model not priced yet, its supply price at the model's margin, the
// price it will be set at. ok is false when the group is not margin-priced,
// keeps the model at the standard price, or no price can be told.
func PartnerModelPrice(group string, modelName string) (OnboardingMarkup, bool) {
	pricing, ok := operation_setting.GetPartnerPricing(group)
	if !ok || !pricing.PricesModel(modelName) {
		return OnboardingMarkup{}, false
	}
	if price, set := pricing.Prices[modelName]; set {
		composed, err := composedPartnerPrice(price)
		if err == nil {
			return composed, true
		}
		common.SysError(common.LogText("partner price of %s for group %s cannot be used: %s", modelName, group, err.Error()))
	}
	supply, ok := GetCurrentSupplyPrice(modelName)
	if !ok {
		return OnboardingMarkup{}, false
	}
	price, err := PricePartnerAtMargin(supply, pricing.ModelMargin(modelName))
	if err != nil {
		return OnboardingMarkup{}, false
	}
	composed, err := composedPartnerPrice(price)
	return composed, err == nil
}

// PartnerPriceRaise is one unit price raised to the margin floor.
type PartnerPriceRaise struct {
	// Tier is empty for a fixed price.
	Tier  string
	Field string
	From  float64
	To    float64
}

// RaisePartnerPriceToFloor raises every unit price of a partner's price that
// earns less than floor on every one of costs, to the dearest cost / (1 -
// floor), and leaves the rest alone: while one line still earns the floor,
// routing prefers it and the price stays. Costs are the model's supply prices
// on its lines, in the price's shape: fixed prices for a fixed price,
// expressions otherwise, compared tier by tier and field by field where their
// names match.
func RaisePartnerPriceToFloor(price operation_setting.PartnerPrice, costs []OnboardingMarkup, floor float64) (operation_setting.PartnerPrice, []PartnerPriceRaise, error) {
	keep := decimal.NewFromFloat(1 - floor)
	if !keep.IsPositive() {
		return price, nil, nil
	}
	composed, err := ComposePartnerPrice(price)
	if err != nil {
		return price, nil, err
	}
	if composed.Fixed() {
		cheapest, dearest := math.Inf(1), 0.0
		for _, item := range costs {
			if item.Fixed() {
				cheapest = math.Min(cheapest, item.BasePrice)
				dearest = math.Max(dearest, item.BasePrice)
			}
		}
		if dearest <= 0 || composed.BasePrice >= cheapest/keep.InexactFloat64()*(1-partnerFloorSlack) {
			return price, nil, nil
		}
		need := decimal.NewFromFloat(dearest).DivRound(keep, 12).InexactFloat64()
		raised := price
		raised.BasePrice = decimal.NewFromFloat(price.BasePrice).Add(decimal.NewFromFloat(need - composed.BasePrice)).InexactFloat64()
		return raised, []PartnerPriceRaise{{From: composed.BasePrice, To: need}}, nil
	}

	// The cheapest and dearest cost of each tier and field across the cost
	// expressions.
	cheapest := map[string]map[string]decimal.Decimal{}
	dearest := map[string]map[string]decimal.Decimal{}
	for _, item := range costs {
		if item.Fixed() || item.BaseExpr == "" {
			continue
		}
		units, err := billingexpr.TierUnitPrices(item.BaseExpr)
		if err != nil {
			continue
		}
		for tier, fields := range units {
			if dearest[tier] == nil {
				dearest[tier] = map[string]decimal.Decimal{}
				cheapest[tier] = map[string]decimal.Decimal{}
			}
			for field, cost := range fields {
				if previous, seen := dearest[tier][field]; !seen || cost.GreaterThan(previous) {
					dearest[tier][field] = cost
				}
				if previous, seen := cheapest[tier][field]; !seen || cost.LessThan(previous) {
					cheapest[tier][field] = cost
				}
			}
		}
	}

	var raises []PartnerPriceRaise
	for _, tier := range slices.Sorted(maps.Keys(dearest)) {
		for _, field := range slices.Sorted(maps.Keys(dearest[tier])) {
			// Read the price again each time: a raise of one field can raise
			// another that shares its unit price.
			units, err := billingexpr.TierUnitPrices(composed.BaseExpr)
			if err != nil {
				return price, raises, err
			}
			current, priced := units[tier][field]
			if !priced {
				continue
			}
			slack := decimal.NewFromFloat(1 - partnerFloorSlack)
			if current.GreaterThanOrEqual(cheapest[tier][field].DivRound(keep, 24).Mul(slack)) {
				continue
			}
			need := dearest[tier][field].DivRound(keep, 24)
			if !need.IsPositive() {
				continue
			}
			expr, err := billingexpr.AddTierUnitPrices(price.BaseExpr, map[string]billingexpr.UnitPriceAdd{
				tier: {Field: field, Delta: need.Sub(current)},
			})
			if err != nil {
				return price, raises, err
			}
			price.BaseExpr = expr
			if composed, err = ComposePartnerPrice(price); err != nil {
				return price, raises, err
			}
			raises = append(raises, PartnerPriceRaise{Tier: tier, Field: field, From: current.InexactFloat64(), To: need.InexactFloat64()})
		}
	}
	return price, raises, nil
}
