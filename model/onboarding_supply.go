package model

import (
	"errors"
	"fmt"
	"math"
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/pkg/billingexpr"
	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"

	"github.com/shopspring/decimal"
)

// OnboardingMarkupOption keeps each marked-up model's supplier price and the
// fixed amounts added on top of the group-ratio price.
const OnboardingMarkupOption = "OnboardingPriceMarkup"

// maxMarkupPerSecond bounds one tier's markup or discount in USD per second
// of video, or per image of a tier priced by image_count.
const maxMarkupPerSecond = 1000

// maxMarkupPerRequest bounds the markup or discount of a fixed price in USD
// per request; image endpoints charge it per image.
const maxMarkupPerRequest = 1000

// TierMarkup is a fixed amount a customer pays per second of video, or per
// image, on top of the group-ratio price of one tier. A negative amount is a
// discount; the tier's unit price must stay above 0.
type TierMarkup struct {
	Field string `json:"field"`
	// PerSecond is USD per unit of Field: per image when Field counts images.
	PerSecond float64 `json:"per_second"`
	// TokensPerSecond converts the amount for a token-priced tier; it is zero
	// when the tier is priced per second or per image.
	TokensPerSecond float64 `json:"tokens_per_second,omitempty"`
}

// OnboardingMarkup is either a set of tier markups on a supplier expression
// or one markup on a supplier fixed price.
type OnboardingMarkup struct {
	// BaseExpr is the supplier expression the tier markups are added to.
	BaseExpr string                `json:"base_expr,omitempty"`
	Tiers    map[string]TierMarkup `json:"tiers"`
	// BasePrice is the supplier fixed price (ModelPrice) in USD per request,
	// which image endpoints charge per image.
	BasePrice float64 `json:"base_price,omitempty"`
	// PerRequest is the fixed amount added to the group-ratio price of each
	// request (each image); negative for a discount.
	PerRequest float64 `json:"per_request,omitempty"`
	// ChannelID is the supplier line whose price the base was applied from;
	// 0 for a markup saved before lines were recorded.
	ChannelID int `json:"channel_id,omitempty"`
}

// Fixed reports whether the markup is on a fixed price rather than tiers.
func (markup OnboardingMarkup) Fixed() bool {
	return markup.BasePrice > 0
}

// Empty reports whether the markup adds nothing.
func (markup OnboardingMarkup) Empty() bool {
	return len(markup.Tiers) == 0 && markup.PerRequest == 0
}

func validateTierMarkup(name string, markup TierMarkup) error {
	if strings.TrimSpace(markup.Field) == "" {
		return fmt.Errorf("tier %q: usage field is required", name)
	}
	if math.IsNaN(markup.PerSecond) || markup.PerSecond == 0 || math.Abs(markup.PerSecond) > maxMarkupPerSecond {
		return fmt.Errorf("tier %q: markup must not be 0 and at most %d per unit either way", name, maxMarkupPerSecond)
	}
	if math.IsNaN(markup.TokensPerSecond) || math.IsInf(markup.TokensPerSecond, 0) || markup.TokensPerSecond < 0 {
		return fmt.Errorf("tier %q: tokens per second must be finite and not negative", name)
	}
	return nil
}

// ComposeMarkupExpr adds each tier's markup, divided by the price factor, to
// the supplier expression. A token tier's per-second amount becomes a price
// per 1M tokens through its tokens per second.
func ComposeMarkupExpr(markup OnboardingMarkup, factor decimal.Decimal) (string, error) {
	if !factor.IsPositive() {
		return "", errors.New("the default group ratio must be above 0 to add a markup")
	}
	adds := make(map[string]billingexpr.UnitPriceAdd, len(markup.Tiers))
	for name, tier := range markup.Tiers {
		if err := validateTierMarkup(name, tier); err != nil {
			return "", err
		}
		delta := decimal.NewFromFloat(tier.PerSecond)
		if tier.TokensPerSecond > 0 {
			delta = delta.Mul(decimal.NewFromInt(1_000_000)).Div(decimal.NewFromFloat(tier.TokensPerSecond))
		}
		adds[name] = billingexpr.UnitPriceAdd{
			Field:      tier.Field,
			Delta:      delta.DivRound(factor, 10),
			PerMillion: tier.TokensPerSecond > 0,
		}
	}
	return billingexpr.AddTierUnitPrices(markup.BaseExpr, adds)
}

