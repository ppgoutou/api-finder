package controller

import (
	"errors"
	"maps"
	"math"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/billingexpr"
	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"

	"github.com/shopspring/decimal"
)

// errCannotReprice is a price no markup can raise to the margin floor, such
// as a token price or one edited by hand; the prices page changes those.
var errCannotReprice = errors.New("this price can only be changed on the prices page")

// repriceRow is one option of a model for one group, now and after raising
// its price. Prices are what the group pays for the example request.
type repriceRow struct {
	Spec         string  `json:"spec"`
	Group        string  `json:"group"`
	PriceBefore  float64 `json:"price_before"`
	PriceAfter   float64 `json:"price_after"`
	MarginBefore float64 `json:"margin_before"`
	MarginAfter  float64 `json:"margin_after"`
}

// repriceProposal is the markup that lifts every option of a model to its
// margin floor, in the form SetOnboardingPriceMarkup saves.
type repriceProposal struct {
	ModelName  string                `json:"model_name"`
	Floor      float64               `json:"floor"`
	Tiers      map[string]tierMarkup `json:"tiers"`
	PerRequest float64               `json:"per_request"`
	Rows       []repriceRow          `json:"rows"`
}

// roundUpAmount rounds a markup up to a hundredth of a cent.
func roundUpAmount(amount float64) float64 {
	return decimal.NewFromFloat(amount).Round(10).RoundUp(4).InexactFloat64()
}

// repriceToFloor raises only the options under the floor, for the group that
// pays least on the line that costs most, and checks the result before
// offering it.
func (input *diagnosisInput) repriceToFloor(name string) (*repriceProposal, error) {
	floor, _ := input.marginFloor(name)
	if floor >= 1 {
		return nil, errCannotReprice
	}
	costs, exprs := input.Costs[name], input.Exprs[name]
	assumed := input.assumedCost(name)
	markup, marked := model.GetCurrentSupplyPrice(name)
	if _, stored := model.GetOnboardingSupplyPrice(name); stored && !marked {
		// The price was edited by hand: composing it again would undo that.
		return nil, errCannotReprice
	}
	tiered := billing_setting.GetBillingMode(name) == billing_setting.BillingModeTieredExpr
	expression, _ := billing_setting.GetBillingExpr(name)
	if !marked {
		if tiered {
			markup.BaseExpr = expression
		} else {
			markup.BasePrice, _ = ratio_setting.GetModelPrice(name, false)
		}
	}
	specs := modelRouteSpecs(name, usageExampleFacts(name), costs, exprs)

	// needed is the least price before the group ratio each option may have.
	type buyer struct {
		channelID int
		group     string
		ratio     float64
	}
	buyers := make([]buyer, 0)
	for _, channel := range input.activeLines(name) {
		groups := sellingGroups(channel)
		for _, group := range slices.Sorted(maps.Keys(groups)) {
			buyers = append(buyers, buyer{channel.Id, group, groups[group]})
		}
	}
	costOf := func(spec modelRouteSpec, channelID int) (float64, bool) {
		if assumed {
			return *spec.Price, true
		}
		cost, ok := spec.Costs[channelID]
		return cost, ok
	}
	needed := make([]float64, len(specs))
	for i, spec := range specs {
		if spec.Price == nil || *spec.Price <= 0 {
			return nil, errCannotReprice
		}
		for _, buyer := range buyers {
			if cost, ok := costOf(spec, buyer.channelID); ok {
				needed[i] = max(needed[i], cost/(1-floor)/buyer.ratio)
			}
		}
	}

	factor := markupPriceFactor()
	proposal := &repriceProposal{ModelName: name, Floor: floor, Tiers: map[string]tierMarkup{}, PerRequest: markup.PerRequest}
	after := make([]float64, len(specs))
	if markup.Fixed() {
		raise := 0.0
		for i, spec := range specs {
			raise = max(raise, needed[i]-*spec.Price)
		}
		if raise > 0 {
			markup.PerRequest = roundUpAmount(markup.PerRequest + raise*factor.InexactFloat64())
		}
		price, err := model.ComposeMarkupPrice(markup, factor)
		if err != nil {
			return nil, err
		}
		for i := range after {
			after[i] = price
		}
		proposal.PerRequest = markup.PerRequest
	} else {
		if !tiered || len(billingexpr.UsedUsageKeys(expression)) == 0 {
			return nil, errCannotReprice
		}
		maps.Copy(proposal.Tiers, markup.Tiers)
		terms, err := billingexpr.TierTermPrices(expression)
		if err != nil {
			return nil, errCannotReprice
		}
		for tier, prices := range terms {
			if len(prices) != 1 {
				continue
			}
			fields := slices.Collect(maps.Keys(prices))[0]
			added := tierMarkup{Field: strings.Split(fields, "+")[0]}
			if set, ok := markup.Tiers[tier]; ok {
				added = set
			}
			// Raising the tier by one unit shows which options it prices and
			// how many units each of them has.
			probe, err := billingexpr.AddTierUnitPrices(expression, map[string]billingexpr.UnitPriceAdd{
				tier: {Field: added.Field, Delta: decimal.NewFromInt(1), PerMillion: added.TokensPerSecond > 0}})
			if err != nil {
				continue
			}
			raise := 0.0
			for i, spec := range specs {
				probed, ok := model.ExpressionRequestCost(probe, spec.usage)
				if units := probed - *spec.Price; ok && units > 1e-12 && needed[i] > *spec.Price {
					raise = max(raise, (needed[i]-*spec.Price)/units)
				}
			}
			if raise == 0 {
				continue
			}
			if added.TokensPerSecond > 0 {
				raise = raise * added.TokensPerSecond / 1_000_000
			}
			added.PerSecond = roundUpAmount(added.PerSecond + raise*factor.InexactFloat64())
			if added.PerSecond == 0 {
				delete(proposal.Tiers, tier)
			} else {
				proposal.Tiers[tier] = added
			}
		}
		markup.Tiers = proposal.Tiers
		raised, err := model.ComposeMarkupExpr(markup, factor)
		if err != nil {
			return nil, errCannotReprice
		}
		for i, spec := range specs {
			price, ok := model.ExpressionRequestCost(raised, spec.usage)
			if !ok {
				return nil, errCannotReprice
			}
			after[i] = price
		}
	}

	raised := false
	for i, spec := range specs {
		if after[i] < needed[i]*(1-1e-9) || after[i] < *spec.Price*(1-1e-9) {
			return nil, errCannotReprice
		}
		raised = raised || after[i] > *spec.Price*(1+1e-9)
		byGroup := map[string]*repriceRow{}
		for _, buyer := range buyers {
			cost, ok := costOf(spec, buyer.channelID)
			if !ok {
				continue
			}
			row := byGroup[buyer.group]
			if row == nil {
				row = &repriceRow{Spec: spec.Label, Group: buyer.group, PriceBefore: *spec.Price * buyer.ratio, PriceAfter: after[i] * buyer.ratio,
					MarginBefore: math.Inf(1), MarginAfter: math.Inf(1)}
				byGroup[buyer.group] = row
			}
			row.MarginBefore = min(row.MarginBefore, 1-cost/row.PriceBefore)
			row.MarginAfter = min(row.MarginAfter, 1-cost/row.PriceAfter)
		}
		for _, group := range slices.Sorted(maps.Keys(byGroup)) {
			proposal.Rows = append(proposal.Rows, *byGroup[group])
		}
	}
	if !raised || len(proposal.Rows) == 0 {
		return nil, errCannotReprice
	}
	return proposal, nil
}
