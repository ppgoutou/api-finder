package controller

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"net/http"
	"net/url"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"gorm.io/gorm"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/billingexpr"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"

	"github.com/gin-gonic/gin"
	"github.com/shopspring/decimal"
)

// Option keys. The token key ends in "Token" so GET /api/option masks it.
const (
	onboardingPricingTokenOption    = "OnboardingUpstreamPricingToken"
	onboardingPriceSnapshotOption   = "OnboardingUpstreamPriceSnapshot"
	onboardingPriceFetchTimeout     = 20 * time.Second
	onboardingPriceMaxResponseBytes = 16 << 20
	onboardingGroupRatioModel       = ""
)

// upstreamPriceFields are the per-model fields of a new-api /api/pricing row
// that change what the supplier charges.
var upstreamPriceFields = []string{
	"quota_type", "model_ratio", "model_price", "completion_ratio",
	"cache_ratio", "create_cache_ratio", "image_ratio", "audio_ratio",
	"audio_completion_ratio", "billing_mode", "billing_expr", "billing_plugin_variants",
}

// upstreamKeyGroupRatioField is stamped on the supplier rows of the models a
// channel offers: the ratio of the group its key bills in. The supplier never
// sends it, but a change to it changes what each of those models costs.
const upstreamKeyGroupRatioField = "key_group_ratio"

// upstreamModelGroupRatioField is a supplier row's own group → ratio table. A
// supplier that sets ratios per model charges by it instead of by the list's
// overall group ratio. The part that matters, the key's ratio, is compared as
// upstreamKeyGroupRatioField.
const upstreamModelGroupRatioField = "group_ratio"

// upstreamAutoKeyGroup is new-api's group name for a key that takes its group
// from the supplier's auto_groups list.
const upstreamAutoKeyGroup = "auto"

// upstreamStateField is stamped on the supplier row of a model the supplier
// lists but reports it cannot serve now, with the supplier's word for it. It
// is not a price and never takes part in price comparisons.
const upstreamStateField = "supplier_state"

// upstreamPromptLimitField is stamped on the supplier row of a model whose
// catalog states the longest prompt it takes, in characters. It never takes
// part in price comparisons; syncUpstreamPromptLimits reads it.
const upstreamPromptLimitField = "prompt_max_length"

// upstreamComparedFields are the per-model fields a price check compares.
var upstreamComparedFields = append(slices.Clone(upstreamPriceFields), upstreamKeyGroupRatioField)

type upstreamPriceSnapshot struct {
	BaselineTime  int64                     `json:"baseline_time"`
	Baseline      map[string]map[string]any `json:"baseline"`
	BaselineGroup map[string]any            `json:"baseline_group_ratio"`
	LatestTime    int64                     `json:"latest_time"`
	Latest        map[string]map[string]any `json:"latest"`
	LatestGroup   map[string]any            `json:"latest_group_ratio"`
	// LatestDescriptions keeps the supplier's model descriptions as material
	// for onboarding drafts; they never take part in price comparisons.
	LatestDescriptions map[string]string `json:"latest_descriptions,omitempty"`
	// LatestCurrency is how the supplier displays its prices. Nil for a
	// snapshot taken before the currency was read: its drafts wait for the
	// next check instead of guessing.
	LatestCurrency *upstreamCurrency `json:"latest_currency,omitempty"`
	// LatestKeyGroup is the supplier group of the channel key and its ratio:
	// the supplier charges its listed price times that ratio. Nil for a
	// snapshot taken before the group was read.
	LatestKeyGroup *upstreamKeyGroup `json:"latest_key_group,omitempty"`
}

type upstreamKeyGroup struct {
	Name  string  `json:"name"`
	Ratio float64 `json:"ratio"`
}

// keyGroupRatio is what the supplier multiplies the listed price of one row by
// for the channel key: the row's own ratio for the key's group when it has
// one, else the group's overall ratio. Zero when the key's group is unknown.
func (snapshot upstreamPriceSnapshot) keyGroupRatio(row map[string]any) float64 {
	if snapshot.LatestKeyGroup == nil {
		return 0
	}
	own, _ := row[upstreamModelGroupRatioField].(map[string]any)
	if ratio, ok := own[snapshot.LatestKeyGroup.Name].(float64); ok && ratio > 0 {
		return ratio
	}
	return snapshot.LatestKeyGroup.Ratio
}

// supplyScale turns one listed price unit of a supplier row into what the
// channel key pays, in the local internal unit: today's currency conversion
// times the key group ratio stamped on the row, or the ratio the row has now
// when none was stamped.
func (snapshot upstreamPriceSnapshot) supplyScale(row map[string]any) (decimal.Decimal, error) {
	scale, err := snapshot.LatestCurrency.priceScale()
	if err != nil {
		return decimal.Zero, err
	}
	ratio, stamped := row[upstreamKeyGroupRatioField].(float64)
	if !stamped || ratio <= 0 {
		ratio = snapshot.keyGroupRatio(row)
	}
	if snapshot.LatestKeyGroup == nil || ratio <= 0 {
		return decimal.Zero, errors.New(upstreamPriceKeyGroupUnknown)
	}
	return scale.Mul(decimal.NewFromFloat(ratio)), nil
}

// stampKeyGroupRatio records the key's group ratio on the latest rows of the
// given models, so a supplier moving the key to another group, or changing
// its group's ratio, reports those models as repriced. A baseline row from
// before the ratio was stamped takes the ratio its key group had at baseline
// time; when that group was not listed then, the row stays unstamped and the
// model shows as changed until handled.
func (snapshot *upstreamPriceSnapshot) stampKeyGroupRatio(models []string) {
	if snapshot.LatestKeyGroup == nil {
		return
	}
	group := snapshot.LatestKeyGroup.Name
	for _, name := range models {
		name = strings.TrimSpace(name)
		if latest, ok := snapshot.Latest[name]; ok {
			latest[upstreamKeyGroupRatioField] = snapshot.keyGroupRatio(latest)
		}
		baseline, ok := snapshot.Baseline[name]
		if !ok {
			continue
		}
		own, _ := baseline[upstreamModelGroupRatioField].(map[string]any)
		ratio, known := own[group].(float64)
		if !known {
			ratio, known = snapshot.BaselineGroup[group].(float64)
		}
		if _, stamped := baseline[upstreamKeyGroupRatioField]; !stamped && known {
			baseline[upstreamKeyGroupRatioField] = ratio
		}
	}
}

// adoptServedLines takes the latest supplier row as the handled one for each
// given model that has none yet: a line set up outside the review, by adding
// the model to the channel or to a route, starts from the price it was set up
// at instead of reading as repriced on its first check.
func (snapshot *upstreamPriceSnapshot) adoptServedLines(models []string) {
	for _, name := range models {
		name = strings.TrimSpace(name)
		latest, listed := snapshot.Latest[name]
		if !listed {
			continue
		}
		if _, handled := snapshot.Baseline[name]; handled {
			continue
		}
		if snapshot.Baseline == nil {
			snapshot.Baseline = map[string]map[string]any{}
		}
		snapshot.Baseline[name] = maps.Clone(latest)
	}
}

// upstreamCurrency is the supplier's /api/status display currency. new-api
// stores every price in one internal unit and shows it multiplied by the
// display rate, so a supplier displaying CNY at rate 1 means yuan where this
// site means dollars.
type upstreamCurrency struct {
	DisplayType string  `json:"display_type"`
	Rate        float64 `json:"usd_exchange_rate"`
	// QuotaPerUnit is the supplier's quota for one internal unit. Zero for a
	// snapshot taken before it was read.
	QuotaPerUnit float64 `json:"quota_per_unit,omitempty"`
}

// priceScale is the factor that turns one supplier price unit into the local
// internal unit (USD). A CNY supplier unit is worth its rate in yuan; a USD or
// token-display supplier already prices in dollars.
func (currency *upstreamCurrency) priceScale() (decimal.Decimal, error) {
	if currency == nil {
		return decimal.Zero, errors.New(upstreamPriceCurrencyUnknown)
	}
	switch currency.DisplayType {
	case operation_setting.QuotaDisplayTypeCNY:
		if currency.Rate <= 0 || operation_setting.USDExchangeRate <= 0 {
			return decimal.Zero, errors.New(upstreamPriceCurrencyUnsupported)
		}
		return decimal.NewFromFloat(currency.Rate).DivRound(decimal.NewFromFloat(operation_setting.USDExchangeRate), 16), nil
	case operation_setting.QuotaDisplayTypeCustom:
		return decimal.Zero, errors.New(upstreamPriceCurrencyUnsupported)
	}
	return decimal.NewFromInt(1), nil
}