// ComposeMarkupPrice adds the per-request markup, divided by the price factor,
// to the supplier fixed price. The result must stay above 0.
func ComposeMarkupPrice(markup OnboardingMarkup, factor decimal.Decimal) (float64, error) {
	if !factor.IsPositive() {
		return 0, errors.New("the default group ratio must be above 0 to add a markup")
	}
	if math.IsNaN(markup.BasePrice) || math.IsInf(markup.BasePrice, 0) || markup.BasePrice <= 0 {
		return 0, errors.New("the supplier price must be above 0")
	}
	if math.IsNaN(markup.PerRequest) || math.Abs(markup.PerRequest) > maxMarkupPerRequest {
		return 0, fmt.Errorf("markup must be at most %d per request either way", maxMarkupPerRequest)
	}
	price := decimal.NewFromFloat(markup.BasePrice).Add(decimal.NewFromFloat(markup.PerRequest).DivRound(factor, 10))
	if !price.IsPositive() {
		return 0, errors.New("the final price must stay above 0")
	}
	return price.InexactFloat64(), nil
}

// composedMarkup is a markup added to its supplier price: the expression or
// fixed price the model is charged while the markup is current.
type composedMarkup struct {
	expr  string
	price float64
	ok    bool
}

// markupCache keeps the parsed markup option, and each model's composed
// price, until the option text or the price factor changes.
var markupCache struct {
	sync.Mutex
	raw      string
	factor   float64
	parsed   map[string]OnboardingMarkup
	composed map[string]composedMarkup
}

// cachedMarkup returns a model's markup and, when compose is set, its
// composed price, parsing and composing only after the option or the price
// factor changed.
func cachedMarkup(modelName string, compose bool) (OnboardingMarkup, composedMarkup, bool) {
	common.OptionMapRWMutex.RLock()
	raw := common.OptionMap[OnboardingMarkupOption]
	common.OptionMapRWMutex.RUnlock()
	factor := ratio_setting.PublicPriceFactor()

	markupCache.Lock()
	defer markupCache.Unlock()
	if markupCache.parsed == nil || raw != markupCache.raw {
		parsed := map[string]OnboardingMarkup{}
		if strings.TrimSpace(raw) != "" && common.UnmarshalJsonStr(raw, &parsed) != nil {
			parsed = map[string]OnboardingMarkup{}
		}
		markupCache.raw, markupCache.parsed, markupCache.composed = raw, parsed, nil
	}
	if factor != markupCache.factor || markupCache.composed == nil {
		markupCache.factor, markupCache.composed = factor, map[string]composedMarkup{}
	}
	markup, ok := markupCache.parsed[modelName]
	if !ok || !compose {
		return markup, composedMarkup{}, ok
	}
	composed, cached := markupCache.composed[modelName]
	if !cached {
		if markup.Fixed() {
			price, err := ComposeMarkupPrice(markup, decimal.NewFromFloat(factor))
			composed = composedMarkup{price: price, ok: err == nil}
		} else if strings.TrimSpace(markup.BaseExpr) != "" {
			expr, err := ComposeMarkupExpr(markup, decimal.NewFromFloat(factor))
			composed = composedMarkup{expr: expr, ok: err == nil}
		}
		markupCache.composed[modelName] = composed
	}
	return markup, composed, true
}

// GetOnboardingSupplyPrice returns the markup of a model whose charged price
// carries one: its supplier expression or fixed price and the amounts added.
// A model without a markup is charged its supplier price as configured.
func GetOnboardingSupplyPrice(modelName string) (OnboardingMarkup, bool) {
	markup, _, ok := cachedMarkup(modelName, false)
	return markup, ok
}

// GetCurrentSupplyPrice returns the supplier price under a model's charged
// price, only while that price is still its markup added to that supplier
// price. A markup left behind by a price edited by hand no longer tells what
// the model costs, so it gives none.
func GetCurrentSupplyPrice(modelName string) (OnboardingMarkup, bool) {
	markup, composed, ok := cachedMarkup(modelName, true)
	if !ok || !composed.ok {
		return OnboardingMarkup{}, false
	}
	tiered := billing_setting.GetBillingMode(modelName) == billing_setting.BillingModeTieredExpr
	if markup.Fixed() {
		price, priced := ratio_setting.GetModelPrice(modelName, false)
		if !priced || tiered || math.Abs(price-composed.price) > 1e-9*math.Max(1, math.Abs(price)) {
			return OnboardingMarkup{}, false
		}
		return markup, true
	}
	expression, exists := billing_setting.GetBillingExpr(modelName)
	if !exists || !tiered || expression != composed.expr {
		return OnboardingMarkup{}, false
	}
	return markup, true
}
