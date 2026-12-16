package controller

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
)

// maxforaiPluginKey is the task plugin of channels on maxforai.top (MaxForAI).
// That site lists, on GET /v1/pricing, the yuan prices the channel's own API
// key pays in the key's routing group.
const maxforaiPluginKey = "maxforai"

// maxforaiSingleTier names the one tier of a model the site prices without
// resolutions.
const maxforaiSingleTier = "default"

type maxforaiPricing struct {
	Currency string `json:"currency"`
	Group    string `json:"group"`
	Data     []struct {
		Model      string `json:"model"`
		Capability string `json:"capability"`
		Pricing    struct {
			Currency              string  `json:"currency"`
			BillingType           string  `json:"billing_type"`
			Status                string  `json:"status"`
			UnitPrice             float64 `json:"unit_price"`
			ReferenceVideoBilling string  `json:"reference_video_billing"`
			Tiers                 []struct {
				Resolution string  `json:"resolution"`
				Unit       string  `json:"unit"`
				Price      float64 `json:"price"`
			} `json:"tiers"`
		} `json:"pricing"`
	} `json:"data"`
}

// fetchMaxforaiPricing reads the site's price list for the channel key and
// turns its video and image models into supplier rows shaped like new-api
// /api/pricing rows, in yuan: a per-request model charges per video or image
// at its resolution, a per-second model per output second, plus the
// reference-video seconds when the site bills their total length at the
// output rate. A model priced any other way is left out. A row is keyed by
// each served model whose plugin declaration names the site's model id, with
// its tiers spelled as that model's usage reports them, or by the site's id
// when no served model sells it.
func fetchMaxforaiPricing(ctx context.Context, baseURL, key string, served []string) (map[string]map[string]any, map[string]any, *upstreamCurrency, *upstreamKeyGroup, error) {
	ctx, cancel := context.WithTimeout(ctx, onboardingPriceFetchTimeout)
	defer cancel()
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, strings.TrimRight(baseURL, "/")+"/v1/pricing", nil)
	if err != nil {
		return nil, nil, nil, nil, err
	}
	request.Header.Set("Authorization", "Bearer "+key)
	response, err := service.GetHttpClient().Do(request)
	if err != nil {
		return nil, nil, nil, nil, err
	}
	defer response.Body.Close()
	body, err := io.ReadAll(io.LimitReader(response.Body, onboardingPriceMaxResponseBytes))
	if err != nil {
		return nil, nil, nil, nil, err
	}
	var prices maxforaiPricing
	if response.StatusCode != http.StatusOK || common.Unmarshal(body, &prices) != nil {
		return nil, nil, nil, nil, fmt.Errorf("maxforai /v1/pricing returned HTTP %d", response.StatusCode)
	}
	if prices.Currency != "CNY" {
		return nil, nil, nil, nil, fmt.Errorf("maxforai lists prices in %q, not CNY", prices.Currency)
	}
	if len(prices.Data) == 0 {
		return nil, nil, nil, nil, errors.New("maxforai lists no models")
	}
	group := strings.TrimSpace(prices.Group)
	if group == "" {
		group = "default"
	}

	var meta *jsplugin.Meta
	if plugin, ok := jsplugin.DefaultRegistry.Get(maxforaiPluginKey); ok {
		meta = &plugin.Meta
	}
	models := make(map[string]map[string]any)
	for _, entry := range prices.Data {
		pricing := entry.Pricing
		if pricing.Status != "ready" || (pricing.Currency != "" && pricing.Currency != "CNY") {
			continue
		}
		var quantities []string
		switch {
		case pricing.BillingType == "per_request" && pricing.ReferenceVideoBilling == "" && entry.Capability == "video":
			quantities = []string{"videos"}
		case pricing.BillingType == "per_request" && pricing.ReferenceVideoBilling == "" && entry.Capability == "image":
			quantities = []string{"image_count"}
		case pricing.BillingType == "per_second" && entry.Capability == "video":
			switch pricing.ReferenceVideoBilling {
			case "":
				quantities = []string{"seconds"}
			case "round_total_seconds_at_output_resolution", "ceil_total_seconds_at_output_resolution":
				quantities = []string{"seconds", "input_video_seconds"}
			}
		}
		if len(quantities) == 0 {
			continue
		}
		tiers := make(map[string]float64, len(pricing.Tiers))
		mixedUnits := false
		for _, tier := range pricing.Tiers {
			mixedUnits = mixedUnits || tier.Unit != pricing.BillingType
			if name := strings.TrimSpace(tier.Resolution); name != "" && tier.Price > 0 {
				tiers[name] = tier.Price
			}
		}
		if len(pricing.Tiers) == 0 && pricing.UnitPrice > 0 {
			tiers[maxforaiSingleTier] = pricing.UnitPrice
		}
		if mixedUnits || len(tiers) == 0 {
			continue
		}

		sold := false
		for _, name := range served {
			name = strings.TrimSpace(name)
			upstream := name
			if meta != nil {
				upstream = meta.UpstreamModel(name)
			}
			// Exact: the site lists ids that differ only in case, such as
			// NanoBanana-3 and nanobanana-3, at different prices.
			if upstream != entry.Model {
				continue
			}
			sold = true
			named := tiers
			if meta != nil {
				// The site may spell a tier "1k" where the model's usage
				// reports "1K"; the expression must compare the reported name.
				schema, _ := meta.UsageForModel(name)
				if declared := schema["resolution"].Enum; len(declared) > 0 {
					named = make(map[string]float64, len(tiers))
					for tier, price := range tiers {
						for _, spelling := range declared {
							if strings.EqualFold(spelling, tier) {
								tier = spelling
								break
							}
						}
						named[tier] = price
					}
				}
			}
			models[name] = map[string]any{
				"billing_mode": billing_setting.BillingModeTieredExpr,
				"billing_expr": resolutionTierExpression(named, quantities...),
			}
		}
		if !sold {
			models[entry.Model] = map[string]any{
				"billing_mode": billing_setting.BillingModeTieredExpr,
				"billing_expr": resolutionTierExpression(tiers, quantities...),
			}
		}
	}
	currency := &upstreamCurrency{DisplayType: operation_setting.QuotaDisplayTypeCNY, Rate: 1}
	return models, map[string]any{group: 1.0}, currency, &upstreamKeyGroup{Name: group, Ratio: 1}, nil
}