type upstreamPriceField struct {
	Field    string `json:"field"`
	Previous any    `json:"previous"`
	Current  any    `json:"current"`
}

// upstreamPriceChange is one difference between the acknowledged baseline and
// the latest fetch. An empty ModelName means the supplier's group ratios.
type upstreamPriceChange struct {
	ChannelID   int                  `json:"channel_id"`
	ChannelName string               `json:"channel_name"`
	ModelName   string               `json:"model_name"`
	Kind        string               `json:"kind"`
	Fields      []upstreamPriceField `json:"fields"`
}

type upstreamPriceChannel struct {
	ID           int    `json:"id"`
	Name         string `json:"name"`
	BaseURL      string `json:"base_url"`
	HasToken     bool   `json:"has_token"`
	BaselineTime int64  `json:"baseline_time"`
	LatestTime   int64  `json:"latest_time"`
	Status       string `json:"status,omitempty"`
	Error        string `json:"error,omitempty"`
	models       []string
	// modelMapping is the channel's own renaming of the models it serves. A
	// second channel of one supplier sells the supplier's other line of a
	// shared model by naming that line's id here.
	modelMapping map[string]string
	// pendingModels are the supplier's models the channel does not serve yet.
	pendingModels []string
	// fenglang marks a channel on fenglang.cloud, whose prices come from its
	// own API and are read with the channel key unless a token is stored.
	fenglang bool
	// shishikeji marks a channel on api.shishikeji.com, whose public price
	// list needs no token.
	shishikeji bool
	// maxforai marks a channel on maxforai.top, whose price list is read with
	// the channel key.
	maxforai bool
	// aimasker marks a channel on vip.aimasker.com, whose model list is read
	// with the channel key.
	aimasker bool
	// youzan marks a channel on api.youzan666.vip, whose public price list
	// is read without any key.
	youzan bool
}

// upstreamModelPrice is the supplier's latest price for one served model,
// already turned into the local pricing draft that charges the same.
type upstreamModelPrice struct {
	ChannelID   int                 `json:"channel_id"`
	ChannelName string              `json:"channel_name"`
	Pricing     model.PricingValues `json:"pricing,omitempty"`
	Error       string              `json:"error,omitempty"`
	InSync      bool                `json:"in_sync"`
	// PerVideo marks a price by the number of videos alone, which video cards
	// can pay for.
	PerVideo bool `json:"per_video,omitempty"`
	// pending marks a model no channel serves yet. Its price is shown for
	// review but never applied by a scheduled check.
	pending bool
}

// Supplier rows that cannot become a local draft. They are frontend locale keys.
const (
	upstreamPriceVariantsDiffer = "The supplier prices this model differently per plugin"
	upstreamPriceUnusable       = "The supplier price list has no usable price for this model"
	// The currency keys block a draft whose price would be read in the wrong unit.
	upstreamPriceCurrencyUnknown     = "The supplier's currency is not known yet. Check upstream prices again."
	upstreamPriceCurrencyUnsupported = "The supplier's display currency cannot be converted. Set this price by hand."
	upstreamPriceUnconvertible       = "This supplier expression cannot be converted to this site's currency. Set this price by hand."
	upstreamPriceKeyGroupUnknown     = "The supplier group of this channel's key is not known yet. Check upstream prices again."
)

// upstreamRatioFields maps supplier per-token ratio fields to local options.
var upstreamRatioFields = map[string]string{
	"model_ratio": "ModelRatio", "completion_ratio": "CompletionRatio",
	"cache_ratio": "CacheRatio", "create_cache_ratio": "CreateCacheRatio",
	"image_ratio": "ImageRatio", "audio_ratio": "AudioRatio",
	"audio_completion_ratio": "AudioCompletionRatio",
}

func readOnboardingOption[T any](key string) T {
	var value T
	common.OptionMapRWMutex.RLock()
	raw := common.OptionMap[key]
	common.OptionMapRWMutex.RUnlock()
	if strings.TrimSpace(raw) != "" {
		_ = common.UnmarshalJsonStr(raw, &value)
	}
	return value
}

func writeOnboardingOption(key string, value any) error {
	encoded, err := common.Marshal(value)
	if err != nil {
		return err
	}
	return model.UpdateOption(key, string(encoded))
}

// diffUpstreamPrices compares two model→fields maps and reports added,
// removed and changed models in name order.
func diffUpstreamPrices(baseline, latest map[string]map[string]any) []upstreamPriceChange {
	names := make([]string, 0, len(baseline)+len(latest))
	for name := range baseline {
		names = append(names, name)
	}
	for name := range latest {
		if _, ok := baseline[name]; !ok {
			names = append(names, name)
		}
	}
	slices.Sort(names)
	changes := make([]upstreamPriceChange, 0)
	for _, name := range names {
		before, hadBefore := baseline[name]
		after, hasAfter := latest[name]
		change := upstreamPriceChange{ModelName: name, Fields: []upstreamPriceField{}}
		switch {
		case !hadBefore:
			change.Kind = "added"
		case !hasAfter:
			change.Kind = "removed"
		default:
			change.Kind = "changed"
		}
		fields := upstreamComparedFields
		if name == onboardingGroupRatioModel {
			fields = sortedKeys(before, after)
		}
		for _, field := range fields {
			if reflect.DeepEqual(before[field], after[field]) {
				continue
			}
			change.Fields = append(change.Fields, upstreamPriceField{Field: field, Previous: before[field], Current: after[field]})
		}
		if change.Kind == "changed" && len(change.Fields) == 0 {
			continue
		}
		changes = append(changes, change)
	}
	return changes
}

func sortedKeys(maps ...map[string]any) []string {
	keys := make([]string, 0)
	for _, values := range maps {
		for key := range values {
			if !slices.Contains(keys, key) {
				keys = append(keys, key)
			}
		}
	}
	slices.Sort(keys)
	return keys
}

// parseUpstreamPricing keeps only the price fields of each row. Values go
// through JSON so stored snapshots and fresh fetches compare equal.
func parseUpstreamPricing(body []byte) (map[string]map[string]any, map[string]any, map[string]string, []string, error) {
	var response struct {
		Success    bool             `json:"success"`
		Message    string           `json:"message"`
		Data       []map[string]any `json:"data"`
		GroupRatio map[string]any   `json:"group_ratio"`
		AutoGroups []string         `json:"auto_groups"`
	}
	if err := common.Unmarshal(body, &response); err != nil {
		return nil, nil, nil, nil, fmt.Errorf("invalid pricing response: %w", err)
	}
	if !response.Success {
		return nil, nil, nil, nil, fmt.Errorf("pricing request failed: %s", response.Message)
	}
	models := make(map[string]map[string]any, len(response.Data))
	descriptions := make(map[string]string)
	for _, row := range response.Data {
		name, _ := row["model_name"].(string)
		if name = strings.TrimSpace(name); name == "" {
			continue
		}
		fields := make(map[string]any)
		for _, field := range upstreamPriceFields {
			value, ok := row[field]
			if !ok || value == nil || value == "" {
				continue
			}
			if field == "billing_plugin_variants" {
				value = pluginVariantPrices(value)
			}
			fields[field] = value
		}
		if own, ok := row[upstreamModelGroupRatioField].(map[string]any); ok && len(own) > 0 {
			fields[upstreamModelGroupRatioField] = own
		}
		models[name] = fields
		if description, _ := row["description"].(string); strings.TrimSpace(description) != "" {
			descriptions[name] = strings.TrimSpace(description)
		}
	}
	if response.GroupRatio == nil {
		response.GroupRatio = map[string]any{}
	}
	return models, response.GroupRatio, descriptions, response.AutoGroups, nil
}

