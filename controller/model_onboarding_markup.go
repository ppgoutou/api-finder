package controller

import (
	"errors"
	"fmt"
	"maps"
	"math"
	"net/http"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/billingexpr"
	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"

	"github.com/gin-gonic/gin"
	"github.com/shopspring/decimal"
)

// onboardingMarkupOption keeps each marked-up model's supplier price and the
// fixed amounts added on top of the group-ratio price.
const onboardingMarkupOption = model.OnboardingMarkupOption

// tierMarkup and onboardingMarkup are kept in model, which billing reads.
type (
	tierMarkup       = model.TierMarkup
	onboardingMarkup = model.OnboardingMarkup
)

// How well a supplier pricing draft suits a saved markup.
const (
	markupFits    = 1 // the markup can be added to it
	markupBuiltOn = 2 // it is the price the markup was added to
	markupBasis   = 3 // it comes from the line the price was last applied from
)

// fit rates a supplier pricing draft for this markup: built on it, fitting
// it (a fixed markup needs a fixed price, tier markups every tier), or 0.
func markupFit(markup onboardingMarkup, pricing model.PricingValues) int {
	if markup.Fixed() {
		price := supplierFixedPrice(pricing)
		if price == 0 {
			return 0
		}
		if price == markup.BasePrice {
			return markupBuiltOn
		}
		return markupFits
	}
	expression, _ := pricing["billing_setting.billing_expr"].(string)
	if strings.TrimSpace(expression) == "" {
		return 0
	}
	builtOn := expression == markup.BaseExpr
	markup.BaseExpr = expression
	if _, err := model.ComposeMarkupExpr(markup, markupPriceFactor()); err != nil {
		return 0
	}
	if builtOn {
		return markupBuiltOn
	}
	return markupFits
}

// rebaseMarkup moves a tier markup onto another supplier expression. A flat
// price has one tier, which suppliers and local prices name differently, such
// as "default" and "base": its markup follows the new name. One of the two has
// to be such a plain name, as "480p" and "720p" price different things.
// markupFit stays strict on names: it guesses which line a price was built on.
func rebaseMarkup(markup onboardingMarkup, expression string) onboardingMarkup {
	before, beforeErr := billingexpr.TierTermPrices(markup.BaseExpr)
	after, afterErr := billingexpr.TierTermPrices(expression)
	markup.BaseExpr = expression
	if beforeErr != nil || afterErr != nil || len(before) != 1 || len(after) != 1 {
		return markup
	}
	from, to := slices.Collect(maps.Keys(before))[0], slices.Collect(maps.Keys(after))[0]
	plain := []string{"base", "default"}
	amount, marked := markup.Tiers[from]
	if marked && (slices.Contains(plain, from) || slices.Contains(plain, to)) {
		markup.Tiers = map[string]tierMarkup{to: amount}
	}
	return markup
}

// flatTierPrices reads an expression whose tiers all charge alike: the tier
// names and the unit prices they share, keyed as TierTermPrices keys them.
func flatTierPrices(expression string) ([]string, map[string]decimal.Decimal, bool) {
	tiers, err := billingexpr.TierTermPrices(expression)
	if err != nil {
		return nil, nil, false
	}
	names := slices.Sorted(maps.Keys(tiers))
	shared := tiers[names[0]]
	for _, name := range names[1:] {
		if !maps.EqualFunc(shared, tiers[name], decimal.Decimal.Equal) {
			return nil, nil, false
		}
	}
	return names, shared, len(shared) > 0
}

