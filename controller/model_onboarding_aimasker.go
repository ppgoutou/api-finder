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
	"github.com/QuantumNous/new-api/setting/operation_setting"
)

// aimaskerPluginKey is the task plugin of channels on vip.aimasker.com
// (AiMasker). That site lists, on GET /v1/models?intake=open, the yuan price
// of each model the channel's own API key may order.
const aimaskerPluginKey = "aimasker"

// aimaskerKeyGroup names the price list in an aimasker snapshot. The site
// has no groups: a key pays the listed price.
const aimaskerKeyGroup = "list"

type aimaskerModel struct {
	ID           string `json:"id"`
	Capabilities struct {
		MaxPromptChars float64 `json:"maxPromptChars"`
	} `json:"capabilities"`
	Pricing struct {
		Unit             string             `json:"unit"`
		Price            *float64           `json:"price"`
		ResolutionPrices map[string]float64 `json:"resolutionPrices"`
		// VideoReferenceMultiplier scales the quote of an order that carries a
		// reference video; usage has no fact for that, so such a model is left
		// out unless the multiplier is 1.
		VideoReferenceMultiplier *float64 `json:"videoReferenceMultiplier"`
	} `json:"pricing"`
}

// fetchAimaskerPricing reads the site's model list for the channel key and
// turns it into supplier rows shaped like new-api /api/pricing rows, in yuan:
// a "task" model charges per video at its resolution, a "second" model per
// output second. Rows are keyed as addPluginSupplierRows describes.
func fetchAimaskerPricing(ctx context.Context, baseURL, key string, served []string, mapping map[string]string) (map[string]map[string]any, map[string]any, *upstreamCurrency, *upstreamKeyGroup, error) {
	ctx, cancel := context.WithTimeout(ctx, onboardingPriceFetchTimeout)
	defer cancel()
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, strings.TrimRight(baseURL, "/")+"/v1/models?intake=open", nil)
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
	// The API answers with data[]; the site's own pages use items[].
	var list struct {
		Data  []aimaskerModel `json:"data"`
		Items []aimaskerModel `json:"items"`
	}
	if response.StatusCode != http.StatusOK || common.Unmarshal(body, &list) != nil {
		return nil, nil, nil, nil, fmt.Errorf("aimasker /v1/models returned HTTP %d", response.StatusCode)
	}
	entries := list.Data
	if len(entries) == 0 {
		entries = list.Items
	}
	if len(entries) == 0 {
		return nil, nil, nil, nil, errors.New("aimasker lists no models")
	}

	var meta *jsplugin.Meta
	if plugin, ok := jsplugin.DefaultRegistry.Get(aimaskerPluginKey); ok {
		meta = channelPluginMeta(plugin.Meta, mapping)
	}
	models := make(map[string]map[string]any)
	for _, entry := range entries {
		pricing := entry.Pricing
		if multiplier := pricing.VideoReferenceMultiplier; multiplier != nil && *multiplier != 1 {
			continue
		}
		var quantity string
		switch pricing.Unit {
		case "task":
			quantity = "videos"
		case "second":
			quantity = "seconds"
		default:
			continue
		}
		tiers := make(map[string]float64, len(pricing.ResolutionPrices))
		for resolution, price := range pricing.ResolutionPrices {
			if name := strings.TrimSpace(resolution); name != "" && price > 0 {
				tiers[name] = price
			}
		}
		if len(tiers) == 0 && pricing.Price != nil && *pricing.Price > 0 {
			tiers[supplierSingleTier] = *pricing.Price
		}
		if strings.TrimSpace(entry.ID) == "" || len(tiers) == 0 {
			continue
		}
		keyed := addPluginSupplierRows(models, meta, served, strings.TrimSpace(entry.ID), tiers, quantity)
		stampUpstreamPromptLimit(models, keyed, entry.Capabilities.MaxPromptChars)
	}
	currency := &upstreamCurrency{DisplayType: operation_setting.QuotaDisplayTypeCNY, Rate: 1}
	return models, map[string]any{aimaskerKeyGroup: 1.0}, currency, &upstreamKeyGroup{Name: aimaskerKeyGroup, Ratio: 1}, nil
}