// upstreamModelPricing turns one supplier /api/pricing row into the local
// pricing draft that charges the same: its expression, fixed price or ratios,
// with every money amount multiplied by scale (see priceScale). Completion,
// cache, image and audio ratios are relative to the model ratio and stay.
func upstreamModelPricing(fields map[string]any, scale decimal.Decimal) (model.PricingValues, error) {
	pricing, err := supplierModelPricing(fields)
	if err != nil || scale.Equal(decimal.NewFromInt(1)) {
		return pricing, err
	}
	if expression, ok := pricing["billing_setting.billing_expr"].(string); ok {
		scaled, err := billingexpr.ScalePrices(expression, scale)
		if err != nil {
			return nil, errors.New(upstreamPriceUnconvertible)
		}
		pricing["billing_setting.billing_expr"] = scaled
		return pricing, nil
	}
	for _, option := range []string{"ModelPrice", "ModelRatio"} {
		if value, ok := pricing[option].(float64); ok {
			pricing[option] = decimal.NewFromFloat(value).Mul(scale).InexactFloat64()
		}
	}
	return pricing, nil
}

// supplierModelPricing reads one supplier /api/pricing row as a pricing draft
// in the supplier's own price unit.
func supplierModelPricing(fields map[string]any) (model.PricingValues, error) {
	expression, _ := fields["billing_expr"].(string)
	if fields["billing_mode"] != billing_setting.BillingModeTieredExpr || strings.TrimSpace(expression) == "" {
		expression = ""
		variants, _ := fields["billing_plugin_variants"].(map[string]any)
		for _, value := range variants {
			variant, _ := value.(map[string]any)
			variantExpr, _ := variant["billing_expr"].(string)
			if variant["billing_mode"] != billing_setting.BillingModeTieredExpr || strings.TrimSpace(variantExpr) == "" {
				continue
			}
			if expression != "" && expression != variantExpr {
				return nil, errors.New(upstreamPriceVariantsDiffer)
			}
			expression = variantExpr
		}
	}
	if expression != "" {
		return model.PricingValues{
			"billing_setting.billing_mode": billing_setting.BillingModeTieredExpr,
			"billing_setting.billing_expr": expression,
		}, nil
	}
	quotaType, _ := fields["quota_type"].(float64)
	if quotaType == 1 {
		price, ok := fields["model_price"].(float64)
		if !ok {
			return nil, errors.New(upstreamPriceUnusable)
		}
		return model.PricingValues{"ModelPrice": price}, nil
	}
	if _, ok := fields["model_ratio"].(float64); !ok {
		return nil, errors.New(upstreamPriceUnusable)
	}
	pricing := model.PricingValues{}
	for field, option := range upstreamRatioFields {
		if value, ok := fields[field].(float64); ok {
			pricing[option] = value
		}
	}
	return pricing, nil
}

// chargedModelPricing drops the display-only official price from a stored
// model configuration, leaving what users are charged.
func chargedModelPricing(configured model.PricingValues) model.PricingValues {
	charged := maps.Clone(configured)
	delete(charged, billing_setting.OfficialPriceExprOption)
	return charged
}

// upstreamModelPrices maps each model a watched channel serves or is offered
// to its latest supplier price. A channel serving the model wins over one that
// only has it pending. Among those, the price comes from the supplier the
// model's saved markup was built on, then from one the markup fits, then from
// the lowest-id channel that lists it: a model with a backup supplier is not
// priced from a list its markup was never made for. The channel recorded on
// the markup, the line the price was last applied from, beats all of them.
func upstreamModelPrices(rows []upstreamPriceChannel, snapshots map[string]upstreamPriceSnapshot) map[string]upstreamModelPrice {
	prices := make(map[string]upstreamModelPrice)
	markups := readOnboardingOption[map[string]onboardingMarkup](onboardingMarkupOption)
	fits := make(map[string]int)
	for _, pending := range []bool{false, true} {
		pass := make(map[string]bool)
		for _, row := range rows {
			snapshot := snapshots[strconv.Itoa(row.ID)]
			latest := snapshot.Latest
			names := row.models
			if pending {
				names = row.pendingModels
			}
			for _, name := range names {
				name = strings.TrimSpace(name)
				fields, ok := latest[name]
				_, seen := prices[name]
				if !ok || (seen && !pass[name]) || (seen && fits[name] == markupBasis) {
					continue
				}
				price := upstreamModelPrice{ChannelID: row.ID, ChannelName: row.Name, pending: pending}
				scale, scaleErr := snapshot.supplyScale(fields)
				pricing, err := upstreamModelPricing(fields, scale)
				if scaleErr != nil {
					err = scaleErr
				}
				if err != nil {
					price.Error = err.Error()
				} else {
					if markup, marked := markups[name]; marked {
						if handled, ok := snapshot.Baseline[name]; ok {
							if handledScale, err := snapshot.supplyScale(handled); err == nil {
								handledPricing, _ := upstreamModelPricing(handled, handledScale)
								pricing = supplierPriceOnMarkupTiers(markup, handledPricing, pricing)
							}
						}
					}
					price.Pricing = pricing
					expression, _ := pricing["billing_setting.billing_expr"].(string)
					price.PerVideo = model.ExpressionPerVideo(expression)
				}
				markup, hasMarkup := markups[name]
				fit := 0
				if hasMarkup && price.Pricing != nil {
					fit = markupFit(markup, price.Pricing)
					// The line the admin last applied the price from stays the
					// basis while the markup still fits it.
					if fit > 0 && markup.ChannelID == row.ID {
						fit = markupBasis
					}
				}
				if seen && fit <= fits[name] {
					continue
				}
				prices[name], fits[name], pass[name] = price, fit, true
			}
		}
	}
	return prices
}

// upstreamModelLine is one supplier line of a model: the channel that serves
// it (or only lists it), what the line cost when last handled and what it
// costs now, both as local pricing drafts.
type upstreamModelLine struct {
	ChannelID   int    `json:"channel_id"`
	ChannelName string `json:"channel_name"`
	// Serving is false for a channel that only lists the model upstream.
	Serving bool `json:"serving"`
	// Baseline is the cost last handled; absent before the line was handled.
	Baseline model.PricingValues `json:"baseline,omitempty"`
	// Latest is the cost from the latest check; absent when the supplier's
	// list no longer has the model or its row cannot become a draft.
	Latest model.PricingValues `json:"latest,omitempty"`
	Error  string              `json:"error,omitempty"`
	// Changed reports a latest row that differs from the handled one.
	Changed bool `json:"changed"`
	// Gone reports a model the supplier's latest list dropped.
	Gone bool `json:"gone,omitempty"`
	// PriceRatio is set for a model priced by hand as multiples of this
	// line's one base price: how far the base moved since it was handled,
	// which applying the supplier price moves every charged tier by.
	PriceRatio float64 `json:"price_ratio,omitempty"`
	// State is the supplier's own word for a listed model it cannot serve
	// now, such as "unavailable"; empty while it serves it or says nothing.
	State string `json:"state,omitempty"`
}

// upstreamModelLines lists, per model, every watched channel that serves or
// lists it, serving channels first, each in channel order.
func upstreamModelLines(rows []upstreamPriceChannel, snapshots map[string]upstreamPriceSnapshot, changes []upstreamPriceChange) map[string][]upstreamModelLine {
	changed := make(map[string]bool)
	for _, change := range changes {
		if change.Kind != "group_ratio" {
			changed[strconv.Itoa(change.ChannelID)+"\x00"+change.ModelName] = true
		}
	}
	lines := make(map[string][]upstreamModelLine)
	markups := readOnboardingOption[map[string]onboardingMarkup](onboardingMarkupOption)
	for _, serving := range []bool{true, false} {
		for _, row := range rows {
			snapshot := snapshots[strconv.Itoa(row.ID)]
			if snapshot.LatestTime == 0 {
				continue
			}
			names := row.models
			if !serving {
				names = row.pendingModels
			}
			for _, name := range names {
				name = strings.TrimSpace(name)
				latest, listed := snapshot.Latest[name]
				baseline, handled := snapshot.Baseline[name]
				if !listed && !handled {
					continue
				}
				line := upstreamModelLine{
					ChannelID: row.ID, ChannelName: row.Name, Serving: serving,
					Changed: changed[strconv.Itoa(row.ID)+"\x00"+name], Gone: !listed,
				}
				if baseScale, err := snapshot.supplyScale(baseline); handled && err == nil {
					line.Baseline, _ = upstreamModelPricing(baseline, baseScale)
				}
				if listed {
					line.State, _ = latest[upstreamStateField].(string)
					scale, scaleErr := snapshot.supplyScale(latest)
					pricing, err := upstreamModelPricing(latest, scale)
					if scaleErr != nil {
						err = scaleErr
					}
					if err != nil {
						line.Error = err.Error()
					} else {
						line.Latest = pricing
					}
				}
				// A flat price the model names by other tiers reads on those
				// tiers, so a price move is told from a change of tiers.
				if markup, marked := markups[name]; marked && line.Baseline != nil {
					handledPricing := line.Baseline
					line.Baseline = supplierPriceOnMarkupTiers(markup, handledPricing, handledPricing)
					if line.Latest != nil {
						line.Latest = supplierPriceOnMarkupTiers(markup, handledPricing, line.Latest)
					}
				}
				lines[name] = append(lines[name], line)
			}
		}
	}
	return lines
}