// supplierPriceOnMarkupTiers writes a supplier pricing draft on the tiers of
// the price the model's markup was built on, when the two name one flat price
// differently: the supplier charges every option alike under "default" while
// the local price repeats that amount per resolution, or the other way round.
// Read on the supplier's own tiers, a plain price move of such a model looks
// like tiers dropped and added. handled is the line's supplier price when last
// handled: the markup's base has to charge that price, which tells the markup
// was built on this line, and the supplier must still name the same tiers.
// Anything else returns the draft as it is.
func supplierPriceOnMarkupTiers(markup onboardingMarkup, handled, pricing model.PricingValues) model.PricingValues {
	handledExpr, _ := handled["billing_setting.billing_expr"].(string)
	expression, _ := pricing["billing_setting.billing_expr"].(string)
	localTiers, local, ok := flatTierPrices(markup.BaseExpr)
	if !ok || handledExpr == "" || expression == "" {
		return pricing
	}
	handledTiers, before, ok := flatTierPrices(handledExpr)
	if !ok {
		return pricing
	}
	tiers, latest, ok := flatTierPrices(expression)
	if !ok || !slices.Equal(tiers, handledTiers) || len(latest) != len(local) || len(before) != len(local) {
		return pricing
	}
	// Tiers named alike are compared as they are, and two single tiers follow
	// rebaseMarkup. Of the rest, one side has to be a single plain tier:
	// "480p" and "720p" price different things even at one amount.
	plain := []string{"base", "default"}
	localPlain := len(localTiers) == 1 && slices.Contains(plain, localTiers[0])
	supplierPlain := len(tiers) == 1 && slices.Contains(plain, tiers[0])
	if localPlain == supplierPlain || slices.ContainsFunc(tiers, func(tier string) bool { return slices.Contains(localTiers, tier) }) {
		return pricing
	}
	rewritten := markup.BaseExpr
	for _, fields := range slices.Sorted(maps.Keys(local)) {
		handledPrice, handledListed := before[fields]
		latestPrice, listed := latest[fields]
		if !handledListed || !listed || !sameAmount(local[fields].InexactFloat64(), handledPrice.InexactFloat64()) {
			return pricing
		}
		// An unchanged price keeps the base as it is written.
		if latestPrice.Equal(handledPrice) {
			continue
		}
		adds := make(map[string]billingexpr.UnitPriceAdd, len(localTiers))
		for _, tier := range localTiers {
			adds[tier] = billingexpr.UnitPriceAdd{Field: fields, Delta: latestPrice.Sub(local[fields])}
		}
		var err error
		if rewritten, err = billingexpr.AddTierUnitPrices(rewritten, adds); err != nil {
			return pricing
		}
	}
	onLocal := maps.Clone(pricing)
	onLocal["billing_setting.billing_expr"] = rewritten
	return onLocal
}

// supplierBaseRatio tells how far a supplier's base price moved for a model
// priced by hand as multiples of it: the supplier lists the model under one
// plain tier with one unit price, while the charged price has its own tiers on
// that usage field, none named like the supplier's. Every charged tier follows
// the base by this ratio, latest over handled. It answers for a model without
// a markup; one with a markup is compared on its markup's base.
func supplierBaseRatio(charged, handled, latest model.PricingValues) (decimal.Decimal, bool) {
	chargedExpr, _ := charged["billing_setting.billing_expr"].(string)
	handledExpr, _ := handled["billing_setting.billing_expr"].(string)
	latestExpr, _ := latest["billing_setting.billing_expr"].(string)
	handledTiers, before, ok := flatTierPrices(handledExpr)
	plain := []string{"base", "default"}
	if !ok || len(handledTiers) != 1 || len(before) != 1 || !slices.Contains(plain, handledTiers[0]) {
		return decimal.Zero, false
	}
	latestTiers, after, ok := flatTierPrices(latestExpr)
	if !ok || !slices.Equal(latestTiers, handledTiers) || len(after) != 1 {
		return decimal.Zero, false
	}
	fields := slices.Collect(maps.Keys(before))[0]
	latestPrice, listed := after[fields]
	if !listed || !before[fields].IsPositive() || !latestPrice.IsPositive() {
		return decimal.Zero, false
	}
	tiers, err := billingexpr.TierTermPrices(chargedExpr)
	if err != nil || len(tiers) < 2 {
		return decimal.Zero, false
	}
	for name, prices := range tiers {
		if _, priced := prices[fields]; name == handledTiers[0] || len(prices) != 1 || !priced {
			return decimal.Zero, false
		}
	}
	// The supplier rows carry float noise, which would spell every price long.
	return latestPrice.Div(before[fields]).Round(10), true
}

// markupPriceFactor is the group ratio customers pay, so a markup lands on
// their bill unchanged after the ratio multiplies the expression.
func markupPriceFactor() decimal.Decimal {
	return decimal.NewFromFloat(ratio_setting.PublicPriceFactor())
}

