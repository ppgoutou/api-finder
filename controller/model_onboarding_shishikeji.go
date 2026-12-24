package controller

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/shopspring/decimal"
)

// shishikejiPluginKey is the task plugin of channels on api.shishikeji.com
// (映界). That site is not a new-api: its public /api/pricing lists credit
// prices per model and resolution, readable without any key.
const shishikejiPluginKey = "shishikeji"

// shishikejiCreditsPerYuan is the site's credit rate: 10 credits are 1 yuan.
const shishikejiCreditsPerYuan = 10

// shishikejiKeyGroup names the price list in a shishikeji snapshot. The site
// has no groups or discounts: a license key pays the listed price.
const shishikejiKeyGroup = "list"

// shishikejiModelAliases are channel models whose names do not follow the
// "<site model>-SJ" rule, mapped to the site model they sell.
var shishikejiModelAliases = map[string]string{
	"seedance-2.5-flash-SJ": "Flash-2.5",
	"seedance-2.5-tehui-SJ": "tehui-2.5",
}

type shishikejiPricing struct {
	Status string `json:"status"`
	Rules  struct {
		Prices        map[string]map[string]float64 `json:"model_resolution_customer_prices"`
		PriceTypes    map[string]string             `json:"model_resolution_price_types"`
		PromptLimits  map[string]float64            `json:"model_prompt_max_characters"`
		MeteredInputs []string                      `json:"reference_input_metered_models"`
	} `json:"rules"`
}

// fetchShishikejiPricing reads the site's public price list and turns it into
// supplier rows shaped like new-api /api/pricing rows, in yuan: a "fixed"
// model charges per video at its resolution, a "per_second" model per output
// second, plus the reference-video seconds the site meters for it. A model is
// keyed by the channel model that sells it, or by its own name when the
// channel does not serve it.
func fetchShishikejiPricing(ctx context.Context, baseURL string, served []string) (map[string]map[string]any, map[string]any, *upstreamCurrency, *upstreamKeyGroup, error) {
	ctx, cancel := context.WithTimeout(ctx, onboardingPriceFetchTimeout)
	defer cancel()
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, strings.TrimRight(baseURL, "/")+"/api/pricing", nil)
	if err != nil {
		return nil, nil, nil, nil, err
	}
	response, err := service.GetHttpClient().Do(request)
	if err != nil {
		return nil, nil, nil, nil, err
	}
	defer response.Body.Close()
	body, err := io.ReadAll(io.LimitReader(response.Body, onboardingPriceMaxResponseBytes))
	if err != nil {
		return nil, nil, nil, nil, err
	}
	var prices shishikejiPricing
	if response.StatusCode != http.StatusOK || common.Unmarshal(body, &prices) != nil || prices.Status != "success" {
		return nil, nil, nil, nil, fmt.Errorf("shishikeji /api/pricing returned HTTP %d", response.StatusCode)
	}
	if len(prices.Rules.Prices) == 0 {
		return nil, nil, nil, nil, errors.New("shishikeji lists no model prices")
	}

	models := make(map[string]map[string]any)
	for upstream, credits := range prices.Rules.Prices {
		var quantities []string
		switch prices.Rules.PriceTypes[upstream] {
		case "fixed":
			quantities = []string{"videos"}
		case "per_second":
			quantities = []string{"seconds"}
			if slices.Contains(prices.Rules.MeteredInputs, upstream) {
				quantities = append(quantities, "input_video_seconds")
			}
		default:
			continue
		}
		tiers := make(map[string]float64, len(credits))
		for resolution, price := range credits {
			if price > 0 {
				// Divided in decimal so 12.3 credits list as 1.23 yuan.
				tiers[resolution] = decimal.NewFromFloat(price).DivRound(decimal.NewFromInt(shishikejiCreditsPerYuan), 8).InexactFloat64()
			}
		}
		if len(tiers) == 0 {
			continue
		}
		names := make([]string, 0, 1)
		for _, name := range served {
			if sold := shishikejiServedModel(name); sold != "" && strings.EqualFold(sold, upstream) {
				names = append(names, strings.TrimSpace(name))
			}
		}
		if len(names) == 0 {
			names = append(names, upstream)
		}
		for _, name := range names {
			models[name] = map[string]any{
				"billing_mode": billing_setting.BillingModeTieredExpr,
				"billing_expr": resolutionTierExpression(tiers, quantities...),
			}
		}
		stampUpstreamPromptLimit(models, names, prices.Rules.PromptLimits[upstream])
	}
	group := map[string]any{shishikejiKeyGroup: 1.0}
	currency := &upstreamCurrency{DisplayType: operation_setting.QuotaDisplayTypeCNY, Rate: 1}
	return models, group, currency, &upstreamKeyGroup{Name: shishikejiKeyGroup, Ratio: 1}, nil
}

// shishikejiServedModel names the site model a channel model sells: the site
// id the plugin declares for it (a name shared with another supplier, such as
// "seedance-2.5-flat"), an alias, else the channel name without its "-SJ"
// suffix. Callers compare it with the site's names ignoring case, so
// "happywan-prime-SJ" sells "happywan-Prime". Empty when the name has none.
func shishikejiServedModel(name string) string {
	name = strings.TrimSpace(name)
	if plugin, ok := jsplugin.DefaultRegistry.Get(shishikejiPluginKey); ok {
		if upstream := plugin.Meta.UpstreamModels[name]; upstream != "" {
			return upstream
		}
	}
	if upstream, ok := shishikejiModelAliases[name]; ok {
		return upstream
	}
	base, ok := strings.CutSuffix(name, "-SJ")
	if !ok {
		return ""
	}
	return base
}