// applyUpstreamModelPrice replaces a model's charged price with the supplier
// draft. The official price stays.
func applyUpstreamModelPrice(name string, entry model.ModelPricingEntry, pricing model.PricingValues) error {
	return model.UpdateModelPricing([]model.ModelPricingChange{{ModelName: name, ExpectedVersion: entry.Version, Pricing: pricing}})
}

// acceptUpstreamBaseline marks the latest supplier rows of the given models as
// handled on every channel, so applied prices stop showing as changes. A model
// the supplier's list dropped leaves the baseline too.
func acceptUpstreamBaseline(snapshots map[string]upstreamPriceSnapshot, names []string) {
	for key, snapshot := range snapshots {
		if snapshot.LatestTime == 0 {
			continue
		}
		if snapshot.Baseline == nil {
			snapshot.Baseline = map[string]map[string]any{}
		}
		for _, name := range names {
			if latest, ok := snapshot.Latest[name]; ok {
				snapshot.Baseline[name] = latest
			} else {
				delete(snapshot.Baseline, name)
			}
		}
		snapshots[key] = snapshot
	}
}

// pluginVariantPrices reduces plugin variants to plugin key → expression, so
// schema or example edits upstream do not read as price changes.
func pluginVariantPrices(value any) any {
	variants, ok := value.([]any)
	if !ok {
		return value
	}
	prices := make(map[string]any, len(variants))
	for _, variant := range variants {
		entry, ok := variant.(map[string]any)
		if !ok {
			continue
		}
		key, _ := entry["plugin_key"].(string)
		prices[key] = map[string]any{"billing_mode": entry["billing_mode"], "billing_expr": entry["billing_expr"]}
	}
	return prices
}

func fetchUpstreamPricing(ctx context.Context, baseURL, token string) (map[string]map[string]any, map[string]any, map[string]string, []string, error) {
	ctx, cancel := context.WithTimeout(ctx, onboardingPriceFetchTimeout)
	defer cancel()
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, strings.TrimRight(baseURL, "/")+"/api/pricing", nil)
	if err != nil {
		return nil, nil, nil, nil, err
	}
	request.Header.Set("Authorization", "Bearer "+token)
	response, err := service.GetHttpClient().Do(request)
	if err != nil {
		return nil, nil, nil, nil, err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return nil, nil, nil, nil, fmt.Errorf("pricing request returned HTTP %d", response.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(response.Body, onboardingPriceMaxResponseBytes))
	if err != nil {
		return nil, nil, nil, nil, err
	}
	return parseUpstreamPricing(body)
}

// fetchUpstreamCurrency reads the supplier's public /api/status. A status
// without quota_display_type comes from a new-api that only displays dollars.
func fetchUpstreamCurrency(ctx context.Context, baseURL string) (*upstreamCurrency, error) {
	ctx, cancel := context.WithTimeout(ctx, onboardingPriceFetchTimeout)
	defer cancel()
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, strings.TrimRight(baseURL, "/")+"/api/status", nil)
	if err != nil {
		return nil, err
	}
	response, err := service.GetHttpClient().Do(request)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("status request returned HTTP %d", response.StatusCode)
	}
	var status struct {
		Data struct {
			QuotaDisplayType string  `json:"quota_display_type"`
			USDExchangeRate  float64 `json:"usd_exchange_rate"`
			QuotaPerUnit     float64 `json:"quota_per_unit"`
		} `json:"data"`
	}
	if err := common.DecodeJson(io.LimitReader(response.Body, onboardingPriceMaxResponseBytes), &status); err != nil {
		return nil, fmt.Errorf("invalid status response: %w", err)
	}
	return &upstreamCurrency{
		DisplayType:  status.Data.QuotaDisplayType,
		Rate:         status.Data.USDExchangeRate,
		QuotaPerUnit: status.Data.QuotaPerUnit,
	}, nil
}

// getSupplierDashboard reads one supplier dashboard route with the stored
// supplier token and decodes its `data`.
func getSupplierDashboard(ctx context.Context, baseURL, path, token string, data any) error {
	ctx, cancel := context.WithTimeout(ctx, onboardingPriceFetchTimeout)
	defer cancel()
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, strings.TrimRight(baseURL, "/")+path, nil)
	if err != nil {
		return err
	}
	request.Header.Set("Authorization", "Bearer "+token)
	response, err := service.GetHttpClient().Do(request)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	// Errors name the route without its query, which can carry the channel key.
	route, _, _ := strings.Cut(path, "?")
	if response.StatusCode != http.StatusOK {
		return fmt.Errorf("supplier %s returned HTTP %d", route, response.StatusCode)
	}
	var body struct {
		Success bool            `json:"success"`
		Message string          `json:"message"`
		Data    json.RawMessage `json:"data"`
	}
	if err := common.DecodeJson(io.LimitReader(response.Body, onboardingPriceMaxResponseBytes), &body); err != nil {
		return fmt.Errorf("invalid supplier %s response: %w", route, err)
	}
	if !body.Success {
		return fmt.Errorf("supplier %s failed: %s", route, body.Message)
	}
	return common.Unmarshal(body.Data, data)
}

// fetchUpstreamKeyGroup finds the supplier group the channel key bills in:
// the key's own group, or its owner's group when the key has none, with the
// ratio the supplier lists for it. A key in the auto group bills in the
// supplier's one auto group; with several, the group changes per request and no
// single cost is right.
func fetchUpstreamKeyGroup(ctx context.Context, baseURL, token, channelKey string, groupRatio map[string]any, autoGroups []string) (*upstreamKeyGroup, error) {
	key := strings.TrimPrefix(strings.TrimSpace(channelKey), "sk-")
	if key == "" {
		return nil, errors.New("the channel has no key to look up on the supplier")
	}
	type supplierToken struct {
		Group string `json:"group"`
	}
	var page struct {
		Items []supplierToken `json:"items"`
	}
	if err := getSupplierDashboard(ctx, baseURL, "/api/token/search?p=1&page_size=10&token="+url.QueryEscape(key), token, &page); err != nil {
		return nil, err
	}
	if len(page.Items) != 1 {
		return nil, fmt.Errorf("the channel key matches %d supplier tokens", len(page.Items))
	}
	group := page.Items[0].Group
	if group == "" {
		var user struct {
			Group string `json:"group"`
		}
		if err := getSupplierDashboard(ctx, baseURL, "/api/user/self", token, &user); err != nil {
			return nil, err
		}
		group = user.Group
	}
	if group == upstreamAutoKeyGroup {
		if len(autoGroups) != 1 {
			return nil, fmt.Errorf("the channel key picks its group automatically among %d supplier groups", len(autoGroups))
		}
		group = autoGroups[0]
	}
	ratio, _ := groupRatio[group].(float64)
	if ratio <= 0 {
		return nil, fmt.Errorf("the supplier lists no ratio for the channel key's group %q", group)
	}
	return &upstreamKeyGroup{Name: group, Ratio: ratio}, nil
}