// supplierFixedPrice is the ModelPrice of a pricing draft that is not an
// expression price, or 0 when it has none.
func supplierFixedPrice(pricing model.PricingValues) float64 {
	if pricing["billing_setting.billing_mode"] == billing_setting.BillingModeTieredExpr {
		return 0
	}
	price, _ := pricing["ModelPrice"].(float64)
	if math.IsNaN(price) || math.IsInf(price, 0) || price <= 0 {
		return 0
	}
	return price
}

// markedUpPricing applies a model's markup to a supplier pricing draft: the
// stored one, or replace when it is given. It returns the draft unchanged for
// a model without a markup, and the markup with its new base otherwise.
func markedUpPricing(name string, pricing model.PricingValues, replace *onboardingMarkup) (model.PricingValues, *onboardingMarkup, error) {
	markup, ok := readOnboardingOption[map[string]onboardingMarkup](onboardingMarkupOption)[name]
	if replace != nil {
		// The supplier price decides whether the new amounts sit on a fixed
		// price or on tiers.
		markup = onboardingMarkup{Tiers: replace.Tiers, PerRequest: replace.PerRequest, BasePrice: supplierFixedPrice(pricing), ChannelID: markup.ChannelID}
		if (markup.Fixed() && len(markup.Tiers) > 0) || (!markup.Fixed() && markup.PerRequest != 0) {
			return nil, nil, errors.New("the markup does not fit the supplier price")
		}
		ok = true
	}
	if !ok {
		return pricing, nil, nil
	}
	if markup.Fixed() {
		base := supplierFixedPrice(pricing)
		if base == 0 {
			return nil, nil, errors.New("this model has a markup, but the supplier price is not a fixed price; clear the markup first")
		}
		markup.BasePrice = base
		price, err := model.ComposeMarkupPrice(markup, markupPriceFactor())
		if err != nil {
			return nil, nil, fmt.Errorf("cannot add the markup to the supplier price: %w", err)
		}
		marked := maps.Clone(pricing)
		marked["ModelPrice"] = price
		return marked, &markup, nil
	}
	expression, _ := pricing["billing_setting.billing_expr"].(string)
	if strings.TrimSpace(expression) == "" {
		return nil, nil, errors.New("this model has a markup, but the supplier price is not an expression; clear the markup first")
	}
	markup = rebaseMarkup(markup, expression)
	composed, err := model.ComposeMarkupExpr(markup, markupPriceFactor())
	if err != nil {
		return nil, nil, fmt.Errorf("cannot add the markup to the supplier price: %w", err)
	}
	marked := maps.Clone(pricing)
	marked["billing_setting.billing_expr"] = composed
	return marked, &markup, nil
}

func saveOnboardingMarkup(name string, markup *onboardingMarkup) error {
	markups := readOnboardingOption[map[string]onboardingMarkup](onboardingMarkupOption)
	if markups == nil {
		markups = map[string]onboardingMarkup{}
	}
	if markup == nil || markup.Empty() {
		delete(markups, name)
	} else {
		markups[name] = *markup
	}
	return writeOnboardingOption(onboardingMarkupOption, markups)
}

// setModelExpression replaces the charged expression of one model, keeping
// the rest of its charged pricing.
func setModelExpression(entry model.ModelPricingEntry, expression string) error {
	pricing := chargedModelPricing(entry.Configured)
	pricing["billing_setting.billing_mode"] = billing_setting.BillingModeTieredExpr
	pricing["billing_setting.billing_expr"] = expression
	return model.UpdateModelPricing([]model.ModelPricingChange{{ModelName: entry.ModelName, ExpectedVersion: entry.Version, Pricing: pricing}})
}

// setModelFixedPrice replaces the charged fixed price of one model, keeping the
// rest of its charged pricing.
func setModelFixedPrice(entry model.ModelPricingEntry, price float64) error {
	pricing := chargedModelPricing(entry.Configured)
	pricing["ModelPrice"] = price
	return model.UpdateModelPricing([]model.ModelPricingChange{{ModelName: entry.ModelName, ExpectedVersion: entry.Version, Pricing: pricing}})
}

