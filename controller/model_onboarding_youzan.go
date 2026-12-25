package controller

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/operation_setting"
)

// youzanPluginKey is the task plugin of channels on api.youzan666.vip (有米).
// That site is a new-api whose public /api/pricing lists every model, but it
// shows prices in a currency of its own, which the generic supplier check
// cannot convert, and it sells its models under names our plugin maps to
// shared model names.
const youzanPluginKey = "youzan"

// youzanYuanPerUnit is the yuan value of one unit of the site's currency.
const youzanYuanPerUnit = 1

// youzanKeyGroup names the price list in a youzan snapshot. The site's user
// groups all pay the listed price.
const youzanKeyGroup = "list"

// youzanPerVideoTier matches one per-video price of the site's video price
// expressions: the tier of a resolution for a request without a reference
// video, and its price.
var youzanPerVideoTier = regexp.MustCompile(`tier\("video-rate-v1:per_call:([^":]+):none",\s*([0-9.]+)\)`)

// youzanPerRequestTier matches one tier of a site expression that charges a
// flat price per request at a resolution.
var youzanPerRequestTier = regexp.MustCompile(`tier\("([^":]+)",\s*u\("requests"\)\s*\*\s*([0-9.]+)\)`)

// youzanPerSecondTier matches one per-second price of the site's video price
// expressions: the tier of a resolution, whether the request carries a
// reference video, and the price of a second.
var youzanPerSecondTier = regexp.MustCompile(`tier\("video-rate-v1:per_second:([^":]+):(?:none|present)",\s*([0-9.]+)\s*\*`)

type youzanPricing struct {
	Success bool `json:"success"`
	Data    []struct {
		ModelName            string         `json:"model_name"`
		BillingExpr          string         `json:"billing_expr"`
		DurationByResolution map[string]any `json:"duration_by_resolution"`
	} `json:"data"`
}

// fetchYouzanPricing reads the site's public price list and turns the models
// the channel serves into supplier rows shaped like new-api /api/pricing
// rows, in yuan. A served model is found by the site id its plugin declares
// for it, else by its own name. Only video models are read: those the site
// sells at one price per video, and those it sells per second. A per-second
// model costs the dearer of its prices with and without a reference video,
// and where the site also charges the seconds of reference videos, those
// seconds cost the same. A resolution the site lists a price for but does not
// generate is left out.
func fetchYouzanPricing(ctx context.Context, baseURL string, served []string, mapping map[string]string) (map[string]map[string]any, map[string]any, *upstreamCurrency, *upstreamKeyGroup, error) {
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
	var prices youzanPricing
	if response.StatusCode != http.StatusOK || common.Unmarshal(body, &prices) != nil || !prices.Success {
		return nil, nil, nil, nil, fmt.Errorf("youzan /api/pricing returned HTTP %d", response.StatusCode)
	}
	if len(prices.Data) == 0 {
		return nil, nil, nil, nil, errors.New("youzan lists no model prices")
	}

	var meta *jsplugin.Meta
	if plugin, ok := jsplugin.DefaultRegistry.Get(youzanPluginKey); ok {
		meta = channelPluginMeta(plugin.Meta, mapping)
	}
	models := make(map[string]map[string]any)
	for _, row := range prices.Data {
		sold := slices.ContainsFunc(served, func(name string) bool {
			sells := strings.TrimSpace(name)
			if meta != nil {
				sells = meta.UpstreamModel(sells)
			}
			return sells == row.ModelName
		})
		if !sold {
			continue
		}
		matches := youzanPerVideoTier.FindAllStringSubmatch(row.BillingExpr, -1)
		if len(matches) == 0 {
			matches = youzanPerRequestTier.FindAllStringSubmatch(row.BillingExpr, -1)
		}
		quantities := []string{"videos"}
		if len(matches) == 0 {
			matches = youzanPerSecondTier.FindAllStringSubmatch(row.BillingExpr, -1)
			quantities = []string{"seconds"}
			if strings.Contains(row.BillingExpr, `u("input_video_seconds")`) {
				quantities = append(quantities, "input_video_seconds")
			}
		}
		tiers := make(map[string]float64)
		for _, match := range matches {
			_, generated := row.DurationByResolution[match[1]]
			price, err := strconv.ParseFloat(match[2], 64)
			if err != nil || price <= 0 || (len(row.DurationByResolution) > 0 && !generated) {
				continue
			}
			tiers[match[1]] = max(tiers[match[1]], price*youzanYuanPerUnit)
		}
		if len(tiers) > 0 {
			addPluginSupplierRows(models, meta, served, row.ModelName, tiers, quantities...)
		}
	}
	group := map[string]any{youzanKeyGroup: 1.0}
	currency := &upstreamCurrency{DisplayType: operation_setting.QuotaDisplayTypeCNY, Rate: 1}
	return models, group, currency, &upstreamKeyGroup{Name: youzanKeyGroup, Ratio: 1}, nil
}