func upstreamPriceChannels() ([]*model.Channel, error) {
	var channels []*model.Channel
	err := model.DB.Select("id", "name", "type", "base_url", "status", "models", "model_mapping", "setting", "settings").
		Where("status = ?", common.ChannelStatusEnabled).
		Order("id").
		Find(&channels).Error
	if err != nil {
		return nil, err
	}
	return slices.DeleteFunc(channels, func(channel *model.Channel) bool {
		return !strings.HasPrefix(channel.GetBaseURL(), "http")
	}), nil
}

func upstreamPriceChannelRows(channels []*model.Channel) []upstreamPriceChannel {
	tokens := readOnboardingOption[map[string]string](onboardingPricingTokenOption)
	snapshots := readOnboardingOption[map[string]upstreamPriceSnapshot](onboardingPriceSnapshotOption)
	rows := make([]upstreamPriceChannel, 0, len(channels))
	for _, channel := range channels {
		key := strconv.Itoa(channel.Id)
		snapshot := snapshots[key]
		// Parsed here instead of GetOtherSettings, which rewrites malformed
		// settings with Save and would clobber the unselected columns.
		var settings dto.ChannelOtherSettings
		if channel.OtherSettings != "" {
			_ = common.UnmarshalJsonStr(channel.OtherSettings, &settings)
		}
		var binding dto.ChannelSettings
		if channel.Setting != nil && *channel.Setting != "" {
			_ = common.UnmarshalJsonStr(*channel.Setting, &binding)
		}
		fenglang := binding.TaskPluginKey == fenglangPluginKey
		shishikeji := binding.TaskPluginKey == shishikejiPluginKey
		maxforai := binding.TaskPluginKey == maxforaiPluginKey
		aimasker := binding.TaskPluginKey == aimaskerPluginKey
		youzan := binding.TaskPluginKey == youzanPluginKey
		rows = append(rows, upstreamPriceChannel{
			ID:            channel.Id,
			Name:          channel.Name,
			BaseURL:       channel.GetBaseURL(),
			HasToken:      strings.TrimSpace(tokens[key]) != "" || fenglang || shishikeji || maxforai || aimasker || youzan,
			fenglang:      fenglang,
			shishikeji:    shishikeji,
			maxforai:      maxforai,
			aimasker:      aimasker,
			youzan:        youzan,
			BaselineTime:  snapshot.BaselineTime,
			LatestTime:    snapshot.LatestTime,
			models:        channel.GetModels(),
			modelMapping:  normalizeChannelModelMapping(channel),
			pendingModels: settings.UpstreamModelUpdateLastDetectedModels,
		})
	}
	return rows
}

func snapshotChanges(channel upstreamPriceChannel, snapshot upstreamPriceSnapshot) []upstreamPriceChange {
	if snapshot.LatestTime == 0 {
		return nil
	}
	// A model the channel neither serves nor is offered, such as one moved to
	// another supplier, is not this channel's concern: only its new listings
	// are reported.
	offered := make(map[string]bool)
	for _, name := range slices.Concat(channel.models, channel.pendingModels) {
		offered[strings.TrimSpace(name)] = true
	}
	changes := slices.DeleteFunc(diffUpstreamPrices(snapshot.Baseline, snapshot.Latest), func(change upstreamPriceChange) bool {
		return change.Kind != "added" && !offered[change.ModelName]
	})
	group := diffUpstreamPrices(
		map[string]map[string]any{onboardingGroupRatioModel: snapshot.BaselineGroup},
		map[string]map[string]any{onboardingGroupRatioModel: snapshot.LatestGroup},
	)
	for _, change := range group {
		change.Kind = "group_ratio"
		changes = append(changes, change)
	}
	for i := range changes {
		changes[i].ChannelID = channel.ID
		changes[i].ChannelName = channel.Name
	}
	return changes
}

func upstreamPriceReport(rows []upstreamPriceChannel) (gin.H, error) {
	snapshots := readOnboardingOption[map[string]upstreamPriceSnapshot](onboardingPriceSnapshotOption)
	changes := make([]upstreamPriceChange, 0)
	for _, row := range rows {
		// Lines set up since the last check read as they will after the next
		// one; the report itself saves nothing.
		key := strconv.Itoa(row.ID)
		snapshot := snapshots[key]
		if snapshot.LatestTime != 0 {
			snapshot.adoptServedLines(row.models)
			snapshots[key] = snapshot
		}
		changes = append(changes, snapshotChanges(row, snapshot)...)
	}
	// A local price is often a rewritten form of the supplier's expression, so
	// it is never compared with the supplier's text. A priced model is in sync
	// while the supplier's price is still the one last handled.
	changed := make(map[string]bool)
	for _, change := range changes {
		if change.Kind != "group_ratio" {
			changed[change.ModelName] = true
		}
	}
	prices := upstreamModelPrices(rows, snapshots)
	if len(prices) > 0 {
		local, err := model.GetModelPricingSnapshot(slices.Collect(maps.Keys(prices)))
		if err != nil {
			return nil, err
		}
		for _, entry := range local.Entries {
			price := prices[entry.ModelName]
			price.InSync = len(chargedModelPricing(entry.Configured)) > 0 && !changed[entry.ModelName]
			prices[entry.ModelName] = price
		}
	}
	lines := upstreamModelLines(rows, snapshots, changes)
	if len(lines) > 0 {
		local, err := model.GetModelPricingSnapshot(slices.Collect(maps.Keys(lines)))
		if err != nil {
			return nil, err
		}
		markups := readOnboardingOption[map[string]onboardingMarkup](onboardingMarkupOption)
		for _, entry := range local.Entries {
			if _, marked := markups[entry.ModelName]; marked {
				continue
			}
			charged := chargedModelPricing(entry.Configured)
			for i, line := range lines[entry.ModelName] {
				if ratio, ok := supplierBaseRatio(charged, line.Baseline, line.Latest); ok && line.Serving {
					lines[entry.ModelName][i].PriceRatio = ratio.InexactFloat64()
				}
			}
		}
	}
	unavailable, err := upstreamUnavailableLines(lines)
	if err != nil {
		return nil, err
	}
	cards := operation_setting.GetVideoCardSetting()
	cardModels := make([]string, 0)
	for _, item := range model.GetPricing() {
		if cards.SoldForCardsAlone(item.ModelName) {
			cardModels = append(cardModels, item.ModelName)
		}
	}
	for name := range cards.Pool {
		if cards.SoldForCardsAlone(name) && !slices.Contains(cardModels, name) {
			cardModels = append(cardModels, name)
		}
	}
	slices.Sort(cardModels)
	return gin.H{
		"channels": rows, "changes": changes, "models": prices,
		"lines": lines,
		// Serving lines whose cost rose and wait for review.
		"cost_rises": upstreamCostRises(lines),
		// Serving lines the supplier's list dropped, waiting for review.
		"gone_lines": upstreamGoneLines(lines, snapshots),
		// Serving lines the supplier lists but cannot serve now.
		"unavailable_lines": unavailable,
		"markups":           readOnboardingOption[map[string]onboardingMarkup](onboardingMarkupOption),
		// Models sold for video cards alone: their price is kept by the
		// price check and is no one's to set.
		"card_models":  cardModels,
		"price_factor": ratio_setting.PublicPriceFactor(),
		// Option values no longer sold, per model: usage field → values.
		"withdrawn_options": model.GetModelWithdrawnOptions(),
	}, nil
}

func respondUpstreamPriceReport(c *gin.Context, rows []upstreamPriceChannel) {
	report, err := upstreamPriceReport(rows)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, report)
}

// GetOnboardingUpstreamPrices returns the last check's changes without fetching.
func GetOnboardingUpstreamPrices(c *gin.Context) {
	channels, err := upstreamPriceChannels()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	respondUpstreamPriceReport(c, upstreamPriceChannelRows(channels))
}

// SetOnboardingUpstreamPricingToken stores or clears the supplier dashboard
// token used to read one channel's upstream /api/pricing. It is never returned.
func SetOnboardingUpstreamPricingToken(c *gin.Context) {
	var request struct {
		ChannelID int    `json:"channel_id"`
		Token     string `json:"token"`
	}
	if err := common.DecodeJson(c.Request.Body, &request); err != nil || request.ChannelID <= 0 {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid request parameter format"))
		return
	}
	tokens := readOnboardingOption[map[string]string](onboardingPricingTokenOption)
	if tokens == nil {
		tokens = map[string]string{}
	}
	key := strconv.Itoa(request.ChannelID)
	if token := strings.TrimSpace(request.Token); token != "" {
		tokens[key] = token
	} else {
		delete(tokens, key)
	}
	if err := writeOnboardingOption(onboardingPricingTokenOption, tokens); err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "model.onboarding.pricing_token", map[string]any{"channel_id": request.ChannelID, "set": strings.TrimSpace(request.Token) != ""})
	common.ApiSuccess(c, nil)
}