// SetOnboardingPriceMarkup sets or clears the markups of one model: per-second
// tier markups on an expression price, or one per-request markup on a fixed
// price. It rewrites the charged price from the supplier price.
func SetOnboardingPriceMarkup(c *gin.Context) {
	var request struct {
		ModelName  string                `json:"model_name"`
		Tiers      map[string]tierMarkup `json:"tiers"`
		PerRequest float64               `json:"per_request"`
	}
	if err := common.DecodeJson(c.Request.Body, &request); err != nil || strings.TrimSpace(request.ModelName) == "" || (len(request.Tiers) > 0 && request.PerRequest != 0) {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid request parameter format"))
		return
	}
	name := strings.TrimSpace(request.ModelName)
	local, err := model.GetModelPricingSnapshot([]string{name})
	if err != nil {
		common.ApiError(c, err)
		return
	}
	entry := local.Entries[0]
	markup, marked := readOnboardingOption[map[string]onboardingMarkup](onboardingMarkupOption)[name]
	if !marked {
		expression, _ := entry.Configured["billing_setting.billing_expr"].(string)
		if entry.Configured["billing_setting.billing_mode"] == billing_setting.BillingModeTieredExpr && strings.TrimSpace(expression) != "" {
			markup.BaseExpr = expression
		} else {
			markup.BasePrice = supplierFixedPrice(entry.Configured)
		}
		if markup.BaseExpr == "" && !markup.Fixed() {
			common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Only expression or fixed prices can take a markup. Confirm the upstream price first."))
			return
		}
	}
	if markup.Fixed() {
		if len(request.Tiers) > 0 {
			common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid request parameter format"))
			return
		}
		markup.PerRequest = request.PerRequest
		price, err := model.ComposeMarkupPrice(markup, markupPriceFactor())
		if err != nil {
			common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage(err.Error()))
			return
		}
		if err := setModelFixedPrice(entry, price); err != nil {
			common.ApiError(c, err)
			return
		}
	} else {
		if request.PerRequest != 0 {
			common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid request parameter format"))
			return
		}
		markup.Tiers = request.Tiers
		expression := markup.BaseExpr
		if len(markup.Tiers) > 0 {
			expression, err = model.ComposeMarkupExpr(markup, markupPriceFactor())
			if err != nil {
				common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage(err.Error()))
				return
			}
		}
		if err := setModelExpression(entry, expression); err != nil {
			common.ApiError(c, err)
			return
		}
	}
	if err := saveOnboardingMarkup(name, &markup); err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "model.pricing.update", map[string]any{"models": []string{name}, "source": "markup"})
	channels, err := upstreamPriceChannels()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	respondUpstreamPriceReport(c, upstreamPriceChannelRows(channels))
}

// recomposeOnboardingMarkups rewrites every marked-up model's price for
// the current group ratio, so customers keep paying the same fixed markup. It
// returns the models it could not update.
func recomposeOnboardingMarkups() []string {
	markups := readOnboardingOption[map[string]onboardingMarkup](onboardingMarkupOption)
	if len(markups) == 0 {
		return nil
	}
	names := slices.Sorted(maps.Keys(markups))
	local, err := model.GetModelPricingSnapshot(names)
	if err != nil {
		common.SysError(common.LogText("failed to read prices of marked-up models: %s", err.Error()))
		return names
	}
	factor := markupPriceFactor()
	failed := make([]string, 0)
	for _, entry := range local.Entries {
		markup := markups[entry.ModelName]
		var err error
		if markup.Fixed() {
			var price float64
			price, err = model.ComposeMarkupPrice(markup, factor)
			if err == nil && entry.Configured["ModelPrice"] == price {
				continue
			}
			if err == nil {
				err = setModelFixedPrice(entry, price)
			}
		} else {
			var expression string
			expression, err = model.ComposeMarkupExpr(markup, factor)
			if err == nil && entry.Configured["billing_setting.billing_expr"] == expression {
				continue
			}
			if err == nil {
				err = setModelExpression(entry, expression)
			}
		}
		if err != nil {
			common.SysError(common.LogText("failed to update the markup of model %s: %s", entry.ModelName, err.Error()))
			failed = append(failed, entry.ModelName)
		}
	}
	return failed
}
