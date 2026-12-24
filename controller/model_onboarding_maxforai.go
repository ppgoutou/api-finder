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
	"github.com/QuantumNous/new-api/setting/operation_setting"
)

// maxforaiPluginKey is the task plugin of channels on maxforai.top (MaxForAI).
// That site lists, on GET /v1/pricing, the yuan prices the channel's own API
// key pays in the key's routing group.
const maxforaiPluginKey = "maxforai"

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
				// VideoReference marks what an order with a reference video
				// costs instead of, or on top of, the plain price.
				VideoReference bool `json:"video_reference"`
			} `json:"tiers"`
		} `json:"pricing"`
		Controls struct {
			PromptMaxLength float64 `json:"prompt_max_length"`
		} `json:"controls"`
		Health struct {
			Status string `json:"status"`
		} `json:"health"`
	} `json:"data"`
}

// maxforaiDownStates are the health words the site gives a listed model it
// cannot serve now. "degraded" still takes orders.
var maxforaiDownStates = []string{"unavailable", "backend_error"}

// fetchMaxforaiPricing reads the site's price list for the channel key and
// turns its video and image models into supplier rows shaped like new-api
// /api/pricing rows, in yuan: a per-request model charges per video or image
// at its resolution, a per-second model per output second, plus the
// reference-video seconds when the site bills their total length at the
// output rate. A model priced any other way is left out. A row is keyed by
// each served model whose plugin declaration names the site's model id, with
// its tiers spelled as that model's usage reports them, or by the site's id
// when no served model sells it.
func fetchMaxforaiPricing(ctx context.Context, baseURL, key string, served []string, mapping map[string]string) (map[string]map[string]any, map[string]any, *upstreamCurrency, *upstreamKeyGroup, error) {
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
		meta = channelPluginMeta(plugin.Meta, mapping)
	}
	models := make(map[string]map[string]any)
	for _, entry := range prices.Data {
		pricing := entry.Pricing
		if pricing.Status != "ready" || (pricing.Currency != "" && pricing.Currency != "CNY") {
			continue
		}
		var quantities []string
		switch {
		case pricing.BillingType == "per_request" && entry.Capability == "video":
			// A per-video usage has no fact for a reference video, so where
			// the site charges more for one, the plugin takes no reference
			// video on that line and the plain price holds for every order.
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
			if tier.VideoReference && pricing.BillingType == "per_request" {
				continue
			}
			mixedUnits = mixedUnits || tier.Unit != pricing.BillingType
			if name := strings.TrimSpace(tier.Resolution); name != "" && tier.Price > 0 {
				tiers[name] = tier.Price
			}
		}
		if len(pricing.Tiers) == 0 && pricing.UnitPrice > 0 {
			tiers[supplierSingleTier] = pricing.UnitPrice
		}
		if mixedUnits || len(tiers) == 0 {
			continue
		}

		keyed := addPluginSupplierRows(models, meta, served, entry.Model, tiers, quantities...)
		stampUpstreamPromptLimit(models, keyed, entry.Controls.PromptMaxLength)
		if slices.Contains(maxforaiDownStates, entry.Health.Status) {
			for _, name := range keyed {
				models[name][upstreamStateField] = entry.Health.Status
			}
		}
	}
	currency := &upstreamCurrency{DisplayType: operation_setting.QuotaDisplayTypeCNY, Rate: 1}
	return models, map[string]any{group: 1.0}, currency, &upstreamKeyGroup{Name: group, Ratio: 1}, nil
}