// CheckOnboardingUpstreamPrices runs one upstream price check and reports
// what differs from the acknowledged baseline.
func CheckOnboardingUpstreamPrices(c *gin.Context) {
	// An optional body limits the check to the channels of some models.
	var request struct {
		ModelNames []string `json:"model_names"`
	}
	if c.Request.ContentLength > 0 {
		if err := common.DecodeJson(c.Request.Body, &request); err != nil {
			common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid request parameter format"))
			return
		}
	}
	only := make([]string, 0, len(request.ModelNames))
	for _, name := range request.ModelNames {
		if name = strings.TrimSpace(name); name != "" {
			only = append(only, name)
		}
	}
	result, err := checkUpstreamPricesOf(c.Request.Context(), only)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	respondUpstreamPriceReport(c, result.Rows)
}

// StartOnboardingUpstreamSync queues one run that detects every channel's
// new and delisted models, checks supplier prices and adapts task plugins.
// An active run is returned instead of queueing a second one; the caller
// follows either through the system task API.
func StartOnboardingUpstreamSync(c *gin.Context) {
	task, created, err := service.EnqueueSystemTask(model.SystemTaskTypeUpstreamPrice, upstreamPriceCheckPayload{Detect: true})
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if created {
		recordManageAudit(c, "model.onboarding.upstream_sync", map[string]any{"task_id": task.TaskID})
	}
	common.ApiSuccess(c, gin.H{"task_id": task.TaskID, "status": task.Status, "created": created})
}

// upstreamPriceCheckResult is one supplier price check: the channel rows,
// the served models it priced and the pending models it adapted plugins to.
type upstreamPriceCheckResult struct {
	Rows    []upstreamPriceChannel
	Applied []string
	Adapted []string
	// Waiting counts pending models whose plugin could not be adapted yet.
	Waiting int
	// Lowered lists the lines whose cost fell and were handled keeping the
	// sale price, as "model (channel)".
	Lowered []string
	// Rises counts the lines whose cost rose and wait for review.
	Rises int
	// Gone counts the serving lines the supplier's list dropped.
	Gone int
}

// checkUpstreamPrices fetches every tokened channel's upstream pricing and
// keeps it as the latest snapshot. A channel's first fetch becomes its
// baseline. Served models without a charged price get the supplier's price;
// their names are returned.
func checkUpstreamPrices(ctx context.Context) (upstreamPriceCheckResult, error) {
	return checkUpstreamPricesOf(ctx, nil)
}

// checkUpstreamPricesOf is checkUpstreamPrices limited to the channels that
// serve or list one of the given models; none given checks every channel.
// The other channels keep their last snapshot.
func checkUpstreamPricesOf(ctx context.Context, only []string) (upstreamPriceCheckResult, error) {
	channels, err := upstreamPriceChannels()
	if err != nil {
		return upstreamPriceCheckResult{}, err
	}
	rows := upstreamPriceChannelRows(channels)
	skipped := make([]bool, len(rows))
	if len(only) > 0 {
		for i, row := range rows {
			skipped[i] = !slices.ContainsFunc(slices.Concat(row.models, row.pendingModels), func(name string) bool {
				return slices.Contains(only, strings.TrimSpace(name))
			})
		}
	}
	tokens := readOnboardingOption[map[string]string](onboardingPricingTokenOption)
	type fetched struct {
		models       map[string]map[string]any
		group        map[string]any
		descriptions map[string]string
		currency     *upstreamCurrency
		keyGroup     *upstreamKeyGroup
		err          error
	}
	results := make([]fetched, len(rows))
	previous := readOnboardingOption[map[string]upstreamPriceSnapshot](onboardingPriceSnapshotOption)
	var wg sync.WaitGroup
	for i, row := range rows {
		token := strings.TrimSpace(tokens[strconv.Itoa(row.ID)])
		if !row.HasToken || skipped[i] {
			continue
		}
		if row.shishikeji {
			wg.Go(func() {
				models, group, currency, keyGroup, err := fetchShishikejiPricing(ctx, row.BaseURL, slices.Concat(row.models, row.pendingModels))
				results[i] = fetched{models: models, group: group, currency: currency, keyGroup: keyGroup, err: err}
			})
			continue
		}
		if row.youzan {
			wg.Go(func() {
				models, group, currency, keyGroup, err := fetchYouzanPricing(ctx, row.BaseURL, slices.Concat(row.models, row.pendingModels), row.modelMapping)
				results[i] = fetched{models: models, group: group, currency: currency, keyGroup: keyGroup, err: err}
			})
			continue
		}
		if row.maxforai || row.aimasker {
			wg.Go(func() {
				key, err := upstreamPriceChannelKey(row.ID)
				if err != nil {
					results[i] = fetched{err: err}
					return
				}
				fetch := fetchMaxforaiPricing
				if row.aimasker {
					fetch = fetchAimaskerPricing
				}
				models, group, currency, keyGroup, err := fetch(ctx, row.BaseURL, key, slices.Concat(row.models, row.pendingModels), row.modelMapping)
				results[i] = fetched{models: models, group: group, currency: currency, keyGroup: keyGroup, err: err}
			})
			continue
		}
		if row.fenglang {
			wg.Go(func() {
				key := token
				if key == "" {
					var err error
					if key, err = upstreamPriceChannelKey(row.ID); err != nil {
						results[i] = fetched{err: err}
						return
					}
				}
				models, group, currency, keyGroup, err := fetchFenglangPricing(ctx, row.BaseURL, key, slices.Concat(row.models, row.pendingModels))
				results[i] = fetched{models: models, group: group, currency: currency, keyGroup: keyGroup, err: err}
			})
			continue
		}
		wg.Go(func() {
			models, group, descriptions, autoGroups, err := fetchUpstreamPricing(ctx, row.BaseURL, token)
			var currency *upstreamCurrency
			if err == nil {
				currency, err = fetchUpstreamCurrency(ctx, row.BaseURL)
			}
			var keyGroup *upstreamKeyGroup
			if err == nil {
				var channel *model.Channel
				channel, err = model.GetChannelById(row.ID, true)
				if err == nil {
					keys := channel.GetKeys()
					channelKey := ""
					if len(keys) > 0 {
						channelKey = keys[0]
					}
					keyGroup, err = fetchUpstreamKeyGroup(ctx, row.BaseURL, token, channelKey, group, autoGroups)
					// The supplier rate-limits token search, and channels on one
					// supplier account share that limit. A key keeps its group,
					// so a failed lookup reuses the last known group at the
					// ratio just fetched.
					if known := previous[strconv.Itoa(row.ID)].LatestKeyGroup; err != nil && known != nil {
						if ratio, ok := group[known.Name].(float64); ok && ratio > 0 {
							common.SysLog(common.LogText("channel %d supplier key group lookup failed, reusing group %s: %s", row.ID, known.Name, err.Error()))
							keyGroup, err = &upstreamKeyGroup{Name: known.Name, Ratio: ratio}, nil
						}
					}
				}
			}
			results[i] = fetched{models: models, group: group, descriptions: descriptions, currency: currency, keyGroup: keyGroup, err: err}
		})
	}
	wg.Wait()

	snapshots := readOnboardingOption[map[string]upstreamPriceSnapshot](onboardingPriceSnapshotOption)
	if snapshots == nil {
		snapshots = map[string]upstreamPriceSnapshot{}
	}
	now := common.GetTimestamp()
	for i := range rows {
		if !rows[i].HasToken || skipped[i] {
			continue
		}
		if results[i].err != nil {
			rows[i].Status = "error"
			rows[i].Error = results[i].err.Error()
			continue
		}
		key := strconv.Itoa(rows[i].ID)
		snapshot := snapshots[key]
		snapshot.Latest, snapshot.LatestGroup, snapshot.LatestTime = results[i].models, results[i].group, now
		snapshot.LatestDescriptions = results[i].descriptions
		snapshot.LatestCurrency = results[i].currency
		snapshot.LatestKeyGroup = results[i].keyGroup
		snapshot.stampKeyGroupRatio(append(slices.Clone(rows[i].models), rows[i].pendingModels...))
		if snapshot.BaselineTime == 0 {
			snapshot.Baseline, snapshot.BaselineGroup, snapshot.BaselineTime = results[i].models, results[i].group, now
			rows[i].Status = "baseline"
		} else {
			snapshot.adoptServedLines(rows[i].models)
			rows[i].Status = "ok"
		}
		rows[i].BaselineTime, rows[i].LatestTime = snapshot.BaselineTime, snapshot.LatestTime
		snapshots[key] = snapshot
	}
	// Adapted first, so a model the plugin now declares is priced by this check.
	adapted, waiting := adaptPluginsToSupplierModels(ctx, snapshots)
	applied := make([]string, 0)
	prices := upstreamModelPrices(rows, snapshots)
	if len(prices) > 0 {
		local, err := model.GetModelPricingSnapshot(slices.Collect(maps.Keys(prices)))
		if err != nil {
			return upstreamPriceCheckResult{}, err
		}
		for _, entry := range local.Entries {
			price := prices[entry.ModelName]
			pricing := price.Pricing
			if pricing == nil || price.pending || len(chargedModelPricing(entry.Configured)) > 0 {
				continue
			}
			pricing, markup, err := markedUpPricing(entry.ModelName, pricing, nil)
			if err == nil {
				err = applyUpstreamModelPrice(entry.ModelName, entry, pricing)
			}
			if err == nil && markup != nil {
				err = saveOnboardingMarkup(entry.ModelName, markup)
			}
			if err != nil {
				common.SysError(common.LogText("failed to apply upstream price to model %s: %s", entry.ModelName, err.Error()))
				continue
			}
			applied = append(applied, entry.ModelName)
		}
		acceptUpstreamBaseline(snapshots, applied)
	}
	lowered := lowerUpstreamCosts(rows, snapshots, applied)
	followed := followCardModelCosts(rows, snapshots, applied)
	if err := writeOnboardingOption(onboardingPriceSnapshotOption, snapshots); err != nil {
		return upstreamPriceCheckResult{}, err
	}
	refreshModelRouteCosts(rows, snapshots)
	serving, err := routeChannels()
	if err == nil {
		err = dropSingleLineRoutes(serving)
	}
	if err != nil {
		common.SysError(common.LogText("failed to drop the routes of single-line models: %s", err.Error()))
	}
	lines := upstreamModelLines(rows, snapshots, nil)
	rises := upstreamCostRises(lines)
	// The rises of card models are handled already; the notice still tells
	// once what their cards keep at the new cost.
	notifyUpstreamCostRises(slices.Concat(rises, followed), snapshots)
	gone := handleGoneCardLines(upstreamGoneLines(lines, snapshots), lines)
	notifyUpstreamGoneLines(gone)
	syncUpstreamPromptLimits(rows, snapshots)
	restoreUpstreamUnavailableModels(lines)
	return upstreamPriceCheckResult{Rows: rows, Applied: applied, Adapted: adapted, Waiting: waiting, Lowered: lowered, Rises: len(rises), Gone: len(gone)}, nil
}

