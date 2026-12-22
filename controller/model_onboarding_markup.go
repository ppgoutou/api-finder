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