// upstreamPriceChannelKey is the first API key of a channel, which suppliers
// that are not new-api accept for reading their own price lists.
func upstreamPriceChannelKey(channelID int) (string, error) {
	channel, err := model.GetChannelById(channelID, true)
	if err != nil {
		return "", err
	}
	if keys := channel.GetKeys(); len(keys) > 0 {
		return strings.TrimSpace(keys[0]), nil
	}
	return "", nil
}

// hasUpstreamPricingToken reports whether any channel has a supplier token,
// or is a fenglang, shishikeji, maxforai, aimasker or youzan channel that
// reads prices without one, which is what the scheduled price check needs to do anything.
func hasUpstreamPricingToken() bool {
	for _, token := range readOnboardingOption[map[string]string](onboardingPricingTokenOption) {
		if strings.TrimSpace(token) != "" {
			return true
		}
	}
	channels, err := upstreamPriceChannels()
	if err != nil {
		return false
	}
	return slices.ContainsFunc(upstreamPriceChannelRows(channels), func(row upstreamPriceChannel) bool {
		return row.fenglang || row.shishikeji || row.maxforai || row.aimasker || row.youzan
	})
}

// ApplyOnboardingUpstreamPrice sets one model's charged price to its latest
// supplier price and accepts that supplier row as handled. The saved markup
// stays unless the request gives new amounts, which the admin works out to
// keep the price customers pay while the supply price changes.
func ApplyOnboardingUpstreamPrice(c *gin.Context) {
	var request struct {
		ModelName string            `json:"model_name"`
		Markup    *onboardingMarkup `json:"markup"`
		// ChannelID picks the supplier line to price from; 0 takes the line
		// the model is compared with.
		ChannelID int `json:"channel_id"`
	}
	if err := common.DecodeJson(c.Request.Body, &request); err != nil || strings.TrimSpace(request.ModelName) == "" {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid request parameter format"))
		return
	}
	name := strings.TrimSpace(request.ModelName)
	channels, err := upstreamPriceChannels()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	rows := upstreamPriceChannelRows(channels)
	snapshots := readOnboardingOption[map[string]upstreamPriceSnapshot](onboardingPriceSnapshotOption)
	price, ok := upstreamModelPrices(rows, snapshots)[name]
	lines := upstreamModelLines(rows, snapshots, nil)[name]
	if request.ChannelID > 0 {
		price, ok = upstreamModelPrice{}, false
		for _, line := range lines {
			if line.ChannelID == request.ChannelID && line.Serving {
				price, ok = upstreamModelPrice{ChannelID: line.ChannelID, ChannelName: line.ChannelName, Pricing: line.Latest}, true
			}
		}
	}
	if !ok || price.Pricing == nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("No usable upstream price for this model. Check upstream prices first."))
		return
	}
	local, err := model.GetModelPricingSnapshot([]string{name})
	if err != nil {
		common.ApiError(c, err)
		return
	}
	// The price the supplier charged before this one: what the markup was
	// built on, or the configured price of a model without a markup.
	previousExpr := readOnboardingOption[map[string]onboardingMarkup](onboardingMarkupOption)[name].BaseExpr
	if previousExpr == "" {
		previousExpr, _ = local.Entries[0].Configured["billing_setting.billing_expr"].(string)
		// A price set by hand as multiples of the supplier's one base price
		// follows the base: every charged tier moves by what the base moved,
		// rather than the base replacing them all.
		charged := chargedModelPricing(local.Entries[0].Configured)
		at := slices.IndexFunc(lines, func(line upstreamModelLine) bool { return line.ChannelID == price.ChannelID && line.Serving })
		if at >= 0 && request.Markup == nil {
			if ratio, byRatio := supplierBaseRatio(charged, lines[at].Baseline, price.Pricing); byRatio {
				scaled, err := billingexpr.ScalePrices(previousExpr, ratio)
				if err != nil {
					common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage(err.Error()))
					return
				}
				charged["billing_setting.billing_expr"] = scaled
				price.Pricing = charged
			}
		}
	}
	pricing, markup, err := markedUpPricing(name, price.Pricing, request.Markup)
	if err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage(err.Error()))
		return
	}
	if err := applyUpstreamModelPrice(name, local.Entries[0], pricing); err != nil {
		common.ApiError(c, err)
		return
	}
	// Options the supplier stopped pricing stop being sold with the price.
	latestExpr, _ := price.Pricing["billing_setting.billing_expr"].(string)
	withdrawn := maps.Clone(model.GetModelWithdrawnOptions())
	if withdrawn == nil {
		withdrawn = map[string]map[string][]string{}
	}
	left := withdrawnOptionsAfter(local.Entries[0].UsageSchema, withdrawn[name], previousExpr, latestExpr)
	if !maps.EqualFunc(left, withdrawn[name], slices.Equal[[]string]) {
		if len(left) == 0 {
			delete(withdrawn, name)
		} else {
			withdrawn[name] = left
		}
		if err := writeOnboardingOption(model.ModelWithdrawnOptionsOption, withdrawn); err != nil {
			common.ApiError(c, err)
			return
		}
	}
	if markup != nil {
		markup.ChannelID = price.ChannelID
		if err := saveOnboardingMarkup(name, markup); err != nil {
			common.ApiError(c, err)
			return
		}
	}
	// A chosen line is handled on its own: the other lines' changes still
	// move their costs and wait for review.
	if request.ChannelID > 0 {
		snapshot := snapshots[strconv.Itoa(request.ChannelID)]
		if snapshot.Baseline == nil {
			snapshot.Baseline = map[string]map[string]any{}
		}
		snapshot.Baseline[name] = snapshot.Latest[name]
		snapshots[strconv.Itoa(request.ChannelID)] = snapshot
	} else {
		acceptUpstreamBaseline(snapshots, []string{name})
	}
	if err := writeOnboardingOption(onboardingPriceSnapshotOption, snapshots); err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "model.pricing.update", map[string]any{"models": []string{name}, "source": "upstream", "channel_id": price.ChannelID, "keep_final": request.Markup != nil, "withdrawn_options": left})
	respondUpstreamPriceReport(c, rows)
}

// TakeDownOnboardingUpstreamModel stops selling a model through the given
// supplier lines, for a model their supplier no longer offers. While another
// enabled channel still serves the model it only leaves those channels.
// Otherwise the model is taken down whole: it leaves every channel, is
// hidden from the catalog and loses its charged price and markup, so nothing
// of it is left on sale.
func TakeDownOnboardingUpstreamModel(c *gin.Context) {
	var request struct {
		ModelName  string `json:"model_name"`
		ChannelID  int    `json:"channel_id"`
		ChannelIDs []int  `json:"channel_ids"`
	}
	if err := common.DecodeJson(c.Request.Body, &request); err != nil || strings.TrimSpace(request.ModelName) == "" {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid request parameter format"))
		return
	}
	name := strings.TrimSpace(request.ModelName)
	lineIDs := request.ChannelIDs
	if request.ChannelID > 0 {
		lineIDs = append(lineIDs, request.ChannelID)
	}
	var channels []*model.Channel
	if err := model.DB.Order("id").Find(&channels).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	var leaving, staying []*model.Channel
	otherLines := false
	for _, channel := range channels {
		if !slices.Contains(servedModels(channel), name) {
			continue
		}
		if slices.Contains(lineIDs, channel.Id) {
			leaving = append(leaving, channel)
			continue
		}
		staying = append(staying, channel)
		otherLines = otherLines || channel.Status == common.ChannelStatusEnabled
	}
	if len(leaving) == 0 {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("This channel does not serve the model"))
		return
	}
	// Without an enabled line left, disabled channels drop the model too:
	// enabling one must not put a model without a price back on sale.
	if !otherLines {
		leaving = append(leaving, staying...)
	}
	left := make([]int, 0, len(leaving))
	for _, channel := range leaving {
		channel.Models = strings.Join(slices.DeleteFunc(servedModels(channel), func(served string) bool { return served == name }), ",")
		if err := model.DB.Model(channel).Update("models", channel.Models).Error; err != nil {
			common.ApiError(c, err)
			return
		}
		if err := channel.UpdateAbilities(nil); err != nil {
			common.ApiError(c, err)
			return
		}
		left = append(left, channel.Id)
	}
	model.InitChannelCache()
	if route, routed := model.GetModelRoutes()[name]; routed {
		if otherLines {
			route.Lines = slices.DeleteFunc(slices.Clone(route.Lines), func(line model.ModelRouteLine) bool { return slices.Contains(left, line.ChannelID) })
		} else {
			route = model.ModelRoute{}
		}
		if err := saveModelRoute(name, route); err != nil {
			common.ApiError(c, err)
			return
		}
	}
	if !otherLines {
		var meta model.Model
		err := model.DB.Where("model_name = ?", name).First(&meta).Error
		if errors.Is(err, gorm.ErrRecordNotFound) {
			meta = model.Model{ModelName: name, Status: model.ModelStatusDisabled}
			err = meta.Insert()
		} else if err == nil {
			err = model.DB.Model(&model.Model{}).Where("id = ?", meta.Id).Updates(map[string]any{"status": model.ModelStatusDisabled, "unavailable_reason": ""}).Error
		}
		if err != nil {
			common.ApiError(c, err)
			return
		}
		service.ClearModelBreaker(name)
		// Off every channel first, then the price: a served model is never
		// left without one.
		local, err := model.GetModelPricingSnapshot([]string{name})
		if err == nil && len(local.Entries) > 0 && len(chargedModelPricing(local.Entries[0].Configured)) > 0 {
			err = model.UpdateModelPricing([]model.ModelPricingChange{{ModelName: name, ExpectedVersion: local.Entries[0].Version, Reset: true}})
		}
		if err == nil {
			err = saveOnboardingMarkup(name, nil)
		}
		if err != nil {
			common.ApiError(c, err)
			return
		}
	}
	model.RefreshPricing()
	// The lines' change is handled either way.
	snapshots := readOnboardingOption[map[string]upstreamPriceSnapshot](onboardingPriceSnapshotOption)
	handled := false
	for _, id := range left {
		snapshot, ok := snapshots[strconv.Itoa(id)]
		if !ok || snapshot.LatestTime == 0 {
			continue
		}
		if latest, listed := snapshot.Latest[name]; listed {
			if snapshot.Baseline == nil {
				snapshot.Baseline = map[string]map[string]any{}
			}
			snapshot.Baseline[name] = latest
		} else {
			delete(snapshot.Baseline, name)
		}
		snapshots[strconv.Itoa(id)] = snapshot
		handled = true
	}
	if handled {
		if err := writeOnboardingOption(onboardingPriceSnapshotOption, snapshots); err != nil {
			common.ApiError(c, err)
			return
		}
	}
	recordManageAudit(c, "model.takedown", map[string]any{"model": name, "channel_ids": left, "taken_down": !otherLines})
	priceChannels, err := upstreamPriceChannels()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	respondUpstreamPriceReport(c, upstreamPriceChannelRows(priceChannels))
}

// AcknowledgeOnboardingUpstreamPrices moves the latest upstream values into
// the baseline for the given models (all models when none are given), so
// handled changes stop showing. Channel 0 takes the given models on every
// channel.
func AcknowledgeOnboardingUpstreamPrices(c *gin.Context) {
	var request struct {
		ChannelID  int      `json:"channel_id"`
		ModelNames []string `json:"model_names"`
		GroupRatio bool     `json:"group_ratio"`
	}
	if err := common.DecodeJson(c.Request.Body, &request); err != nil || request.ChannelID < 0 || (request.ChannelID == 0 && len(request.ModelNames) == 0) {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid request parameter format"))
		return
	}
	snapshots := readOnboardingOption[map[string]upstreamPriceSnapshot](onboardingPriceSnapshotOption)
	if request.ChannelID == 0 {
		acceptUpstreamBaseline(snapshots, request.ModelNames)
	} else {
		key := strconv.Itoa(request.ChannelID)
		snapshot, ok := snapshots[key]
		if !ok || snapshot.LatestTime == 0 {
			common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid request parameter format"))
			return
		}
		if len(request.ModelNames) == 0 && !request.GroupRatio {
			snapshot.Baseline, snapshot.BaselineGroup = snapshot.Latest, snapshot.LatestGroup
		} else {
			if snapshot.Baseline == nil {
				snapshot.Baseline = map[string]map[string]any{}
			}
			for _, name := range request.ModelNames {
				if latest, exists := snapshot.Latest[name]; exists {
					snapshot.Baseline[name] = latest
				} else {
					delete(snapshot.Baseline, name)
				}
			}
			if request.GroupRatio {
				snapshot.BaselineGroup = snapshot.LatestGroup
			}
		}
		snapshots[key] = snapshot
	}
	if err := writeOnboardingOption(onboardingPriceSnapshotOption, snapshots); err != nil {
		common.ApiError(c, err)
		return
	}
	channels, err := upstreamPriceChannels()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	respondUpstreamPriceReport(c, upstreamPriceChannelRows(channels))
}
