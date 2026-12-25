package controller

import (
	"context"
	"fmt"
	"maps"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/billingexpr"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
	"github.com/shopspring/decimal"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestParseUpstreamPricingKeepsOnlyPriceFields(t *testing.T) {
	body := []byte(`{"success":true,"group_ratio":{"vip":1.2},"data":[
		{"model_name":"video-a","quota_type":1,"model_price":0.5,"description":"ignored","enable_groups":["vip"],
		 "billing_plugin_variants":[{"plugin_key":"px","plugin_name":"PX","billing_mode":"tiered_expr","billing_expr":"seconds * 1","billing_usage_schema":{}}]},
		{"model_name":"  ","model_ratio":1}
	]}`)

	models, group, descriptions, _, err := parseUpstreamPricing(body)

	require.NoError(t, err)
	assert.Equal(t, map[string]any{"vip": 1.2}, group)
	assert.Equal(t, map[string]string{"video-a": "ignored"}, descriptions)
	assert.Equal(t, map[string]map[string]any{"video-a": {
		"quota_type":  float64(1),
		"model_price": 0.5,
		"billing_plugin_variants": map[string]any{
			"px": map[string]any{"billing_mode": "tiered_expr", "billing_expr": "seconds * 1"},
		},
	}}, models)
}

func TestParseUpstreamPricingRejectsFailedResponse(t *testing.T) {
	_, _, _, _, err := parseUpstreamPricing([]byte(`{"success":false,"message":"denied"}`))

	assert.ErrorContains(t, err, "denied")
}

func TestDiffUpstreamPrices(t *testing.T) {
	baseline := map[string]map[string]any{
		"same":     {"model_ratio": 1.0},
		"repriced": {"model_ratio": 1.0, "completion_ratio": 4.0},
		"dropped":  {"model_price": 0.2},
	}
	latest := map[string]map[string]any{
		"same":     {"model_ratio": 1.0},
		"repriced": {"model_ratio": 1.5, "completion_ratio": 4.0},
		"new":      {"model_price": 0.3},
	}

	changes := diffUpstreamPrices(baseline, latest)

	require.Len(t, changes, 3)
	assert.Equal(t, "dropped", changes[0].ModelName)
	assert.Equal(t, "removed", changes[0].Kind)
	assert.Equal(t, "new", changes[1].ModelName)
	assert.Equal(t, "added", changes[1].Kind)
	assert.Equal(t, upstreamPriceChange{
		ModelName: "repriced",
		Kind:      "changed",
		Fields:    []upstreamPriceField{{Field: "model_ratio", Previous: 1.0, Current: 1.5}},
	}, changes[2])
}

func TestSnapshotChangesReportsGroupRatioChange(t *testing.T) {
	snapshot := upstreamPriceSnapshot{
		BaselineTime:  1,
		Baseline:      map[string]map[string]any{"m": {"model_ratio": 1.0}},
		BaselineGroup: map[string]any{"vip": 1.2},
		LatestTime:    2,
		Latest:        map[string]map[string]any{"m": {"model_ratio": 1.0}},
		LatestGroup:   map[string]any{"vip": 1.0},
	}

	changes := snapshotChanges(upstreamPriceChannel{ID: 3, Name: "PX"}, snapshot)

	require.Len(t, changes, 1)
	assert.Equal(t, "group_ratio", changes[0].Kind)
	assert.Equal(t, 3, changes[0].ChannelID)
	assert.Equal(t, []upstreamPriceField{{Field: "vip", Previous: 1.2, Current: 1.0}}, changes[0].Fields)
}

func TestSnapshotChangesSkipsModelsTheChannelNoLongerOffers(t *testing.T) {
	snapshot := upstreamPriceSnapshot{
		BaselineTime: 1,
		Baseline: map[string]map[string]any{
			"served":   {"model_price": 1.0},
			"pending":  {"model_price": 1.0},
			"moved":    {"model_price": 1.0},
			"dropped":  {"model_price": 1.0},
			"unserved": {"model_price": 1.0},
		},
		LatestTime: 2,
		Latest: map[string]map[string]any{
			"served":   {"model_price": 2.0},
			"pending":  {"model_price": 2.0},
			"unserved": {"model_price": 2.0},
			"new":      {"model_price": 1.0},
		},
	}
	channel := upstreamPriceChannel{ID: 11, models: []string{"served", "dropped"}, pendingModels: []string{"pending"}}

	changes := snapshotChanges(channel, snapshot)

	kinds := make(map[string]string)
	for _, change := range changes {
		kinds[change.ModelName] = change.Kind
	}
	assert.Equal(t, map[string]string{
		"served": "changed", "pending": "changed", "dropped": "removed", "new": "added",
	}, kinds, "a model moved to another channel or never served here is not reported, new listings still are")
}

func TestUpstreamModelPricesPicksTheSupplierTheMarkupWasBuiltOn(t *testing.T) {
	common.OptionMapRWMutex.Lock()
	previous := common.OptionMap
	common.OptionMap = map[string]string{}
	common.OptionMapRWMutex.Unlock()
	t.Cleanup(func() {
		common.OptionMapRWMutex.Lock()
		common.OptionMap = previous
		common.OptionMapRWMutex.Unlock()
	})
	snapshot := func(expression string) upstreamPriceSnapshot {
		return upstreamPriceSnapshot{
			LatestTime:     1,
			Latest:         map[string]map[string]any{"shared": {"billing_mode": "tiered_expr", "billing_expr": expression}},
			LatestCurrency: &upstreamCurrency{DisplayType: "USD"},
			LatestKeyGroup: &upstreamKeyGroup{Name: "default", Ratio: 1},
		}
	}
	const primary = `tier("default", u("videos") * 1.3)`
	const backup = `tier("720p", u("videos") * 2)`
	const markup = `{"shared":{"base_expr":"tier(\"720p\", u(\"videos\") * 2)","tiers":{"720p":{"field":"videos","per_second":0.2}}}}`
	cases := []struct {
		name         string
		markups      string
		backupLatest string
		backupOnly   bool
		want         int
	}{
		{name: "no markup keeps the lowest-id channel", markups: "", backupLatest: backup, want: 13},
		{name: "the supplier the markup was built on", markups: markup, backupLatest: backup, want: 14},
		{name: "a repriced supplier the markup still fits", markups: markup, backupLatest: `tier("720p", u("videos") * 2.5)`, want: 14},
		{name: "a markup no supplier fits keeps the lowest-id channel", markups: markup, backupLatest: `tier("1080p", u("videos") * 2)`, want: 13},
		{name: "a serving channel wins over one only offering it", markups: markup, backupLatest: backup, backupOnly: true, want: 13},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			common.OptionMapRWMutex.Lock()
			common.OptionMap[onboardingMarkupOption] = tc.markups
			common.OptionMapRWMutex.Unlock()
			second := upstreamPriceChannel{ID: 14, Name: "backup", models: []string{"shared"}}
			if tc.backupOnly {
				second = upstreamPriceChannel{ID: 14, Name: "backup", pendingModels: []string{"shared"}}
			}
			rows := []upstreamPriceChannel{{ID: 13, Name: "primary", models: []string{"shared"}}, second}
			snapshots := map[string]upstreamPriceSnapshot{"13": snapshot(primary), "14": snapshot(tc.backupLatest)}

			price := upstreamModelPrices(rows, snapshots)["shared"]

			assert.Equal(t, tc.want, price.ChannelID)
			require.NotNil(t, price.Pricing)
		})
	}
}

func TestUpstreamModelPricing(t *testing.T) {
	expr := "tier(\"base\", p * 2 + c * 8)"
	tests := []struct {
		name    string
		fields  map[string]any
		scale   string
		want    model.PricingValues
		wantErr string
	}{
		{
			name:   "model expression",
			fields: map[string]any{"quota_type": float64(0), "model_ratio": float64(1), "billing_mode": "tiered_expr", "billing_expr": expr},
			want:   model.PricingValues{"billing_setting.billing_mode": "tiered_expr", "billing_setting.billing_expr": expr},
		},
		{
			name: "single plugin expression",
			fields: map[string]any{"quota_type": float64(1), "model_price": 0.5, "billing_plugin_variants": map[string]any{
				"px": map[string]any{"billing_mode": "tiered_expr", "billing_expr": expr},
			}},
			want: model.PricingValues{"billing_setting.billing_mode": "tiered_expr", "billing_setting.billing_expr": expr},
		},
		{
			name: "plugins disagree",
			fields: map[string]any{"billing_plugin_variants": map[string]any{
				"a": map[string]any{"billing_mode": "tiered_expr", "billing_expr": expr},
				"b": map[string]any{"billing_mode": "tiered_expr", "billing_expr": "tier(\"base\", p)"},
			}},
			wantErr: upstreamPriceVariantsDiffer,
		},
		{
			name:   "fixed price",
			fields: map[string]any{"quota_type": float64(1), "model_price": 0.25},
			want:   model.PricingValues{"ModelPrice": 0.25},
		},
		{
			name:   "ratios",
			fields: map[string]any{"quota_type": float64(0), "model_ratio": 1.5, "completion_ratio": float64(4), "cache_ratio": 0.1},
			want:   model.PricingValues{"ModelRatio": 1.5, "CompletionRatio": float64(4), "CacheRatio": 0.1},
		},
		{
			name:    "no price",
			fields:  map[string]any{"quota_type": float64(1)},
			wantErr: upstreamPriceUnusable,
		},
		{
			name:   "scaled expression keeps its shape",
			fields: map[string]any{"billing_mode": "tiered_expr", "billing_expr": expr},
			scale:  "0.5",
			want:   model.PricingValues{"billing_setting.billing_mode": "tiered_expr", "billing_setting.billing_expr": "tier(\"base\", p * 1 + c * 4)"},
		},
		{
			name:   "scaled fixed price",
			fields: map[string]any{"quota_type": float64(1), "model_price": 0.25},
			scale:  "0.5",
			want:   model.PricingValues{"ModelPrice": 0.125},
		},
		{
			name:   "scaled ratios keep relative ratios",
			fields: map[string]any{"quota_type": float64(0), "model_ratio": 1.5, "completion_ratio": float64(4), "cache_ratio": 0.1},
			scale:  "0.5",
			want:   model.PricingValues{"ModelRatio": 0.75, "CompletionRatio": float64(4), "CacheRatio": 0.1},
		},
		{
			name:    "expression without a price literal is not guessed",
			fields:  map[string]any{"billing_mode": "tiered_expr", "billing_expr": "tier(\"base\", p)"},
			scale:   "0.5",
			wantErr: upstreamPriceUnconvertible,
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			scale := decimal.NewFromInt(1)
			if test.scale != "" {
				scale = decimal.RequireFromString(test.scale)
			}
			got, err := upstreamModelPricing(test.fields, scale)
			if test.wantErr != "" {
				require.EqualError(t, err, test.wantErr)
				return
			}
			require.NoError(t, err)
			assert.Equal(t, test.want, got)
		})
	}
}

func TestUpstreamCurrencyPriceScale(t *testing.T) {
	previous := operation_setting.USDExchangeRate
	operation_setting.USDExchangeRate = 8
	t.Cleanup(func() { operation_setting.USDExchangeRate = previous })
	tests := []struct {
		name     string
		currency *upstreamCurrency
		want     string
		wantErr  string
	}{
		{name: "not read yet", currency: nil, wantErr: upstreamPriceCurrencyUnknown},
		{name: "CNY at rate 1 means yuan", currency: &upstreamCurrency{DisplayType: "CNY", Rate: 1}, want: "0.125"},
		{name: "CNY at the local rate means dollars", currency: &upstreamCurrency{DisplayType: "CNY", Rate: 8}, want: "1"},
		{name: "CNY without a rate", currency: &upstreamCurrency{DisplayType: "CNY"}, wantErr: upstreamPriceCurrencyUnsupported},
		{name: "USD", currency: &upstreamCurrency{DisplayType: "USD", Rate: 7.3}, want: "1"},
		{name: "old new-api without display type", currency: &upstreamCurrency{}, want: "1"},
		{name: "custom currency", currency: &upstreamCurrency{DisplayType: "CUSTOM", Rate: 1}, wantErr: upstreamPriceCurrencyUnsupported},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			got, err := test.currency.priceScale()
			if test.wantErr != "" {
				require.EqualError(t, err, test.wantErr)
				return
			}
			require.NoError(t, err)
			assert.Equal(t, test.want, got.String())
		})
	}
}

// A supplier displaying CNY at rate 1 writes yuan in its expressions; the
// check must not charge them as dollars.
func TestUpstreamPriceCheckConvertsSupplierCurrency(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	service.InitHttpClient()
	previous := operation_setting.USDExchangeRate
	operation_setting.USDExchangeRate = 8
	t.Cleanup(func() { operation_setting.USDExchangeRate = previous })
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/status":
			_, _ = w.Write([]byte(`{"success":true,"data":{"quota_display_type":"CNY","usd_exchange_rate":1}}`))
			return
		case "/api/token/search":
			assert.Equal(t, "key-1", r.URL.Query().Get("token"))
			_, _ = w.Write([]byte(`{"success":true,"data":{"items":[{"group":""}]}}`))
			return
		case "/api/user/self":
			_, _ = w.Write([]byte(`{"success":true,"data":{"group":"vip"}}`))
			return
		}
		_, _ = w.Write([]byte(`{"success":true,"group_ratio":{"default":1,"vip":0.5},"data":[
			{"model_name":"cny-expr","quota_type":0,"model_ratio":37.5,"billing_mode":"tiered_expr","billing_expr":"tier(\"base\", p * 0.8 + c * 1.6)"},
			{"model_name":"cny-fixed","quota_type":1,"model_price":4}
		]}`))
	}))
	t.Cleanup(upstream.Close)
	baseURL := upstream.URL
	require.NoError(t, model.DB.Create(&model.Channel{
		Id: 1, Type: 1, Key: "key-1", Status: common.ChannelStatusEnabled, Name: "cny-supplier",
		Group: "default", Models: "cny-expr,cny-fixed", BaseURL: &baseURL,
	}).Error)
	require.NoError(t, writeOnboardingOption(onboardingPricingTokenOption, map[string]string{"1": "supplier-token"}))
	pricing := func(name string) model.PricingValues {
		t.Helper()
		snapshot, err := model.GetModelPricingSnapshot([]string{name})
		require.NoError(t, err)
		return snapshot.Entries[0].Configured
	}

	result, err := checkUpstreamPrices(context.Background())
	require.NoError(t, err)

	assert.ElementsMatch(t, []string{"cny-expr", "cny-fixed"}, result.Applied)
	assert.Equal(t, model.PricingValues{
		"billing_setting.billing_mode": "tiered_expr",
		"billing_setting.billing_expr": "tier(\"base\", p * 0.05 + c * 0.1)",
	}, pricing("cny-expr"), "0.8 yuan is 0.1 dollars at rate 8, and the key's group pays half")
	assert.Equal(t, model.PricingValues{"ModelPrice": 0.25}, pricing("cny-fixed"))

	snapshots := readOnboardingOption[map[string]upstreamPriceSnapshot](onboardingPriceSnapshotOption)
	snapshot := snapshots["1"]
	assert.Equal(t, "tier(\"base\", p * 0.8 + c * 1.6)", snapshot.Latest["cny-expr"]["billing_expr"], "snapshots keep the supplier's own text")
	assert.Equal(t, &upstreamKeyGroup{Name: "vip", Ratio: 0.5}, snapshot.LatestKeyGroup)
	withoutGroup := snapshot
	withoutGroup.LatestKeyGroup = nil
	groupless := upstreamModelPrices(upstreamPriceChannelRows([]*model.Channel{{Id: 1, Name: "cny-supplier", Models: "cny-expr", BaseURL: &baseURL}}),
		map[string]upstreamPriceSnapshot{"1": withoutGroup})
	assert.Equal(t, upstreamPriceKeyGroupUnknown, groupless["cny-expr"].Error, "a snapshot without the key's group offers no price to apply")
	snapshot.LatestCurrency = nil
	snapshots["1"] = snapshot
	prices := upstreamModelPrices(upstreamPriceChannelRows([]*model.Channel{{Id: 1, Name: "cny-supplier", Models: "cny-expr", BaseURL: &baseURL}}), snapshots)
	assert.Equal(t, upstreamPriceCurrencyUnknown, prices["cny-expr"].Error, "a snapshot without a currency offers no price to apply")
	assert.Nil(t, prices["cny-expr"].Pricing)
}

const fenglangTestPluginSource = `
export const meta = {
	apiVersion: 1,
	key: "fenglang",
	name: "Fenglang",
	version: "1.0.0",
	author: {name: "Test"},
	models: ["seedance-2.0-YH", "seedance-2.0-fast-YH", "kling-4.5-MF"],
	upstreamModels: {"kling-4.5-MF": "kling-4.5-preview"},
	fetchMode: "per_task",
	usageSchema: {
		seconds: {type: "number", unit: "second", description: "Video generation unit price"},
		resolution: {enum: ["480p", "720p", "1080p"], description: "Output video resolution"},
	},
	usageProfiles: [{
		models: ["seedance-2.0-fast-YH"],
		schema: {
			seconds: {type: "number", unit: "second", description: "Video generation unit price"},
			input_video_seconds: {type: "number", unit: "second", description: "Input video unit price"},
			resolution: {enum: ["720p"], description: "Output video resolution"},
		},
	}],
};
export function buildSubmitRequest() { return {}; }
export function parseSubmitResponse() { return {}; }
export function buildQueryRequest() { return {}; }
export function parseTaskResult() { return {}; }
`

func TestUpstreamPriceCheckReadsFenglangWithTheChannelKey(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	service.InitHttpClient()
	previous := operation_setting.USDExchangeRate
	operation_setting.USDExchangeRate = 8
	t.Cleanup(func() { operation_setting.USDExchangeRate = previous })
	discount, conversion := "0.5", "1"
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "Bearer channel-key", r.Header.Get("Authorization"), "the channel key reads prices when no token is stored")
		switch r.URL.Path {
		case "/open/v1/me":
			_, _ = w.Write([]byte(`{"success":true,"user":{"discount":` + discount + `}}`))
		case "/open/v1/pricing":
			_, _ = w.Write([]byte(`{"success":true,"pricing":{"usdToCny":1,"upstreamToCny":` + conversion + `,"markup":1,
				"video":{"seedance-2.0":{"1080p":0.8,"480p":0.16,"720p":0.32},"seedance-2.0-fast":{"720p":0.24},"kling-4.5-preview":{"480p":0.3,"1080p":0.9},"retired":{"480p":1}},
				"image":{"base":{"img":{"2K":0.4,"1K":0.2}}}},
				"models":{"video":["seedance-2.0","seedance-2.0-fast","kling-4.5-preview"],"image":["img"]}}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	t.Cleanup(upstream.Close)
	require.NoError(t, model.DB.AutoMigrate(&model.TaskPlugin{}))
	require.NoError(t, model.SaveTaskPlugin(&model.TaskPlugin{Key: "fenglang", APIVersion: 1, Version: "1.0.0", Source: fenglangTestPluginSource, SourceHash: "fenglang-1", Enabled: true}))
	require.NoError(t, model.ActivateTaskPlugin("fenglang", "1.0.0"))
	require.NoError(t, syncTaskPluginsOnce())
	t.Cleanup(func() { jsplugin.DefaultRegistry.Unregister("fenglang") })
	baseURL := upstream.URL + "/open/v1"
	setting := `{"task_plugin_key":"fenglang"}`
	require.NoError(t, model.DB.Create(&model.Channel{
		Id: 1, Type: constant.ChannelTypeTaskPlugin, Key: "channel-key", Status: common.ChannelStatusEnabled, Name: "fenglang",
		Group: "default", Models: "seedance-2.0-YH,seedance-2.0-fast-YH,kling-4.5-MF", BaseURL: &baseURL, Setting: &setting,
	}).Error)
	require.True(t, hasUpstreamPricingToken(), "a fenglang channel needs no stored token for the scheduled check")

	result, err := checkUpstreamPrices(context.Background())
	require.NoError(t, err)

	require.Equal(t, "baseline", result.Rows[0].Status, result.Rows[0].Error)
	assert.True(t, result.Rows[0].HasToken)
	assert.ElementsMatch(t, []string{"seedance-2.0-YH", "seedance-2.0-fast-YH", "kling-4.5-MF"}, result.Applied)
	snapshot := readOnboardingOption[map[string]upstreamPriceSnapshot](onboardingPriceSnapshotOption)["1"]
	assert.Equal(t, map[string]map[string]any{
		"seedance-2.0-YH": {"billing_mode": "tiered_expr", upstreamKeyGroupRatioField: 0.5,
			"billing_expr": `u("resolution") == "480p" ? tier("480p", u("seconds") * 0.16) : u("resolution") == "720p" ? tier("720p", u("seconds") * 0.32) : tier("1080p", u("seconds") * 0.8)`},
		"seedance-2.0-fast-YH": {"billing_mode": "tiered_expr", upstreamKeyGroupRatioField: 0.5,
			"billing_expr": `tier("720p", u("seconds") * 0.24 + u("input_video_seconds") * 0.24)`},
		"kling-4.5-MF": {"billing_mode": "tiered_expr", upstreamKeyGroupRatioField: 0.5,
			"billing_expr": `u("resolution") == "480p" ? tier("480p", u("seconds") * 0.3) : tier("1080p", u("seconds") * 0.9)`},
		"img": {"billing_mode": "tiered_expr",
			"billing_expr": `u("resolution") == "1K" ? tier("1K", u("image_count") * 0.2) : tier("2K", u("image_count") * 0.4)`},
	}, snapshot.Latest, "rows are keyed by the channel model that sells them, a name the plugin maps to a fenglang id included, and keep fenglang's yuan list prices; unlisted models are left out; a model whose plugin usage bills reference video seconds prices them at the output rate")
	local, err := model.GetModelPricingSnapshot([]string{"seedance-2.0-fast-YH"})
	require.NoError(t, err)
	charged, err := billingexpr.ScalePrices(`tier("720p", u("seconds") * 0.24 + u("input_video_seconds") * 0.24)`, decimal.RequireFromString("0.0625"))
	require.NoError(t, err)
	assert.Equal(t, model.PricingValues{
		"billing_setting.billing_mode": "tiered_expr",
		"billing_setting.billing_expr": charged,
	}, local.Entries[0].Configured, "0.24 yuan at rate 8 with a 0.5 discount")

	discount = "0.45"
	result, err = checkUpstreamPrices(context.Background())
	require.NoError(t, err)
	assert.Equal(t, []string{"kling-4.5-MF (fenglang)", "seedance-2.0-YH (fenglang)", "seedance-2.0-fast-YH (fenglang)"}, result.Lowered,
		"a bigger discount lowers every served model's cost")
	local, err = model.GetModelPricingSnapshot([]string{"seedance-2.0-fast-YH"})
	require.NoError(t, err)
	kept, err := billingexpr.TierTermPrices(local.Entries[0].Configured["billing_setting.billing_expr"].(string))
	require.NoError(t, err)
	assert.InDelta(t, 0.015, kept["720p"]["seconds"].InexactFloat64(), 1e-9, "customers pay what they paid")
	assert.InDelta(t, 0.015, kept["720p"]["input_video_seconds"].InexactFloat64(), 1e-9)
	assert.Equal(t, "input_video_seconds+seconds", readOnboardingOption[map[string]onboardingMarkup](onboardingMarkupOption)["seedance-2.0-fast-YH"].Tiers["720p"].Field,
		"both terms fell by the same amount, so one markup raises both")
	snapshot = readOnboardingOption[map[string]upstreamPriceSnapshot](onboardingPriceSnapshotOption)["1"]
	changes := snapshotChanges(upstreamPriceChannel{ID: 1, models: []string{"seedance-2.0-YH", "seedance-2.0-fast-YH", "kling-4.5-MF"}}, snapshot)
	require.Len(t, changes, 1, "only the account row waits for review")
	assert.Equal(t, "group_ratio", changes[0].Kind)

	conversion = "7"
	result, err = checkUpstreamPrices(context.Background())
	require.NoError(t, err)
	assert.Equal(t, "error", result.Rows[0].Status, "an unknown conversion factor stops the check instead of mispricing")
}

const shishikejiTestPluginSource = `
const perVideo = {
	videos: {type: "number", unit: "count", description: "Video generation unit price"},
	resolution: {enum: ["480p", "720p"], description: "Output video resolution"},
};
const perSecond = {
	seconds: {type: "number", unit: "second", description: "Video generation unit price"},
	input_video_seconds: {type: "number", unit: "second", description: "Input video unit price"},
	resolution: {enum: ["480p", "720p"], description: "Output video resolution"},
};
export const meta = {
	apiVersion: 1,
	key: "shishikeji",
	name: "Shishikeji",
	version: "1.0.0",
	author: {name: "Test"},
	models: ["seedance-2.5-tehui-SJ", "happywan-prime-SJ", "seedance-2.5-flat"],
	upstreamModels: {"seedance-2.5-flat": "tehui-2.5"},
	fetchMode: "per_task",
	usageSchema: perVideo,
	usageProfiles: [
		{models: ["seedance-2.5-tehui-SJ", "seedance-2.5-flat"], schema: perVideo},
		{models: ["happywan-prime-SJ"], schema: perSecond},
	],
};
export function buildSubmitRequest() { return {}; }
export function parseSubmitResponse() { return {}; }
export function buildQueryRequest() { return {}; }
export function parseTaskResult() { return {}; }
`

func TestUpstreamPriceCheckReadsShishikejiPublicPriceList(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	service.InitHttpClient()
	previous := operation_setting.USDExchangeRate
	operation_setting.USDExchangeRate = 8
	t.Cleanup(func() { operation_setting.USDExchangeRate = previous })
	tehui720 := "50"
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/pricing" {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		assert.Empty(t, r.Header.Get("Authorization"), "the public price list is read without the license key")
		_, _ = w.Write([]byte(`{"status":"success","rules":{
			"model_resolution_customer_prices":{"tehui-2.5":{"480p":40.3,"720p":` + tehui720 + `},"happywan-Prime":{"720p":2.5,"480p":1.5},"xingyun-2.0-fast":{"480p":0.8},"odd":{"480p":1}},
			"model_resolution_price_types":{"tehui-2.5":"fixed","happywan-Prime":"per_second","xingyun-2.0-fast":"per_second","odd":"per_token"},
			"reference_input_metered_models":["happywan-Prime"]}}`))
	}))
	t.Cleanup(upstream.Close)
	require.NoError(t, model.DB.AutoMigrate(&model.TaskPlugin{}))
	require.NoError(t, model.SaveTaskPlugin(&model.TaskPlugin{Key: "shishikeji", APIVersion: 1, Version: "1.0.0", Source: shishikejiTestPluginSource, SourceHash: "shishikeji-1", Enabled: true}))
	require.NoError(t, model.ActivateTaskPlugin("shishikeji", "1.0.0"))
	require.NoError(t, syncTaskPluginsOnce())
	t.Cleanup(func() { jsplugin.DefaultRegistry.Unregister("shishikeji") })
	baseURL := upstream.URL
	setting := `{"task_plugin_key":"shishikeji"}`
	require.NoError(t, model.DB.Create(&model.Channel{
		Id: 1, Type: constant.ChannelTypeTaskPlugin, Key: "license-key", Status: common.ChannelStatusEnabled, Name: "shishikeji",
		Group: "default", Models: "seedance-2.5-tehui-SJ,happywan-prime-SJ,seedance-2.5-flat", BaseURL: &baseURL, Setting: &setting,
	}).Error)
	require.True(t, hasUpstreamPricingToken(), "a shishikeji channel needs no stored token for the scheduled check")

	result, err := checkUpstreamPrices(context.Background())
	require.NoError(t, err)

	require.Equal(t, "baseline", result.Rows[0].Status, result.Rows[0].Error)
	assert.True(t, result.Rows[0].HasToken)
	assert.ElementsMatch(t, []string{"seedance-2.5-tehui-SJ", "happywan-prime-SJ", "seedance-2.5-flat"}, result.Applied)
	snapshot := readOnboardingOption[map[string]upstreamPriceSnapshot](onboardingPriceSnapshotOption)["1"]
	assert.Equal(t, map[string]map[string]any{
		"seedance-2.5-tehui-SJ": {"billing_mode": "tiered_expr", upstreamKeyGroupRatioField: 1.0,
			"billing_expr": `u("resolution") == "480p" ? tier("480p", u("videos") * 4.03) : tier("720p", u("videos") * 5)`},
		"seedance-2.5-flat": {"billing_mode": "tiered_expr", upstreamKeyGroupRatioField: 1.0,
			"billing_expr": `u("resolution") == "480p" ? tier("480p", u("videos") * 4.03) : tier("720p", u("videos") * 5)`},
		"happywan-prime-SJ": {"billing_mode": "tiered_expr", upstreamKeyGroupRatioField: 1.0,
			"billing_expr": `u("resolution") == "480p" ? tier("480p", u("seconds") * 0.15 + u("input_video_seconds") * 0.15) : tier("720p", u("seconds") * 0.25 + u("input_video_seconds") * 0.25)`},
		"xingyun-2.0-fast": {"billing_mode": "tiered_expr",
			"billing_expr": `tier("480p", u("seconds") * 0.08)`},
	}, snapshot.Latest, "credits become yuan per video or per second, aliased, plugin-declared shared names and -SJ channel models take the site's prices, metered models also bill reference-video seconds, unknown price types are left out")
	local, err := model.GetModelPricingSnapshot([]string{"seedance-2.5-tehui-SJ"})
	require.NoError(t, err)
	charged, err := billingexpr.ScalePrices(`u("resolution") == "480p" ? tier("480p", u("videos") * 4.03) : tier("720p", u("videos") * 5)`, decimal.RequireFromString("0.125"))
	require.NoError(t, err)
	assert.Equal(t, "tiered_expr", local.Entries[0].Configured["billing_setting.billing_mode"])
	assert.Equal(t, charged, local.Entries[0].Configured["billing_setting.billing_expr"], "yuan prices are converted at the local rate of 8")

	tehui720 = "60"
	_, err = checkUpstreamPrices(context.Background())
	require.NoError(t, err)
	snapshot = readOnboardingOption[map[string]upstreamPriceSnapshot](onboardingPriceSnapshotOption)["1"]
	changes := snapshotChanges(upstreamPriceChannel{ID: 1, models: []string{"seedance-2.5-tehui-SJ"}}, snapshot)
	require.Len(t, changes, 1, "a new list price reprices only that model")
	assert.Equal(t, "seedance-2.5-tehui-SJ", changes[0].ModelName)
	assert.Equal(t, "changed", changes[0].Kind)
}

const youzanTestPluginSource = `
const perVideo = {
	videos: {type: "number", unit: "count", description: "Video generation unit price"},
	resolution: {enum: ["1080p"], description: "Output video resolution"},
};
export const meta = {
	apiVersion: 1,
	key: "youzan",
	name: "Youzan",
	version: "1.0.0",
	author: {name: "Test"},
	models: ["magi-shared", "wan-shared", "o-flat", "flash-shared"],
	upstreamModels: {"magi-shared": "o-magi", "wan-shared": "o-wan", "flash-shared": "o-flash"},
	fetchMode: "per_task",
	usageSchema: perVideo,
	usageProfiles: [{models: ["flash-shared"], schema: {
		seconds: {type: "number", unit: "second", description: "Video generation unit price"},
		input_video_seconds: {type: "number", unit: "second", description: "Input video unit price"},
		resolution: {enum: ["720p", "1080p"], description: "Output video resolution"},
	}}],
};
export function buildSubmitRequest() { return {}; }
export function parseSubmitResponse() { return {}; }
export function buildQueryRequest() { return {}; }
export function parseTaskResult() { return {}; }
`

func TestUpstreamPriceCheckReadsYouzanPublicPriceList(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	service.InitHttpClient()
	previous := operation_setting.USDExchangeRate
	operation_setting.USDExchangeRate = 8
	t.Cleanup(func() { operation_setting.USDExchangeRate = previous })
	perVideo := func(resolution, price string) string {
		return `(u(\"resolution\") == \"` + resolution + `\") ? (u(\"reference_video\") == \"none\" ? tier(\"video-rate-v1:per_call:` + resolution + `:none\", ` + price + `) : tier(\"video-rate-v1:per_call:` + resolution + `:present\", 9)) : `
	}
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/pricing" {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		assert.Empty(t, r.Header.Get("Authorization"), "the public price list is read without the channel key")
		_, _ = w.Write([]byte(`{"success":true,"data":[
			{"model_name":"o-magi","billing_expr":"` + perVideo("480p", "5") + perVideo("1080p", "7") + `tier(\"video-rate-v1:unmatched\", -1)","duration_by_resolution":{"1080p":{"min":4,"max":30}}},
			{"model_name":"o-flat","billing_expr":"` + perVideo("720p", "1.5") + `tier(\"video-rate-v1:unmatched\", -1)"},
			{"model_name":"o-wan","billing_expr":"u(\"resolution\") == \"720P\" ? tier(\"720P\", u(\"requests\") * 3.5) : tier(\"1080P\", u(\"requests\") * 4.5)"},
			{"model_name":"o-flash","billing_expr":"u(\"output_seconds\") >= 0 ? ((u(\"resolution\") == \"720p\") ? (u(\"reference_video\") == \"none\" ? tier(\"video-rate-v1:per_second:720p:none\", 0.3 * u(\"output_seconds\")) : tier(\"video-rate-v1:per_second:720p:present\", 0.4 * (u(\"output_seconds\") + u(\"input_video_seconds\")))) : (u(\"reference_video\") == \"none\" ? tier(\"video-rate-v1:per_second:1080p:none\", 0.7 * u(\"output_seconds\")) : tier(\"video-rate-v1:per_second:1080p:present\", 0.5 * (u(\"output_seconds\") + u(\"input_video_seconds\"))))) : tier(\"video-rate-v1:unmatched\", -1)","duration_by_resolution":{"720p":{"min":4,"max":30},"1080p":{"min":4,"max":30}}},
			{"model_name":"o-chat","billing_expr":"tier(\"base\", p * 1.65 + c * 8.25)"},
			{"model_name":"o-unserved","billing_expr":"` + perVideo("720p", "4") + `tier(\"video-rate-v1:unmatched\", -1)"}]}`))
	}))
	t.Cleanup(upstream.Close)
	require.NoError(t, model.DB.AutoMigrate(&model.TaskPlugin{}))
	require.NoError(t, model.SaveTaskPlugin(&model.TaskPlugin{Key: "youzan", APIVersion: 1, Version: "1.0.0", Source: youzanTestPluginSource, SourceHash: "youzan-1", Enabled: true}))
	require.NoError(t, model.ActivateTaskPlugin("youzan", "1.0.0"))
	require.NoError(t, syncTaskPluginsOnce())
	t.Cleanup(func() { jsplugin.DefaultRegistry.Unregister("youzan") })
	baseURL := upstream.URL
	setting := `{"task_plugin_key":"youzan"}`
	require.NoError(t, model.DB.Create(&model.Channel{
		Id: 1, Type: constant.ChannelTypeTaskPlugin, Key: "channel-key", Status: common.ChannelStatusEnabled, Name: "youzan",
		Group: "default", Models: "magi-shared,wan-shared,o-flat,flash-shared,o-chat", BaseURL: &baseURL, Setting: &setting,
	}).Error)
	require.True(t, hasUpstreamPricingToken(), "a youzan channel needs no stored token for the scheduled check")

	result, err := checkUpstreamPrices(context.Background())
	require.NoError(t, err)

	require.Equal(t, "baseline", result.Rows[0].Status, result.Rows[0].Error)
	snapshot := readOnboardingOption[map[string]upstreamPriceSnapshot](onboardingPriceSnapshotOption)["1"]
	assert.Equal(t, map[string]map[string]any{
		"magi-shared":  {"billing_mode": "tiered_expr", upstreamKeyGroupRatioField: 1.0, "billing_expr": `tier("1080p", u("videos") * 7)`},
		"wan-shared":   {"billing_mode": "tiered_expr", upstreamKeyGroupRatioField: 1.0, "billing_expr": `u("resolution") == "720P" ? tier("720P", u("videos") * 3.5) : tier("1080p", u("videos") * 4.5)`},
		"o-flat":       {"billing_mode": "tiered_expr", upstreamKeyGroupRatioField: 1.0, "billing_expr": `tier("720p", u("videos") * 1.5)`},
		"flash-shared": {"billing_mode": "tiered_expr", upstreamKeyGroupRatioField: 1.0, "billing_expr": `u("resolution") == "720p" ? tier("720p", u("seconds") * 0.4 + u("input_video_seconds") * 0.4) : tier("1080p", u("seconds") * 0.7 + u("input_video_seconds") * 0.7)`},
	}, snapshot.Latest, "a served model takes the price of the site id its plugin declares, in yuan, without the resolutions the site does not generate: per video, or per second at the dearer of the prices with and without a reference video, reference video seconds included where the site charges them; token models and models the channel does not serve are left out")
	assert.InDelta(t, 7.0/8, model.GetModelRouteCosts()["magi-shared"][1], 1e-9, "the route line costs the site's price at the local rate of 8")
}

const maxforaiTestPluginSource = `
const perSecond = {
	seconds: {type: "number", unit: "second", description: "Video generation unit price"},
	resolution: {enum: ["480p", "1080p"], description: "Output video resolution"},
};
const withReferences = {
	seconds: {type: "number", unit: "second", description: "Video generation unit price"},
	input_video_seconds: {type: "number", unit: "second", description: "Input video unit price"},
	resolution: {enum: ["480p", "720p"], description: "Output video resolution"},
};
const perImage = {
	image_count: {type: "number", unit: "count", description: "Image generation unit price"},
	resolution: {enum: ["1K", "2K"], description: "Output image resolution"},
};
export const meta = {
	apiVersion: 1,
	key: "maxforai",
	name: "MaxForAI",
	version: "1.0.0",
	author: {name: "Test"},
	models: ["kling-MF", "wan-MF", "image-MF", "shared-card"],
	upstreamModels: {"kling-MF": "XK-kling", "wan-MF": "官转-wan", "image-MF": "IMG-1", "shared-card": "line-one"},
	fetchMode: "per_task",
	usageSchema: perSecond,
	usageProfiles: [
		{models: ["kling-MF"], schema: perSecond},
		{models: ["wan-MF"], schema: withReferences},
		{models: ["image-MF"], schema: perImage},
		{models: ["shared-card"], schema: {
			videos: {type: "number", unit: "count", description: "Video generation unit price"},
			resolution: {enum: ["480p", "720p"], description: "Output video resolution"},
		}},
	],
};
export function buildSubmitRequest() { return {}; }
export function parseSubmitResponse() { return {}; }
export function buildQueryRequest() { return {}; }
export function parseTaskResult() { return {}; }
`

func TestUpstreamPriceCheckReadsMaxforaiPriceListWithTheChannelKey(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	require.NoError(t, i18n.Init())
	service.InitHttpClient()
	previous := operation_setting.USDExchangeRate
	operation_setting.USDExchangeRate = 8
	t.Cleanup(func() { operation_setting.USDExchangeRate = previous })
	kling1080 := "0.6"
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/pricing" {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		assert.Equal(t, "Bearer channel-key", r.Header.Get("Authorization"), "the price list is read with the channel key")
		_, _ = w.Write([]byte(`{"object":"list","currency":"CNY","group":"auto","data":[
			{"model":"XK-kling","capability":"video","controls":{"prompt_max_length":4500},"pricing":{"currency":"CNY","billing_type":"per_second","status":"ready","tiers":[{"resolution":"480p","unit":"per_second","price":0.2},{"resolution":"1080p","unit":"per_second","price":` + kling1080 + `}]}},
			{"model":"官转-wan","capability":"video","pricing":{"currency":"CNY","billing_type":"per_second","status":"ready","reference_video_billing":"round_total_seconds_at_output_resolution","tiers":[{"resolution":"480p","unit":"per_second","price":0.1},{"resolution":"720p","unit":"per_second","price":0.2}]}},
			{"model":"IMG-1","capability":"image","pricing":{"currency":"CNY","billing_type":"per_request","status":"ready","tiers":[{"resolution":"1k","unit":"per_request","price":0.05},{"resolution":"2k","unit":"per_request","price":0.08}]}},
			{"model":"img-1","capability":"image","pricing":{"currency":"CNY","billing_type":"per_request","status":"ready","unit_price":9}},
			{"model":"NEW-video","capability":"video","pricing":{"currency":"CNY","billing_type":"per_request","status":"ready","unit_price":3}},
			{"model":"doubled","capability":"video","pricing":{"currency":"CNY","billing_type":"per_second","status":"ready","reference_video_billing":"double_unit_price_with_reference_video","tiers":[{"resolution":"480p","unit":"per_second","price":0.3}]}},
			{"model":"mixed","capability":"video","pricing":{"currency":"CNY","billing_type":"per_request","status":"ready","tiers":[{"resolution":"480p","unit":"per_second","price":0.3}]}},
			{"model":"chat","capability":"chat","pricing":{"currency":"CNY","billing_type":"per_million_tokens","status":"ready","input_per_million":1}}
		]}`))
	}))
	t.Cleanup(upstream.Close)
	require.NoError(t, model.DB.AutoMigrate(&model.TaskPlugin{}))
	require.NoError(t, model.SaveTaskPlugin(&model.TaskPlugin{Key: "maxforai", APIVersion: 1, Version: "1.0.0", Source: maxforaiTestPluginSource, SourceHash: "maxforai-1", Enabled: true}))
	require.NoError(t, model.ActivateTaskPlugin("maxforai", "1.0.0"))
	require.NoError(t, syncTaskPluginsOnce())
	t.Cleanup(func() { jsplugin.DefaultRegistry.Unregister("maxforai") })
	baseURL := upstream.URL
	setting := `{"task_plugin_key":"maxforai"}`
	require.NoError(t, model.DB.Create(&model.Channel{
		Id: 1, Type: constant.ChannelTypeTaskPlugin, Key: "channel-key", Status: common.ChannelStatusEnabled, Name: "maxforai",
		Group: "default", Models: "kling-MF,wan-MF,image-MF", BaseURL: &baseURL, Setting: &setting,
	}).Error)
	require.True(t, hasUpstreamPricingToken(), "a maxforai channel needs no stored token for the scheduled check")

	result, err := checkUpstreamPrices(context.Background())
	require.NoError(t, err)

	require.Equal(t, "baseline", result.Rows[0].Status, result.Rows[0].Error)
	assert.ElementsMatch(t, []string{"kling-MF", "wan-MF", "image-MF"}, result.Applied)
	snapshot := readOnboardingOption[map[string]upstreamPriceSnapshot](onboardingPriceSnapshotOption)["1"]
	assert.Equal(t, &upstreamKeyGroup{Name: "auto", Ratio: 1}, snapshot.LatestKeyGroup, "listed prices are already the key group's")
	assert.Equal(t, map[string]map[string]any{
		"kling-MF": {"billing_mode": "tiered_expr", upstreamKeyGroupRatioField: 1.0, upstreamPromptLimitField: 4500.0,
			"billing_expr": `u("resolution") == "480p" ? tier("480p", u("seconds") * 0.2) : tier("1080p", u("seconds") * 0.6)`},
		"wan-MF": {"billing_mode": "tiered_expr", upstreamKeyGroupRatioField: 1.0,
			"billing_expr": `u("resolution") == "480p" ? tier("480p", u("seconds") * 0.1 + u("input_video_seconds") * 0.1) : tier("720p", u("seconds") * 0.2 + u("input_video_seconds") * 0.2)`},
		"image-MF": {"billing_mode": "tiered_expr", upstreamKeyGroupRatioField: 1.0,
			"billing_expr": `u("resolution") == "1K" ? tier("1K", u("image_count") * 0.05) : tier("2K", u("image_count") * 0.08)`},
		"img-1": {"billing_mode": "tiered_expr",
			"billing_expr": `tier("default", u("image_count") * 9)`},
		"NEW-video": {"billing_mode": "tiered_expr",
			"billing_expr": `tier("default", u("videos") * 3)`},
	}, snapshot.Latest, "served models are found through the plugin's exact upstream ids with their own tier spelling, reference seconds bill at the output rate, unserved models keep the site's id, and prices the usage cannot express are left out")
	local, err := model.GetModelPricingSnapshot([]string{"kling-MF"})
	require.NoError(t, err)
	charged, err := billingexpr.ScalePrices(`u("resolution") == "480p" ? tier("480p", u("seconds") * 0.2) : tier("1080p", u("seconds") * 0.6)`, decimal.RequireFromString("0.125"))
	require.NoError(t, err)
	assert.Equal(t, charged, local.Entries[0].Configured["billing_setting.billing_expr"], "yuan prices are converted at the local rate of 8")

	assert.Equal(t, 4500, operation_setting.TaskPromptMaxLength("kling-MF"), "a catalog limit below the built-in one applies at once")
	assert.Equal(t, operation_setting.MaxTaskPromptLength, operation_setting.TaskPromptMaxLength("wan-MF"), "a model without a stated limit keeps the built-in one")

	kling1080 = "0.7"
	_, err = checkUpstreamPrices(context.Background())
	require.NoError(t, err)
	snapshot = readOnboardingOption[map[string]upstreamPriceSnapshot](onboardingPriceSnapshotOption)["1"]
	changes := snapshotChanges(upstreamPriceChannel{ID: 1, models: []string{"kling-MF", "wan-MF", "image-MF"}}, snapshot)
	require.Len(t, changes, 1, "a new list price reprices only that model")
	assert.Equal(t, "kling-MF", changes[0].ModelName)
	assert.Equal(t, "changed", changes[0].Kind)
}

// Two channels of one supplier sell one shared model: the second names the
// supplier's other line in its model mapping, and each line is costed at its
// own price.
func TestUpstreamPriceCheckCostsEachLineOfAModelOneSupplierSellsTwice(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	service.InitHttpClient()
	previous := operation_setting.USDExchangeRate
	operation_setting.USDExchangeRate = 8
	t.Cleanup(func() { operation_setting.USDExchangeRate = previous })
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"currency":"CNY","group":"auto","data":[
			{"model":"line-one","capability":"video","pricing":{"billing_type":"per_request","status":"ready","tiers":[{"resolution":"720p","unit":"per_request","price":4}]}},
			{"model":"line-two","capability":"video","pricing":{"billing_type":"per_request","status":"ready","reference_video_billing":"double_unit_price_with_reference_video","tiers":[{"resolution":"480p","unit":"per_request","price":1},{"resolution":"720p","unit":"per_request","price":2},{"resolution":"720p","video_reference":true,"unit":"per_request","price":9}]}}
		]}`))
	}))
	t.Cleanup(upstream.Close)
	require.NoError(t, model.DB.AutoMigrate(&model.TaskPlugin{}))
	require.NoError(t, model.SaveTaskPlugin(&model.TaskPlugin{Key: "maxforai", APIVersion: 1, Version: "1.0.0", Source: maxforaiTestPluginSource, SourceHash: "maxforai-1", Enabled: true}))
	require.NoError(t, model.ActivateTaskPlugin("maxforai", "1.0.0"))
	require.NoError(t, syncTaskPluginsOnce())
	t.Cleanup(func() { jsplugin.DefaultRegistry.Unregister("maxforai") })
	baseURL, setting, mapping := upstream.URL, `{"task_plugin_key":"maxforai"}`, `{"shared-card":"line-two"}`
	for id, modelMapping := range map[int]*string{1: nil, 2: &mapping} {
		require.NoError(t, model.DB.Create(&model.Channel{
			Id: id, Type: constant.ChannelTypeTaskPlugin, Key: "channel-key", Status: common.ChannelStatusEnabled, Name: "maxforai",
			Group: "default", Models: "shared-card", BaseURL: &baseURL, Setting: &setting, ModelMapping: modelMapping,
		}).Error)
	}

	_, err := checkUpstreamPrices(context.Background())
	require.NoError(t, err)

	exprs := model.GetModelRouteCostExprs()["shared-card"]
	require.Len(t, exprs, 2)
	first, ok := model.ExpressionRequestCost(exprs[1], map[string]any{"videos": 1.0, "resolution": "720p"})
	require.True(t, ok)
	second, ok := model.ExpressionRequestCost(exprs[2], map[string]any{"videos": 1.0, "resolution": "720p"})
	require.True(t, ok)
	assert.InDelta(t, 4.0/8, first, 1e-9)
	assert.InDelta(t, 2.0/8, second, 1e-9, "the price of an order with a reference video is left out")
}

const aimaskerTestPluginSource = `
const perVideo = {
	videos: {type: "number", unit: "count", description: "Video generation unit price"},
	resolution: {enum: ["720p", "1080p"], description: "Output video resolution"},
};
export const meta = {
	apiVersion: 1,
	key: "aimasker",
	name: "AiMasker",
	version: "1.0.0",
	author: {name: "Test"},
	models: ["omni-AM", "magi-AM"],
	upstreamModels: {"omni-AM": "aim-omni", "magi-AM": "aim-magi"},
	fetchMode: "per_task",
	usageSchema: perVideo,
};
export function buildSubmitRequest() { return {}; }
export function parseSubmitResponse() { return {}; }
export function buildQueryRequest() { return {}; }
export function parseTaskResult() { return {}; }
`

func TestUpstreamPriceCheckReadsAimaskerModelListWithTheChannelKey(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	service.InitHttpClient()
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/models" || r.URL.Query().Get("intake") != "open" {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		assert.Equal(t, "Bearer channel-key", r.Header.Get("Authorization"), "the model list is read with the channel key")
		_, _ = w.Write([]byte(`{"data":[
			{"id":"aim-omni","capabilities":{"maxPromptChars":20000},"pricing":{"unit":"task","price":null,"resolutionPrices":{"1080P":0.8,"720P":0.6}}},
			{"id":"aim-magi","pricing":{"unit":"task","price":2.5,"resolutionPrices":null}},
			{"id":"aim-wan","pricing":{"unit":"second","price":null,"resolutionPrices":{"480p":0.1}}},
			{"id":"aim-doubled","pricing":{"unit":"second","price":0.2,"videoReferenceMultiplier":2}},
			{"id":"aim-tokens","pricing":{"unit":"token","price":1}}
		]}`))
	}))
	t.Cleanup(upstream.Close)
	require.NoError(t, model.DB.AutoMigrate(&model.TaskPlugin{}))
	require.NoError(t, model.SaveTaskPlugin(&model.TaskPlugin{Key: "aimasker", APIVersion: 1, Version: "1.0.0", Source: aimaskerTestPluginSource, SourceHash: "aimasker-1", Enabled: true}))
	require.NoError(t, model.ActivateTaskPlugin("aimasker", "1.0.0"))
	require.NoError(t, syncTaskPluginsOnce())
	t.Cleanup(func() { jsplugin.DefaultRegistry.Unregister("aimasker") })
	baseURL := upstream.URL
	setting := `{"task_plugin_key":"aimasker"}`
	require.NoError(t, model.DB.Create(&model.Channel{
		Id: 1, Type: constant.ChannelTypeTaskPlugin, Key: "channel-key", Status: common.ChannelStatusEnabled, Name: "aimasker",
		Group: "default", Models: "omni-AM,magi-AM", BaseURL: &baseURL, Setting: &setting,
	}).Error)
	require.True(t, hasUpstreamPricingToken(), "an aimasker channel needs no stored token for the scheduled check")

	result, err := checkUpstreamPrices(context.Background())
	require.NoError(t, err)

	require.Equal(t, "baseline", result.Rows[0].Status, result.Rows[0].Error)
	assert.ElementsMatch(t, []string{"omni-AM", "magi-AM"}, result.Applied)
	snapshot := readOnboardingOption[map[string]upstreamPriceSnapshot](onboardingPriceSnapshotOption)["1"]
	assert.Equal(t, map[string]map[string]any{
		"omni-AM": {"billing_mode": "tiered_expr", upstreamKeyGroupRatioField: 1.0, upstreamPromptLimitField: 20000.0,
			"billing_expr": `u("resolution") == "720p" ? tier("720p", u("videos") * 0.6) : tier("1080p", u("videos") * 0.8)`},
		"magi-AM": {"billing_mode": "tiered_expr", upstreamKeyGroupRatioField: 1.0,
			"billing_expr": `tier("default", u("videos") * 2.5)`},
		"aim-wan": {"billing_mode": "tiered_expr",
			"billing_expr": `tier("480p", u("seconds") * 0.1)`},
	}, snapshot.Latest, "served models are found through the plugin's upstream ids with their own tier spelling, a flat price is one tier, unserved models keep the site's id, and reference multipliers or other units are left out")
}

func TestUpstreamPriceCheckRepricesModelsWhenTheKeyGroupRatioChanges(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	service.InitHttpClient()
	keyGroup, groupRatio, searchLimited := "doubao", `{"doubao":0.5}`, false
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/status":
			_, _ = w.Write([]byte(`{"success":true,"data":{"quota_display_type":"USD","usd_exchange_rate":7.3}}`))
		case "/api/token/search":
			if searchLimited {
				w.WriteHeader(http.StatusTooManyRequests)
				return
			}
			_, _ = w.Write([]byte(`{"success":true,"data":{"items":[{"group":"` + keyGroup + `"}]}}`))
		default:
			_, _ = w.Write([]byte(`{"success":true,"group_ratio":` + groupRatio + `,"data":[
				{"model_name":"video","quota_type":1,"model_price":2},
				{"model_name":"unserved","quota_type":1,"model_price":3}
			]}`))
		}
	}))
	t.Cleanup(upstream.Close)
	baseURL := upstream.URL
	require.NoError(t, model.DB.Create(&model.Channel{
		Id: 1, Type: 1, Key: "key-1", Status: common.ChannelStatusEnabled, Name: "supplier",
		Group: "default", Models: "video", BaseURL: &baseURL,
	}).Error)
	require.NoError(t, writeOnboardingOption(onboardingPricingTokenOption, map[string]string{"1": "supplier-token"}))
	check := func() upstreamPriceSnapshot {
		t.Helper()
		_, err := checkUpstreamPrices(context.Background())
		require.NoError(t, err)
		return readOnboardingOption[map[string]upstreamPriceSnapshot](onboardingPriceSnapshotOption)["1"]
	}
	pricing := func() model.PricingValues {
		t.Helper()
		snapshot, err := model.GetModelPricingSnapshot([]string{"video"})
		require.NoError(t, err)
		return snapshot.Entries[0].Configured
	}

	snapshot := check()
	require.Equal(t, model.PricingValues{"ModelPrice": 1.0}, pricing())
	assert.Empty(t, snapshotChanges(upstreamPriceChannel{ID: 1}, snapshot))
	assert.NotContains(t, snapshot.Latest["unserved"], upstreamKeyGroupRatioField, "only models the channel offers carry the key's ratio")

	keyGroup, groupRatio = "doubaoDefault", `{"doubaoDefault":0.75}`
	snapshot = check()

	assert.Equal(t, model.PricingValues{"ModelPrice": 1.0}, pricing(), "a ratio change never rewrites a charged price")
	changes := snapshotChanges(upstreamPriceChannel{ID: 1, models: []string{"video"}}, snapshot)
	require.Len(t, changes, 2)
	assert.Equal(t, upstreamPriceChange{ChannelID: 1, ModelName: "video", Kind: "changed", Fields: []upstreamPriceField{
		{Field: upstreamKeyGroupRatioField, Previous: 0.5, Current: 0.75},
	}}, changes[0])
	assert.Equal(t, "group_ratio", changes[1].Kind)

	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{"model_name":"video"}`))
	ApplyOnboardingUpstreamPrice(c)
	require.Contains(t, recorder.Body.String(), `"success":true`)

	assert.Equal(t, model.PricingValues{"ModelPrice": 1.5}, pricing(), "applying charges the new ratio")
	snapshot = readOnboardingOption[map[string]upstreamPriceSnapshot](onboardingPriceSnapshotOption)["1"]
	assert.Len(t, snapshotChanges(upstreamPriceChannel{ID: 1}, snapshot), 1, "only the supplier-level group row is left")

	searchLimited = true
	groupRatio = `{"doubaoDefault":0.8}`
	result, err := checkUpstreamPrices(context.Background())
	require.NoError(t, err)
	assert.Equal(t, "ok", result.Rows[0].Status, "a rate-limited key lookup keeps the last known group")
	snapshot = readOnboardingOption[map[string]upstreamPriceSnapshot](onboardingPriceSnapshotOption)["1"]
	assert.Equal(t, &upstreamKeyGroup{Name: "doubaoDefault", Ratio: 0.8}, snapshot.LatestKeyGroup)

	require.NoError(t, writeOnboardingOption(onboardingPriceSnapshotOption, map[string]upstreamPriceSnapshot{}))
	result, err = checkUpstreamPrices(context.Background())
	require.NoError(t, err)
	assert.Equal(t, "error", result.Rows[0].Status, "with no known group the lookup failure is reported")
	assert.Equal(t, "supplier /api/token/search returned HTTP 429", result.Rows[0].Error, "the error never shows the channel key")
}

func TestUpstreamPriceCheckPricesAnAutoGroupKeyByEachModelsOwnRatio(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	service.InitHttpClient()
	keyGroup, list := "minimax", `"group_ratio":{"minimax":0.8,"other":1},"data":[
		{"model_name":"chat","quota_type":1,"model_price":2},
		{"model_name":"fast","quota_type":1,"model_price":2}]`
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/status":
			_, _ = w.Write([]byte(`{"success":true,"data":{"quota_display_type":"USD","usd_exchange_rate":7.3}}`))
		case "/api/token/search":
			_, _ = w.Write([]byte(`{"success":true,"data":{"items":[{"group":"` + keyGroup + `"}]}}`))
		default:
			_, _ = w.Write([]byte(`{"success":true,` + list + `}`))
		}
	}))
	t.Cleanup(upstream.Close)
	baseURL := upstream.URL
	require.NoError(t, model.DB.Create(&model.Channel{
		Id: 1, Type: 1, Key: "key-1", Status: common.ChannelStatusEnabled, Name: "supplier",
		Group: "default", Models: "chat,fast", BaseURL: &baseURL,
	}).Error)
	require.NoError(t, writeOnboardingOption(onboardingPricingTokenOption, map[string]string{"1": "supplier-token"}))
	_, err := checkUpstreamPrices(context.Background())
	require.NoError(t, err)

	// The supplier drops its groups: every key is auto, ratios move to the models.
	keyGroup, list = "auto", `"auto_groups":["default"],"group_ratio":{"default":1},"data":[
		{"model_name":"chat","quota_type":1,"model_price":2,"group_ratio":{"default":0.8}},
		{"model_name":"fast","quota_type":1,"model_price":2,"group_ratio":{"default":0.9}}]`
	result, err := checkUpstreamPrices(context.Background())
	require.NoError(t, err)
	require.Equal(t, "ok", result.Rows[0].Status, result.Rows[0].Error)
	snapshots := readOnboardingOption[map[string]upstreamPriceSnapshot](onboardingPriceSnapshotOption)
	lines := upstreamModelLines(result.Rows, snapshots, snapshotChanges(result.Rows[0], snapshots["1"]))
	require.Len(t, lines["chat"], 1)
	require.Len(t, lines["fast"], 1)
	assert.Equal(t, model.PricingValues{"ModelPrice": 1.6}, lines["chat"][0].Latest)
	assert.False(t, lines["chat"][0].Changed, "the same cost under a new group is no price change")
	assert.Equal(t, model.PricingValues{"ModelPrice": 1.8}, lines["fast"][0].Latest)
	assert.True(t, lines["fast"][0].Changed)

	list = `"auto_groups":["default","backup"],"group_ratio":{"default":1,"backup":2},"data":[]`
	result, err = checkUpstreamPrices(context.Background())
	require.NoError(t, err)
	assert.Equal(t, "ok", result.Rows[0].Status, "an undecidable group keeps the last known one")
	require.NoError(t, writeOnboardingOption(onboardingPriceSnapshotOption, map[string]upstreamPriceSnapshot{}))
	result, err = checkUpstreamPrices(context.Background())
	require.NoError(t, err)
	assert.Equal(t, "the channel key picks its group automatically among 2 supplier groups", result.Rows[0].Error)
}

func TestStampKeyGroupRatioBackfillsBaselinesFromTheGroupList(t *testing.T) {
	snapshot := func(baselineGroup map[string]any) upstreamPriceSnapshot {
		return upstreamPriceSnapshot{
			Baseline:       map[string]map[string]any{"video": {"model_price": 2.0}},
			BaselineGroup:  baselineGroup,
			Latest:         map[string]map[string]any{"video": {"model_price": 2.0}},
			LatestKeyGroup: &upstreamKeyGroup{Name: "doubao", Ratio: 0.73},
		}
	}

	sameGroup := snapshot(map[string]any{"doubao": 0.73})
	sameGroup.stampKeyGroupRatio([]string{"video"})
	assert.Empty(t, diffUpstreamPrices(sameGroup.Baseline, sameGroup.Latest), "an unchanged key group is not a price change")

	renamed := snapshot(map[string]any{"legacy": 0.7})
	renamed.stampKeyGroupRatio([]string{"video"})
	assert.Equal(t, []upstreamPriceChange{{ModelName: "video", Kind: "changed", Fields: []upstreamPriceField{
		{Field: upstreamKeyGroupRatioField, Previous: nil, Current: 0.73},
	}}}, diffUpstreamPrices(renamed.Baseline, renamed.Latest), "a group missing from the baseline list shows the model for review")
}

func TestUpstreamPriceCheckPricesNewModelsAndTracksSupplierChanges(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	service.InitHttpClient()
	expr := "tier(\"base\", p * 2 + c * 8)"
	supplierPrice := "0.3"
	pricedModel := "priced-model"
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/status" {
			_, _ = w.Write([]byte(`{"success":true,"data":{"quota_display_type":"USD","usd_exchange_rate":7.3}}`))
			return
		}
		if r.URL.Path == "/api/token/search" {
			_, _ = w.Write([]byte(`{"success":true,"data":{"items":[{"group":"default"}]}}`))
			return
		}
		assert.Equal(t, "Bearer supplier-token", r.Header.Get("Authorization"))
		_, _ = w.Write([]byte(`{"success":true,"group_ratio":{"default":1},"data":[
			{"model_name":"new-model","quota_type":0,"model_ratio":1,"billing_mode":"tiered_expr","billing_expr":"tier(\"base\", p * 2 + c * 8)"},
			{"model_name":"` + pricedModel + `","quota_type":1,"model_price":` + supplierPrice + `},
			{"model_name":"unserved-model","quota_type":1,"model_price":0.9},
			{"model_name":"pending-model","quota_type":1,"model_price":0.7}
		]}`))
	}))
	t.Cleanup(upstream.Close)
	baseURL := upstream.URL
	require.NoError(t, model.DB.Create(&model.Channel{
		Id: 1, Type: 1, Key: "key-1", Status: common.ChannelStatusEnabled, Name: "supplier",
		Group: "default", Models: "new-model,priced-model", BaseURL: &baseURL,
		OtherSettings: `{"upstream_model_update_last_detected_models":["pending-model"]}`,
	}).Error)
	require.NoError(t, writeOnboardingOption(onboardingPricingTokenOption, map[string]string{"1": "  "}))
	assert.False(t, upstreamPriceCheckHandler{}.Enabled(), "the scheduled check waits for a supplier token")
	require.NoError(t, writeOnboardingOption(onboardingPricingTokenOption, map[string]string{"1": "supplier-token"}))
	assert.True(t, upstreamPriceCheckHandler{}.Enabled())
	require.NoError(t, model.UpdateModelPricing([]model.ModelPricingChange{{
		ModelName: "priced-model", ExpectedVersion: model.ModelPricingVersion(model.PricingValues{}),
		Pricing: model.PricingValues{"ModelPrice": 0.2},
	}}))
	call := func(handler gin.HandlerFunc, body string) map[string]any {
		t.Helper()
		recorder := httptest.NewRecorder()
		context, _ := gin.CreateTestContext(recorder)
		context.Request = httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body))
		handler(context)
		var response struct {
			Success bool           `json:"success"`
			Message string         `json:"message"`
			Data    map[string]any `json:"data"`
		}
		require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
		require.True(t, response.Success, response.Message)
		return response.Data["models"].(map[string]any)
	}
	pricing := func(name string) model.PricingValues {
		t.Helper()
		snapshot, err := model.GetModelPricingSnapshot([]string{name})
		require.NoError(t, err)
		return snapshot.Entries[0].Configured
	}

	models := call(CheckOnboardingUpstreamPrices, "")

	assert.Equal(t, model.PricingValues{"billing_setting.billing_mode": "tiered_expr", "billing_setting.billing_expr": expr}, pricing("new-model"))
	assert.Equal(t, model.PricingValues{"ModelPrice": 0.2}, pricing("priced-model"))
	assert.NotContains(t, models, "unserved-model")
	pendingPrice := models["pending-model"].(map[string]any)
	assert.Equal(t, map[string]any{"ModelPrice": 0.7}, pendingPrice["pricing"], "a pending model shows its supplier price for review")
	assert.Equal(t, false, pendingPrice["in_sync"])
	assert.Empty(t, pricing("pending-model"), "a check never prices a model no channel serves")
	assert.Equal(t, true, models["new-model"].(map[string]any)["in_sync"])
	assert.Equal(t, true, models["priced-model"].(map[string]any)["in_sync"],
		"a local price that differs from the supplier's text is not a supplier change")

	supplierPrice = "0.4"
	models = call(CheckOnboardingUpstreamPrices, "")

	assert.Equal(t, model.PricingValues{"ModelPrice": 0.2}, pricing("priced-model"), "a supplier change never rewrites a charged price")
	assert.Equal(t, false, models["priced-model"].(map[string]any)["in_sync"])

	models = call(AcknowledgeOnboardingUpstreamPrices, `{"model_names":["priced-model"]}`)

	assert.Equal(t, model.PricingValues{"ModelPrice": 0.2}, pricing("priced-model"))
	assert.Equal(t, true, models["priced-model"].(map[string]any)["in_sync"], "handled on every channel")

	supplierPrice = "0.5"
	call(CheckOnboardingUpstreamPrices, "")
	models = call(ApplyOnboardingUpstreamPrice, `{"model_name":"priced-model"}`)

	assert.Equal(t, model.PricingValues{"ModelPrice": 0.5}, pricing("priced-model"))
	assert.Equal(t, true, models["priced-model"].(map[string]any)["in_sync"])

	models = call(ApplyOnboardingUpstreamPrice, `{"model_name":"pending-model"}`)

	assert.Equal(t, model.PricingValues{"ModelPrice": 0.7}, pricing("pending-model"), "the admin can confirm a pending model's price")
	assert.Equal(t, true, models["pending-model"].(map[string]any)["in_sync"])

	changes := func() []any {
		t.Helper()
		channels, err := upstreamPriceChannels()
		require.NoError(t, err)
		report, err := upstreamPriceReport(upstreamPriceChannelRows(channels))
		require.NoError(t, err)
		kinds := make([]any, 0)
		for _, change := range report["changes"].([]upstreamPriceChange) {
			if change.ModelName == "priced-model" {
				kinds = append(kinds, change.Kind)
			}
		}
		return kinds
	}
	pricedModel = "renamed-model"
	models = call(CheckOnboardingUpstreamPrices, "")
	assert.NotContains(t, models, "priced-model", "a price the supplier no longer lists cannot be applied")
	assert.Equal(t, []any{"removed"}, changes())

	call(AcknowledgeOnboardingUpstreamPrices, `{"model_names":["priced-model"]}`)

	assert.Empty(t, changes(), "a removed price is handled on every channel")
	assert.Equal(t, model.PricingValues{"ModelPrice": 0.5}, pricing("priced-model"), "handling a removal keeps the charged price")
}

func TestUpstreamPriceLinesCheckApplyAndHandleOneLine(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	service.InitHttpClient()
	prices := map[string]string{"a": "0.3", "b": "0.4"}
	// Channels are checked at once, so the fake suppliers count under a lock.
	var fetchesMu sync.Mutex
	fetches := map[string]int{}
	supplier := func(name string) string {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			switch r.URL.Path {
			case "/api/status":
				_, _ = w.Write([]byte(`{"success":true,"data":{"quota_display_type":"USD"}}`))
			case "/api/token/search":
				_, _ = w.Write([]byte(`{"success":true,"data":{"items":[{"group":"default"}]}}`))
			default:
				fetchesMu.Lock()
				fetches[name]++
				fetchesMu.Unlock()
				_, _ = w.Write([]byte(`{"success":true,"group_ratio":{"default":1},"data":[
					{"model_name":"shared","quota_type":1,"model_price":` + prices[name] + `},
					{"model_name":"only-` + name + `","quota_type":1,"model_price":1}]}`))
			}
		}))
		t.Cleanup(server.Close)
		return server.URL
	}
	urlA, urlB := supplier("a"), supplier("b")
	require.NoError(t, model.DB.Create(&model.Channel{Id: 1, Type: 1, Key: "k1", Status: common.ChannelStatusEnabled, Name: "a", Group: "default", Models: "shared,only-a", BaseURL: &urlA}).Error)
	require.NoError(t, model.DB.Create(&model.Channel{Id: 2, Type: 1, Key: "k2", Status: common.ChannelStatusEnabled, Name: "b", Group: "default", Models: "shared", BaseURL: &urlB}).Error)
	require.NoError(t, writeOnboardingOption(onboardingPricingTokenOption, map[string]string{"1": "t1", "2": "t2"}))
	require.NoError(t, model.UpdateModelPricing([]model.ModelPricingChange{{
		ModelName: "shared", ExpectedVersion: model.ModelPricingVersion(model.PricingValues{}),
		Pricing: model.PricingValues{"ModelPrice": 0.6},
	}}))
	call := func(handler gin.HandlerFunc, body string) map[string]any {
		t.Helper()
		recorder := httptest.NewRecorder()
		context, _ := gin.CreateTestContext(recorder)
		context.Request = httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body))
		handler(context)
		var response struct {
			Success bool           `json:"success"`
			Message string         `json:"message"`
			Data    map[string]any `json:"data"`
		}
		require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
		require.True(t, response.Success, response.Message)
		return response.Data
	}
	lines := func(report map[string]any) map[float64]map[string]any {
		t.Helper()
		byChannel := map[float64]map[string]any{}
		for _, line := range report["lines"].(map[string]any)["shared"].([]any) {
			entry := line.(map[string]any)
			byChannel[entry["channel_id"].(float64)] = entry
		}
		return byChannel
	}

	call(CheckOnboardingUpstreamPrices, "")
	prices["a"], prices["b"] = "0.35", "0.45"
	report := call(CheckOnboardingUpstreamPrices, `{"model_names":["only-a"]}`)

	fetchesMu.Lock()
	assert.Equal(t, map[string]int{"a": 2, "b": 1}, fetches, "a model's check reads only its own channels")
	fetchesMu.Unlock()
	byChannel := lines(report)
	assert.Equal(t, map[string]any{"ModelPrice": 0.3}, byChannel[1]["baseline"])
	assert.Equal(t, map[string]any{"ModelPrice": 0.35}, byChannel[1]["latest"])
	assert.Equal(t, true, byChannel[1]["changed"])
	assert.Equal(t, map[string]any{"ModelPrice": 0.4}, byChannel[2]["latest"], "an unchecked line keeps its last snapshot")
	assert.Equal(t, false, byChannel[2]["changed"])

	report = call(CheckOnboardingUpstreamPrices, `{"model_names":["shared"]}`)
	require.NoError(t, writeOnboardingOption(onboardingMarkupOption, map[string]onboardingMarkup{"shared": {BasePrice: 0.3, PerRequest: 0.2}}))
	report = call(ApplyOnboardingUpstreamPrice, `{"model_name":"shared","channel_id":2}`)

	snapshot, err := model.GetModelPricingSnapshot([]string{"shared"})
	require.NoError(t, err)
	assert.InDelta(t, 0.65, snapshot.Entries[0].Configured["ModelPrice"], 1e-9, "line b's cost plus the markup")
	assert.Equal(t, 2, readOnboardingOption[map[string]onboardingMarkup](onboardingMarkupOption)["shared"].ChannelID)
	byChannel = lines(report)
	assert.Equal(t, false, byChannel[2]["changed"], "the applied line is handled")
	assert.Equal(t, true, byChannel[1]["changed"], "another line's change still waits for review")
	assert.Equal(t, float64(2), report["models"].(map[string]any)["shared"].(map[string]any)["channel_id"],
		"the line the price was applied from becomes the one the model is compared with")

	// Taking a line down while another serves the model only removes it
	// from that channel; the last line takes the whole model down.
	call(TakeDownOnboardingUpstreamModel, `{"model_name":"shared","channel_id":1}`)
	var first model.Channel
	require.NoError(t, model.DB.First(&first, 1).Error)
	assert.Equal(t, "only-a", first.Models)
	var served []string
	require.NoError(t, model.DB.Model(&model.Ability{}).Where("channel_id = ?", 1).Pluck("model", &served).Error)
	assert.Equal(t, []string{"only-a"}, served, "the channel no longer takes the model's requests")
	var disabled int64
	require.NoError(t, model.DB.Model(&model.Model{}).Where("model_name = ? AND status = ?", "shared", model.ModelStatusDisabled).Count(&disabled).Error)
	assert.Zero(t, disabled, "the model stays on sale through line b")

	require.NoError(t, model.DB.Create(&model.Channel{Id: 3, Type: 1, Key: "k3", Status: common.ChannelStatusManuallyDisabled, Name: "idle", Group: "default", Models: "shared,spare"}).Error)
	call(TakeDownOnboardingUpstreamModel, `{"model_name":"shared","channel_ids":[2]}`)
	var second, idle model.Channel
	require.NoError(t, model.DB.First(&second, 2).Error)
	assert.Empty(t, second.Models, "the last line drops the model too")
	require.NoError(t, model.DB.First(&idle, 3).Error)
	assert.Equal(t, "spare", idle.Models, "a disabled channel cannot bring the model back by being enabled")
	var meta model.Model
	require.NoError(t, model.DB.Where("model_name = ?", "shared").First(&meta).Error)
	assert.Equal(t, model.ModelStatusDisabled, meta.Status, "the model leaves the catalog")
	snapshot, err = model.GetModelPricingSnapshot([]string{"shared"})
	require.NoError(t, err)
	assert.Empty(t, chargedModelPricing(snapshot.Entries[0].Configured), "the charged price is removed")
	assert.NotContains(t, readOnboardingOption[map[string]onboardingMarkup](onboardingMarkupOption), "shared", "and so is its markup")
}

func TestUpstreamUnavailableLineIsPausedOrMarksTheModelUnavailable(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	service.InitHttpClient()
	t.Cleanup(func() { _ = model.LoadModelRoutes("") })
	health := "unavailable"
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"object":"list","currency":"CNY","group":"auto","data":[
			{"model":"XK-kling","capability":"video","pricing":{"currency":"CNY","billing_type":"per_second","status":"ready","tiers":[{"resolution":"480p","unit":"per_second","price":0.2}]},"health":{"status":"` + health + `"}},
			{"model":"官转-wan","capability":"video","pricing":{"currency":"CNY","billing_type":"per_second","status":"ready","tiers":[{"resolution":"480p","unit":"per_second","price":0.1}]},"health":{"status":"` + health + `"}},
			{"model":"IMG-1","capability":"image","pricing":{"currency":"CNY","billing_type":"per_request","status":"ready","tiers":[{"resolution":"1k","unit":"per_request","price":0.05}]},"health":{"status":"degraded"}}
		]}`))
	}))
	t.Cleanup(upstream.Close)
	require.NoError(t, model.DB.AutoMigrate(&model.TaskPlugin{}))
	require.NoError(t, model.SaveTaskPlugin(&model.TaskPlugin{Key: "maxforai", APIVersion: 1, Version: "1.0.0", Source: maxforaiTestPluginSource, SourceHash: "maxforai-1", Enabled: true}))
	require.NoError(t, model.ActivateTaskPlugin("maxforai", "1.0.0"))
	require.NoError(t, syncTaskPluginsOnce())
	t.Cleanup(func() { jsplugin.DefaultRegistry.Unregister("maxforai") })
	baseURL := upstream.URL
	setting := `{"task_plugin_key":"maxforai"}`
	require.NoError(t, model.DB.Create(&model.Channel{
		Id: 1, Type: constant.ChannelTypeTaskPlugin, Key: "channel-key", Status: common.ChannelStatusEnabled, Name: "MF",
		Group: "default", Models: "kling-MF,wan-MF,image-MF", BaseURL: &baseURL, Setting: &setting,
	}).Error)
	require.NoError(t, model.DB.Create(&model.Channel{
		Id: 2, Type: 1, Key: "k", Status: common.ChannelStatusEnabled, Name: "other", Group: "default", Models: "wan-MF",
	}).Error)
	_, err := checkUpstreamPrices(context.Background())
	require.NoError(t, err)

	mark := func(body string) []upstreamUnavailableLine {
		t.Helper()
		recorder := httptest.NewRecorder()
		context, _ := gin.CreateTestContext(recorder)
		context.Request = httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body))
		if body == "" {
			GetOnboardingUpstreamPrices(context)
		} else {
			MarkOnboardingUpstreamUnavailable(context)
		}
		var response struct {
			Success bool `json:"success"`
			Data    struct {
				Unavailable []upstreamUnavailableLine `json:"unavailable_lines"`
			} `json:"data"`
		}
		require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
		require.True(t, response.Success, recorder.Body.String())
		return response.Data.Unavailable
	}
	status := func(name string) (int, string) {
		var meta model.Model
		if err := model.DB.Where("model_name = ?", name).First(&meta).Error; err != nil {
			return model.ModelStatusEnabled, ""
		}
		return meta.Status, meta.UnavailableReason
	}

	assert.Equal(t, []upstreamUnavailableLine{
		{ModelName: "kling-MF", ChannelID: 1, ChannelName: "MF", State: "unavailable"},
		{ModelName: "wan-MF", ChannelID: 1, ChannelName: "MF", State: "unavailable", OtherLines: 1},
	}, mark(""), "a degraded model still takes orders and is not listed")

	// Another channel still serves the model: only this line is paused.
	left := mark(`{"model_name":"wan-MF","channel_id":1}`)
	assert.Equal(t, []model.ModelRouteLine{{ChannelID: 1, Off: true, ResumeWhenHealthy: true}}, model.GetModelRoutes()["wan-MF"].Lines)
	wanStatus, _ := status("wan-MF")
	assert.Equal(t, model.ModelStatusEnabled, wanStatus, "the model stays on sale through the other channel")
	assert.Equal(t, []upstreamUnavailableLine{{ModelName: "kling-MF", ChannelID: 1, ChannelName: "MF", State: "unavailable"}}, left)

	// The only line: the model itself becomes unavailable.
	assert.Empty(t, mark(`{"model_name":"kling-MF","channel_id":1}`), "a marked model is handled")
	klingStatus, reason := status("kling-MF")
	assert.Equal(t, model.ModelStatusUnavailable, klingStatus)
	assert.Equal(t, upstreamUnavailableReason, reason)
	var served model.Channel
	require.NoError(t, model.DB.First(&served, 1).Error)
	assert.Equal(t, "kling-MF,wan-MF,image-MF", served.Models, "channels and prices are kept for the supplier's recovery")

	_, err = checkUpstreamPrices(context.Background())
	require.NoError(t, err)
	klingStatus, _ = status("kling-MF")
	assert.Equal(t, model.ModelStatusUnavailable, klingStatus, "the mark stays while the supplier is still down")

	health = "operational"
	_, err = checkUpstreamPrices(context.Background())
	require.NoError(t, err)
	klingStatus, reason = status("kling-MF")
	assert.Equal(t, model.ModelStatusEnabled, klingStatus, "the model is listed again once the supplier serves it")
	assert.Empty(t, reason)
	resumed, err := resumeHealthyLines(context.Background())
	require.NoError(t, err)
	assert.Equal(t, []string{"wan-MF · MF（渠道 1）· 上游 官转-wan"}, resumed, "the paused line reopens by itself")
}

func TestSetModelOnboardingIgnoredMovesModelsAside(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	require.NoError(t, model.DB.Create(&model.Channel{
		Id: 1, Type: 1, Key: "key-1", Status: common.ChannelStatusEnabled, Name: "supplier",
		Group: "default", Models: "served-model",
		OtherSettings: `{"upstream_model_update_last_detected_models":["pending-a","pending-b"]}`,
	}).Error)
	set := func(body string) int {
		t.Helper()
		recorder := httptest.NewRecorder()
		context, _ := gin.CreateTestContext(recorder)
		context.Request = httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body))
		SetModelOnboardingIgnored(context)
		return recorder.Code
	}
	ignored := func() []string {
		t.Helper()
		overview, err := model.GetOnboardingOverview()
		require.NoError(t, err)
		names := []string{}
		for _, item := range overview.Items {
			if item.Ignored {
				names = append(names, item.ModelName)
			}
		}
		return names
	}

	assert.Equal(t, http.StatusBadRequest, set(`{"ignored":true}`))

	require.Equal(t, http.StatusOK, set(`{"model_names":["pending-a","pending-b"],"ignored":true}`))
	require.Equal(t, http.StatusOK, set(`{"model_names":["pending-a"],"ignored":true}`))
	assert.Equal(t, []string{"pending-a", "pending-b"}, ignored(), "ignoring twice keeps one entry")

	require.Equal(t, http.StatusOK, set(`{"model_names":["pending-a"],"ignored":false}`))
	assert.Equal(t, []string{"pending-b"}, ignored())
	assert.Equal(t, []string{"pending-a"}, prepareOnboardingDrafts(context.Background()), "only the restored model gets a draft")
}

const adaptingPluginSource = `
const MODELS = Object.assign({}, utils.modelExtras, {"old-video": {resolutions: ["720p", "1080p"]}});
export const meta = {
	apiVersion: 1,
	key: "adapting",
	name: "Adapting",
	version: "1.0.0",
	author: {name: "Test"},
	models: Object.keys(MODELS),
	fetchMode: "per_task",
	usageSchema: {seconds: {type: "number", unit: "second", description: "Video generation unit price"}},
};
export function buildSubmitRequest() { return {}; }
export function parseSubmitResponse() { return {}; }
export function buildQueryRequest() { return {}; }
export function parseTaskResult() { return {}; }
export function deriveModel(input) {
	const tiers = [...input.supplier.billingExpr.matchAll(/tier\("([^"]+)"/g)].map((match) => match[1]);
	if (!input.supplier.usageKeys.includes("seconds") || !tiers.length) return null;
	return {entry: {resolutions: tiers}, basedOn: input.declared[0]};
}
`

func TestUpstreamPriceCheckAdaptsTaskPluginToSupplierModels(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	require.NoError(t, model.DB.AutoMigrate(&model.TaskPlugin{}))
	service.InitHttpClient()
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/status" {
			_, _ = w.Write([]byte(`{"success":true,"data":{"quota_display_type":"USD"}}`))
			return
		}
		if r.URL.Path == "/api/token/search" {
			_, _ = w.Write([]byte(`{"success":true,"data":{"items":[{"group":"default"}]}}`))
			return
		}
		_, _ = w.Write([]byte(`{"success":true,"group_ratio":{"default":1},"data":[
			{"model_name":"old-video","quota_type":0,"billing_mode":"tiered_expr","billing_expr":"tier(\"720p\", u(\"seconds\") * 0.1)"},
			{"model_name":"new-video","quota_type":0,"billing_mode":"tiered_expr","billing_expr":"u(\"resolution\") == \"480p\" ? tier(\"480p\", u(\"seconds\") * 0.1) : tier(\"720p\", u(\"seconds\") * 0.2)"},
			{"model_name":"unpriced-video","quota_type":0,"model_ratio":37.5},
			{"model_name":"listed-video","quota_type":0,"billing_mode":"tiered_expr","billing_expr":"tier(\"720p\", u(\"seconds\") * 0.3)"}
		]}`))
	}))
	t.Cleanup(upstream.Close)
	require.NoError(t, model.SaveTaskPlugin(&model.TaskPlugin{Key: "adapting", APIVersion: 1, Version: "1.0.0", Source: adaptingPluginSource, SourceHash: "adapting-1", Enabled: true}))
	require.NoError(t, model.ActivateTaskPlugin("adapting", "1.0.0"))
	require.NoError(t, syncTaskPluginsOnce())
	t.Cleanup(func() { jsplugin.DefaultRegistry.Unregister("adapting") })
	baseURL, setting := upstream.URL, `{"task_plugin_key":"adapting"}`
	require.NoError(t, model.DB.Create(&model.Channel{
		Id: 1, Type: constant.ChannelTypeTaskPlugin, Key: "key-1", Status: common.ChannelStatusEnabled, Name: "supplier",
		Group: "default", Models: "old-video,listed-video", BaseURL: &baseURL, Setting: &setting,
		OtherSettings: `{"upstream_model_update_last_detected_models":["new-video","unpriced-video"]}`,
	}).Error)
	require.NoError(t, writeOnboardingOption(onboardingPricingTokenOption, map[string]string{"1": "supplier-token"}))
	pending := func() map[string]*model.OnboardingPluginAdaptation {
		t.Helper()
		overview, err := model.GetOnboardingOverview()
		require.NoError(t, err)
		adaptations := map[string]*model.OnboardingPluginAdaptation{}
		for _, item := range overview.Items {
			for _, channel := range slices.Concat(item.PendingChannels, item.Channels) {
				assert.Equal(t, "adapting", channel.PluginKey)
				missing := item.ModelName != "old-video" && (channel.PluginAdaptation == nil || !channel.PluginAdaptation.Adapted)
				assert.Equal(t, missing, channel.PluginMissing, item.ModelName)
				adaptations[item.ModelName] = channel.PluginAdaptation
			}
		}
		return adaptations
	}
	before := pending()
	require.Contains(t, before, "new-video")
	assert.Nil(t, before["new-video"])
	require.Contains(t, before, "listed-video")
	assert.Nil(t, before["listed-video"])

	result, err := checkUpstreamPrices(context.Background())
	require.NoError(t, err)
	assert.ElementsMatch(t, []string{"new-video", "listed-video"}, result.Adapted)
	assert.Equal(t, 1, result.Waiting)
	// A model already listed on the channel is priced by the same check that
	// adapts the plugin to it.
	assert.Contains(t, result.Applied, "listed-video")
	listed, err := model.GetModelPricingSnapshot([]string{"listed-video"})
	require.NoError(t, err)
	assert.Equal(t, model.PricingValues{"billing_setting.billing_mode": "tiered_expr", "billing_setting.billing_expr": `tier("720p", u("seconds") * 0.3)`},
		listed.Entries[0].Configured)

	plugin, ok := jsplugin.DefaultRegistry.Get("adapting")
	require.True(t, ok)
	assert.True(t, plugin.Meta.DeclaresModel("new-video"))
	assert.False(t, plugin.Meta.DeclaresModel("unpriced-video"))
	after := pending()
	require.NotNil(t, after["new-video"])
	assert.True(t, after["new-video"].Adapted)
	assert.Equal(t, "old-video", after["new-video"].BasedOn)
	require.NotNil(t, after["unpriced-video"])
	assert.Equal(t, pluginAdaptErrorUnpriced, after["unpriced-video"].Error)
	assert.True(t, plugin.Meta.DeclaresModel("listed-video"))
	assert.Equal(t, map[string]any{
		"new-video":    map[string]any{"resolutions": []any{"480p", "720p"}},
		"listed-video": map[string]any{"resolutions": []any{"720p"}},
	}, model.TaskPluginModelEntries(model.GetTaskPluginModelExtras(), "adapting"))

	// A later check keeps the adapted entry instead of deriving it again.
	_, err = checkUpstreamPrices(context.Background())
	require.NoError(t, err)
	plugin, ok = jsplugin.DefaultRegistry.Get("adapting")
	require.True(t, ok)
	assert.True(t, plugin.Meta.DeclaresModel("new-video"))
}

func TestOnboardingDraftCopiesSiblingAndPolishesWithoutPrices(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	service.InitHttpClient()
	_, err := jsplugin.DefaultRegistry.Register(`
export const meta = {
	apiVersion: 1, key: "drafting", name: "Drafting", version: "1.0.0", author: {name: "Test"},
	models: ["E-video-2.5-x"], fetchMode: "per_task",
	usageSchema: {seconds: {type: "number", unit: "second"}, resolution: {enum: ["720p"]}},
	modelLimits: {"E-video-2.5-x": {minDuration: 4, maxDuration: 30, ratios: ["16:9", "9:16"]}},
};
export function buildSubmitRequest() { return {}; }
export function parseSubmitResponse() { return {}; }
export function buildQueryRequest() { return {}; }
export function parseTaskResult() { return {}; }
`, jsplugin.Options{})
	require.NoError(t, err)
	t.Cleanup(func() { jsplugin.DefaultRegistry.Unregister("drafting") })
	require.NoError(t, model.DB.Create(&model.Model{ModelName: "E-video-2.5", Icon: "Doubao.Color", Tags: "video", VendorID: 3, Description: "older"}).Error)
	var metadata []model.Model
	require.NoError(t, model.DB.Find(&metadata).Error)

	draft := buildOnboardingDraft(context.Background(), "E-video-2.5-x", metadata)

	assert.Equal(t, "E-video-2.5", draft.BasedOn)
	assert.Equal(t, "Doubao.Color", draft.Icon)
	assert.Equal(t, 3, draft.VendorID)
	assert.False(t, draft.Polished)
	assert.Equal(t, "<!-- lang:zh -->\n支持 720p，每段 4–30 秒，画幅 16:9 / 9:16。按秒计费。\n\n<!-- lang:en -->\nSupports 720p, 4–30 s per clip, aspect ratios 16:9 / 9:16. Billed per second.", draft.Description)

	reply := ""
	llmServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "/v1/chat/completions", r.URL.Path)
		assert.Equal(t, "Bearer llm-key", r.Header.Get("Authorization"))
		encoded, _ := common.Marshal(map[string]any{"choices": []any{map[string]any{"message": map[string]any{"content": reply}}}})
		_, _ = w.Write(encoded)
	}))
	t.Cleanup(llmServer.Close)
	require.NoError(t, writeOnboardingOption(onboardingDescriptionLLMOption, onboardingDescriptionLLM{BaseURL: llmServer.URL, Model: "writer", APIKey: "llm-key"}))
	polished := ""
	for _, locale := range onboardingDraftLocales {
		polished += "<!-- lang:" + locale + " -->\n720p, 4-30 s.\n"
	}
	reply = polished

	draft = buildOnboardingDraft(context.Background(), "E-video-2.5-x", metadata)

	assert.True(t, draft.Polished)
	assert.Equal(t, strings.TrimSpace(polished), draft.Description)

	reply = strings.Replace(polished, "720p, 4-30 s.", "720p, ¥0.97 per second.", 1)
	draft = buildOnboardingDraft(context.Background(), "E-video-2.5-x", metadata)

	assert.False(t, draft.Polished)
	assert.Equal(t, draftErrorLLMPrice, draft.Error)
	assert.Contains(t, draft.Description, "按秒计费")
}

func TestListDescriptionLLMModelsFallsBackToStoredKey(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	service.InitHttpClient()
	llmServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "/v1/models", r.URL.Path)
		if r.Header.Get("Authorization") != "Bearer stored-key" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		_, _ = w.Write([]byte(`{"data":[{"id":"gpt-4o-mini"},{"id":"claude-x"},{"id":"gpt-4o-mini"},{"id":""}]}`))
	}))
	t.Cleanup(llmServer.Close)
	list := func(body string) map[string]any {
		recorder := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(recorder)
		c.Request = httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body))
		ListOnboardingDescriptionLLMModels(c)
		var response map[string]any
		require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
		return response
	}

	assert.Equal(t, false, list(`{"base_url":"` + llmServer.URL + `"}`)["success"])

	require.NoError(t, writeOnboardingOption(onboardingDescriptionLLMOption, onboardingDescriptionLLM{BaseURL: "https://old.example", Model: "writer", APIKey: "stored-key"}))
	response := list(`{"base_url":"` + llmServer.URL + `/"}`)

	assert.Equal(t, true, response["success"])
	assert.Equal(t, []any{"claude-x", "gpt-4o-mini"}, response["data"])
	assert.Equal(t, false, list(`{"base_url":"` + llmServer.URL + `","api_key":"wrong"}`)["success"])
}

func TestFetchSupplierDescriptionPrefersListingChannelAndFlagsPrices(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	service.InitHttpClient()
	gin.SetMode(gin.TestMode)

	supplier := func(description string) *httptest.Server {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			assert.Equal(t, "/api/pricing", r.URL.Path)
			assert.Equal(t, "Bearer supplier-token", r.Header.Get("Authorization"))
			encoded, _ := common.Marshal(map[string]any{"success": true, "data": []any{
				map[string]any{"model_name": "E-video", "description": description},
			}})
			_, _ = w.Write(encoded)
		}))
		t.Cleanup(server.Close)
		return server
	}
	other := supplier("from the other channel")
	listing := supplier("  720p, 4-30 s  ")
	otherURL, listingURL := other.URL, listing.URL
	require.NoError(t, model.DB.Create(&model.Channel{Id: 1, Name: "other", Key: "k", Status: common.ChannelStatusEnabled, BaseURL: &otherURL, Models: "E-else"}).Error)
	require.NoError(t, model.DB.Create(&model.Channel{Id: 2, Name: "listing", Key: "k", Status: common.ChannelStatusEnabled, BaseURL: &listingURL, Models: "E-video"}).Error)

	fetch := func(name string) map[string]any {
		recorder := httptest.NewRecorder()
		ctx, _ := gin.CreateTestContext(recorder)
		ctx.Request = httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{"model_name":"`+name+`"}`))
		FetchOnboardingSupplierDescription(ctx)
		var response map[string]any
		require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
		return response
	}

	assert.Equal(t, false, fetch("E-video")["success"], "no token configured")

	require.NoError(t, writeOnboardingOption(onboardingPricingTokenOption, map[string]string{"1": "supplier-token", "2": "supplier-token"}))
	found := fetch("E-video")["data"].(map[string]any)
	assert.Equal(t, "720p, 4-30 s", found["description"])
	assert.Equal(t, "listing", found["channel_name"])
	assert.Equal(t, false, found["prices_removed"])

	assert.Equal(t, "", fetch("E-unknown")["data"].(map[string]any)["description"])

	priced := supplier("720p，每秒 1元；前 5 张免费。")
	pricedURL := priced.URL
	require.NoError(t, model.DB.Model(&model.Channel{}).Where("id = ?", 2).Update("base_url", pricedURL).Error)
	found = fetch("E-video")["data"].(map[string]any)
	assert.Equal(t, "720p；前 5 张免费。", found["description"])
	assert.Equal(t, true, found["prices_removed"])

	mixed := supplier("支持 720p，每秒 1元。\nSupports 720p, $1 per second.")
	mixedURL := mixed.URL
	require.NoError(t, model.DB.Model(&model.Channel{}).Where("id = ?", 2).Update("base_url", mixedURL).Error)
	assert.Equal(t, "<!-- lang:zh -->\n支持 720p。\n\n<!-- lang:en -->\nSupports 720p.", fetch("E-video")["data"].(map[string]any)["description"])

	onlyPrice := supplier("每秒 1元。")
	onlyPriceURL := onlyPrice.URL
	require.NoError(t, model.DB.Model(&model.Channel{}).Where("id IN ?", []int{1, 2}).Update("base_url", onlyPriceURL).Error)
	assert.Equal(t, "", fetch("E-video")["data"].(map[string]any)["description"])
}

func TestSplitDescriptionLanguages(t *testing.T) {
	cases := []struct{ name, input, expected string }{
		{"chinese then english", "支持 first_image_url。\nAccepts first_image_url.", "<!-- lang:zh -->\n支持 first_image_url。\n\n<!-- lang:en -->\nAccepts first_image_url."},
		{"english then chinese", "Accepts 720p.\n支持 720p。", "<!-- lang:zh -->\n支持 720p。\n\n<!-- lang:en -->\nAccepts 720p."},
		{"several lines and blanks", "支持 720p。\n\n支持 2K。\nAccepts 720p.\n\nAccepts 2K.", "<!-- lang:zh -->\n支持 720p。\n支持 2K。\n\n<!-- lang:en -->\nAccepts 720p.\nAccepts 2K."},
		{"only chinese stays shared", "支持 720p。\n支持 2K。", "支持 720p。\n支持 2K。"},
		{"only english stays shared", "Accepts 720p.\nAccepts 2K.", "Accepts 720p.\nAccepts 2K."},
		{"mixed within one line stays shared", "支持 720p。Accepts 720p.", "支持 720p。Accepts 720p."},
		{"existing blocks stay", "<!-- lang:zh -->\n支持 720p。\n<!-- lang:en -->\nAccepts 720p.", "<!-- lang:zh -->\n支持 720p。\n<!-- lang:en -->\nAccepts 720p."},
		{"empty", "", ""},
	}
	for _, testCase := range cases {
		t.Run(testCase.name, func(t *testing.T) {
			assert.Equal(t, testCase.expected, splitDescriptionLanguages(testCase.input))
		})
	}
}

func TestStripDescriptionPrices(t *testing.T) {
	cases := []struct{ name, input, expected string }{
		{"no price stays untouched", "720p, 4-15 s. Ratio 16:9 / 9:16 (adaptive).", "720p, 4-15 s. Ratio 16:9 / 9:16 (adaptive)."},
		{
			"supplier text keeps its rules",
			"按时长和分辨率计费，每秒 720p $1 (¥7)、2K $2 (¥14)；参考视频另计，每秒 720p $1 (¥7)、2K $2 (¥14)，未返回秒数时按 15 秒计；输入图片前 5 张免费，超出每张 $3 (¥21)；参考音频免费。",
			"按时长和分辨率计费；参考视频另计，未返回秒数时按 15 秒计；输入图片前 5 张免费；参考音频免费。",
		},
		{
			"english text keeps its rules",
			"Billed by duration, per second: 720p $1.50 (¥7), 2K $2 (¥14); reference videos are charged on top, per second: 720p $1, and count as 15 seconds; audio is free.",
			"Billed by duration; reference videos are charged on top, and count as 15 seconds; audio is free.",
		},
		{"bracket price leaves its clause", "按秒计费（每秒 ¥1），支持 720p。", "按秒计费，支持 720p。"},
		{"bracket without price stays", "按秒计费 (adaptive)，每秒 ¥1。", "按秒计费 (adaptive)。"},
		{"whole sentence goes", "支持 720p。每秒 ¥1。支持 2K。", "支持 720p。支持 2K。"},
		{"leading clause goes", "每秒 ¥1，支持 720p。", "支持 720p。"},
		{"clause after a sentence end", "支持 720p。每秒 ¥1，支持 2K。", "支持 720p。支持 2K。"},
		{"trailing clause keeps the sentence end", "支持 720p，每秒 ¥1。", "支持 720p。"},
		{"thousands and decimals do not split", "Costs $1,000.50 each, 720p.", "720p."},
		{"amount in words", "每秒 1 元，720p", "720p"},
		{"language blocks keep their markers", "<!-- lang:zh -->\n720p，每秒 ¥1。\n<!-- lang:en -->\n720p, $1 per second.", "<!-- lang:zh -->\n720p。\n<!-- lang:en -->\n720p."},
		{"a line of only prices goes", "720p\n$1 per second.\n2K", "720p\n2K"},
		{"nothing left", "每秒 ¥1。", ""},
	}
	for _, testCase := range cases {
		t.Run(testCase.name, func(t *testing.T) {
			assert.Equal(t, testCase.expected, stripDescriptionPrices(testCase.input))
		})
	}
}

const tokenVideoPluginSource = `
export const meta = {
	apiVersion: 1,
	key: "token-video",
	name: "Token video",
	version: "1.0.0",
	author: {name: "Test"},
	models: ["video"],
	fetchMode: "per_task",
	usageSchema: {
		tokens: {type: "number", unit: "token", description: "Billing token unit price"},
		video_input: {enum: ["none", "video"], description: "Reference video"},
	},
	usageExamples: [{label: "480p · 10s", facts: {tokens: 100000, video_input: "none"}}],
};
export function buildSubmitRequest() { return {}; }
export function parseSubmitResponse() { return {}; }
export function buildQueryRequest() { return {}; }
export function parseTaskResult() { return {}; }
`

func TestOnboardingPriceMarkupChargesAFixedAmountAfterTheGroupRatio(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	require.NoError(t, model.DB.AutoMigrate(&model.TaskPlugin{}))
	require.NoError(t, model.SaveTaskPlugin(&model.TaskPlugin{Key: "token-video", APIVersion: 1, Version: "1.0.0", Source: tokenVideoPluginSource, SourceHash: "token-video-1", Enabled: true}))
	require.NoError(t, model.ActivateTaskPlugin("token-video", "1.0.0"))
	require.NoError(t, syncTaskPluginsOnce())
	t.Cleanup(func() { jsplugin.DefaultRegistry.Unregister("token-video") })
	previousRatios := ratio_setting.GroupRatio2JSONString()
	t.Cleanup(func() { require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(previousRatios)) })
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1.2}`))
	const supplier = `u("video_input") == "none" ? tier("480p·none", u("tokens") * 28 / 1000000) : tier("480p·video", u("tokens") * 16 / 1000000)`
	require.NoError(t, model.UpdateModelPricing([]model.ModelPricingChange{{
		ModelName: "video", ExpectedVersion: model.ModelPricingVersion(model.PricingValues{}),
		Pricing: model.PricingValues{"billing_setting.billing_mode": "tiered_expr", "billing_setting.billing_expr": supplier},
	}}))
	expression := func() string {
		t.Helper()
		snapshot, err := model.GetModelPricingSnapshot([]string{"video"})
		require.NoError(t, err)
		return snapshot.Entries[0].Configured["billing_setting.billing_expr"].(string)
	}
	// customerCost is what a 10-second order costs a default-group customer:
	// the expression's dollars times the group ratio.
	customerCost := func(expr string, videoInput string) float64 {
		t.Helper()
		cost, _, err := billingexpr.RunExprWithRequest(expr, billingexpr.TokenParams{}, billingexpr.RequestInput{Usage: map[string]any{"tokens": 100000.0, "video_input": videoInput}})
		require.NoError(t, err)
		return cost * ratio_setting.PublicPriceFactor()
	}
	postMarkup := func(body string) (bool, map[string]any) {
		t.Helper()
		recorder := httptest.NewRecorder()
		context, _ := gin.CreateTestContext(recorder)
		context.Request = httptest.NewRequest(http.MethodPut, "/", strings.NewReader(body))
		SetOnboardingPriceMarkup(context)
		var response struct {
			Success bool           `json:"success"`
			Message string         `json:"message"`
			Data    map[string]any `json:"data"`
		}
		require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
		return response.Success, response.Data
	}
	setMarkup := func(body string) map[string]any {
		t.Helper()
		ok, data := postMarkup(body)
		require.True(t, ok)
		return data
	}

	// 10 seconds of 480p·video cost $1.6 × 1.2 = $1.92 at the ratio price.
	ok, _ := postMarkup(`{"model_name":"video","tiers":{"480p·video":{"field":"tokens","per_second":-0.192,"tokens_per_second":10000}}}`)
	assert.False(t, ok, "a discount down to a free tier is rejected")

	report := setMarkup(`{"model_name":"video","tiers":{"480p·none":{"field":"tokens","per_second":0.1,"tokens_per_second":10000},"480p·video":{"field":"tokens","per_second":-0.05,"tokens_per_second":10000}}}`)

	assert.InDelta(t, 2.8*1.2+1, customerCost(expression(), "none"), 1e-6, "10 seconds at $0.1/s on top of the ratio price")
	assert.InDelta(t, 1.6*1.2-0.5, customerCost(expression(), "video"), 1e-6, "10 seconds at $0.05/s off the ratio price")

	setMarkup(`{"model_name":"video","tiers":{"480p·none":{"field":"tokens","per_second":0.1,"tokens_per_second":10000}}}`)

	assert.InDelta(t, 1.6*1.2, customerCost(expression(), "video"), 1e-6, "a tier without a markup keeps the ratio price")
	assert.Equal(t, 1.2, report["price_factor"])
	assert.Equal(t, supplier, report["markups"].(map[string]any)["video"].(map[string]any)["base_expr"])

	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1.5}`))
	assert.Empty(t, recomposeOnboardingMarkups())

	assert.InDelta(t, 2.8*1.5+1, customerCost(expression(), "none"), 1e-6, "a new ratio keeps the fixed markup")

	const newSupplier = `u("video_input") == "none" ? tier("480p·none", u("tokens") * 30 / 1000000) : tier("480p·video", u("tokens") * 18 / 1000000)`
	pricing, markup, err := markedUpPricing("video", model.PricingValues{"billing_setting.billing_mode": "tiered_expr", "billing_setting.billing_expr": newSupplier}, nil)
	require.NoError(t, err)
	require.NotNil(t, markup)
	assert.Equal(t, newSupplier, markup.BaseExpr)
	assert.InDelta(t, 3.0*1.5+1, customerCost(pricing["billing_setting.billing_expr"].(string), "none"), 1e-6, "a new supplier price keeps the markup")

	// Keeping the $2.8 × 1.5 + $1 customers pay while the supplier asks $3.0:
	// the markup shrinks to $0.07 per second.
	pricing, markup, err = markedUpPricing("video", model.PricingValues{"billing_setting.billing_mode": "tiered_expr", "billing_setting.billing_expr": newSupplier}, &onboardingMarkup{Tiers: map[string]tierMarkup{"480p·none": {Field: "tokens", PerSecond: 0.07, TokensPerSecond: 10000}}})
	require.NoError(t, err)
	require.NotNil(t, markup)
	assert.Equal(t, 0.07, markup.Tiers["480p·none"].PerSecond)
	assert.InDelta(t, 2.8*1.5+1, customerCost(pricing["billing_setting.billing_expr"].(string), "none"), 1e-6, "given amounts replace the saved markup")
	_, _, err = markedUpPricing("video", model.PricingValues{"billing_setting.billing_mode": "tiered_expr", "billing_setting.billing_expr": newSupplier}, &onboardingMarkup{PerRequest: 0.1})
	assert.Error(t, err, "a per-request amount does not fit an expression price")

	_, _, err = markedUpPricing("video", model.PricingValues{"billing_setting.billing_mode": "tiered_expr", "billing_setting.billing_expr": `tier("720p", u("tokens") * 30 / 1000000)`}, nil)
	assert.Error(t, err, "a supplier price without the marked-up tier is not applied silently")

	// A flat price names its only tier either way; two resolutions differ.
	flat := func(tier string, price float64) string {
		return fmt.Sprintf(`tier(%q, u("tokens") * %g / 1000000)`, tier, price)
	}
	for _, tc := range []struct {
		from, to string
		moves    bool
	}{{"base", "default", true}, {"default", "720p", true}, {"480p", "720p", false}} {
		saved := onboardingMarkup{BaseExpr: flat(tc.from, 10), Tiers: map[string]tierMarkup{tc.from: {Field: "tokens", PerSecond: 0.1, TokensPerSecond: 10000}}}
		require.NoError(t, saveOnboardingMarkup("flat", &saved))
		latest := model.PricingValues{"billing_setting.billing_mode": "tiered_expr", "billing_setting.billing_expr": flat(tc.to, 20)}
		pricing, markup, err = markedUpPricing("flat", latest, nil)
		if !tc.moves {
			assert.Error(t, err)
			continue
		}
		require.NoError(t, err)
		assert.Equal(t, map[string]tierMarkup{tc.to: saved.Tiers[tc.from]}, markup.Tiers)
		assert.InDelta(t, 2.0*1.5+1, customerCost(pricing["billing_setting.billing_expr"].(string), "none"), 1e-6, "the adjustment follows the renamed tier")
	}
	require.NoError(t, saveOnboardingMarkup("flat", nil))

	setMarkup(`{"model_name":"video","tiers":{}}`)

	assert.Equal(t, supplier, expression(), "clearing the markup restores the supplier expression")
	assert.NotContains(t, readOnboardingOption[map[string]onboardingMarkup](onboardingMarkupOption), "video")
}

func TestOnboardingPriceMarkupAddsAFixedAmountPerImage(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	previousRatios := ratio_setting.GroupRatio2JSONString()
	t.Cleanup(func() { require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(previousRatios)) })
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1.25}`))
	require.NoError(t, model.UpdateModelPricing([]model.ModelPricingChange{{
		ModelName: "image", ExpectedVersion: model.ModelPricingVersion(model.PricingValues{}),
		Pricing: model.PricingValues{"ModelPrice": 0.3},
	}}))
	modelPrice := func() float64 {
		t.Helper()
		snapshot, err := model.GetModelPricingSnapshot([]string{"image"})
		require.NoError(t, err)
		return snapshot.Entries[0].Configured["ModelPrice"].(float64)
	}
	postMarkup := func(body string) bool {
		t.Helper()
		recorder := httptest.NewRecorder()
		context, _ := gin.CreateTestContext(recorder)
		context.Request = httptest.NewRequest(http.MethodPut, "/", strings.NewReader(body))
		SetOnboardingPriceMarkup(context)
		var response struct {
			Success bool `json:"success"`
		}
		require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
		return response.Success
	}
	customerCost := func() float64 { return modelPrice() * ratio_setting.PublicPriceFactor() }

	// One image costs $0.3 × 1.25 = $0.375 at the ratio price.
	assert.False(t, postMarkup(`{"model_name":"image","per_request":-0.375}`), "a discount down to a free image is rejected")
	assert.False(t, postMarkup(`{"model_name":"image","tiers":{"x":{"field":"n","per_second":1}}}`), "a fixed price takes no tier markup")
	assert.InDelta(t, 0.3, modelPrice(), 1e-9, "a rejected markup leaves the price alone")

	require.True(t, postMarkup(`{"model_name":"image","per_request":0.05}`))
	assert.InDelta(t, 0.375+0.05, customerCost(), 1e-9, "$0.05 per image on top of the ratio price")

	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1.5}`))
	assert.Empty(t, recomposeOnboardingMarkups())
	assert.InDelta(t, 0.45+0.05, customerCost(), 1e-9, "a new ratio keeps the fixed markup")

	pricing, markup, err := markedUpPricing("image", model.PricingValues{"ModelPrice": 0.4}, nil)
	require.NoError(t, err)
	require.NotNil(t, markup)
	assert.Equal(t, 0.4, markup.BasePrice)
	assert.InDelta(t, 0.4*1.5+0.05, pricing["ModelPrice"].(float64)*1.5, 1e-9, "a new supplier price keeps the markup")
	pricing, _, err = markedUpPricing("image", model.PricingValues{"ModelPrice": 0.4}, &onboardingMarkup{PerRequest: -0.1})
	require.NoError(t, err)
	assert.InDelta(t, 0.3*1.5+0.05, pricing["ModelPrice"].(float64)*1.5, 1e-9, "a given amount keeps what customers paid at $0.3")
	_, _, err = markedUpPricing("image", model.PricingValues{"billing_setting.billing_mode": "tiered_expr", "billing_setting.billing_expr": `tier("base", 1)`}, nil)
	assert.Error(t, err, "a supplier expression does not silently drop a fixed markup")

	require.True(t, postMarkup(`{"model_name":"image","per_request":0}`))
	assert.InDelta(t, 0.3, modelPrice(), 1e-9, "clearing the markup restores the supplier price")
	assert.NotContains(t, readOnboardingOption[map[string]onboardingMarkup](onboardingMarkupOption), "image")
}

func TestApplySupplierCostsReadsWhatTheSupplierCharged(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	service.InitHttpClient()
	previous := operation_setting.USDExchangeRate
	operation_setting.USDExchangeRate = 8
	t.Cleanup(func() { operation_setting.USDExchangeRate = previous })
	opsSupplierCostCache.Lock()
	opsSupplierCostCache.entries = map[string]opsSupplierCostEntry{}
	opsSupplierCostCache.Unlock()

	const start, end = int64(1_000_000), int64(1_000_000 + 86_399)
	// The supplier serves two rows a page, whatever size is asked for.
	consume := []int{400000, 400000, 800000}
	logRequests := 0
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		query := r.URL.Query()
		switch r.URL.Path {
		case "/api/status":
			_, _ = w.Write([]byte(`{"success":true,"data":{"quota_display_type":"CNY","usd_exchange_rate":1,"quota_per_unit":500000}}`))
		case "/api/token/search":
			if query.Get("token") == "shared-key" {
				_, _ = w.Write([]byte(`{"success":true,"data":{"items":[{"name":"a"},{"name":"b"}]}}`))
				return
			}
			assert.Equal(t, "key-1", query.Get("token"))
			_, _ = w.Write([]byte(`{"success":true,"data":{"items":[{"name":"wave"}]}}`))
		case "/api/log/self":
			logRequests++
			assert.Empty(t, query.Get("token_name"), "logs are matched row by row, not searched by a name the token may no longer have")
			assert.Equal(t, strconv.FormatInt(start, 10), query.Get("start_timestamp"))
			assert.Equal(t, strconv.FormatInt(end, 10), query.Get("end_timestamp"))
			rows, total := []int{400000}, 1
			if query.Get("type") == strconv.Itoa(model.LogTypeConsume) {
				page, _ := strconv.Atoi(query.Get("p"))
				rows, total = consume[min((page-1)*2, len(consume)):min(page*2, len(consume))], len(consume)
			}
			items := make([]map[string]any, 0, len(rows))
			for _, quota := range rows {
				items = append(items, map[string]any{"quota": quota, "token_name": "wave"})
			}
			body, _ := common.Marshal(map[string]any{"success": true, "data": map[string]any{"items": items, "total": total}})
			_, _ = w.Write(body)
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(upstream.Close)
	baseURL := upstream.URL
	for _, channel := range []model.Channel{
		{Id: 1, Type: 1, Key: "sk-key-1", Status: common.ChannelStatusEnabled, Name: "wave", BaseURL: &baseURL},
		{Id: 2, Type: 1, Key: "key-2", Status: common.ChannelStatusEnabled, Name: "untracked", BaseURL: &baseURL},
		{Id: 3, Type: 1, Key: "shared-key", Status: common.ChannelStatusEnabled, Name: "ambiguous", BaseURL: &baseURL},
	} {
		require.NoError(t, model.DB.Create(&channel).Error)
	}
	// Channel 4 was deleted after its token was set.
	require.NoError(t, writeOnboardingOption(onboardingPricingTokenOption, map[string]string{"1": "supplier-token", "3": "supplier-token", "4": "supplier-token"}))

	// Channel 5 has no token, but its tasks reported what the supplier charged.
	upstreamRows := []model.OpsUpstream{{ChannelId: 1}, {ChannelId: 2}, {ChannelId: 3}, {ChannelId: 4}, {ChannelId: 5, TaskCostQuota: 9000, TaskCostCharged: 3}}
	applySupplierCosts(context.Background(), upstreamRows, start, end, end)

	// 1,600,000 charged less 400,000 refunded, in yuan at rate 1, is
	// 1,200,000 / 8 in local dollars.
	assert.Equal(t, model.OpsUpstream{ChannelId: 1, CostQuota: 150000, CostStatus: opsCostStatusOK, CostSource: opsCostSourceSupplier}, upstreamRows[0])
	assert.Equal(t, model.OpsUpstream{ChannelId: 2, CostStatus: opsCostStatusNoToken}, upstreamRows[1])
	assert.Equal(t, opsCostStatusError, upstreamRows[2].CostStatus)
	assert.Equal(t, "the channel key matches 2 supplier tokens", upstreamRows[2].CostError)
	assert.Equal(t, model.OpsUpstream{ChannelId: 4, CostStatus: opsCostStatusNoToken}, upstreamRows[3])
	assert.Equal(t, model.OpsUpstream{ChannelId: 5, CostQuota: 9000, CostStatus: opsCostStatusOK, CostSource: opsCostSourceTasks, TaskCostQuota: 9000, TaskCostCharged: 3}, upstreamRows[4])
	assert.Equal(t, 3, logRequests, "two consume pages and one refund page")

	again := []model.OpsUpstream{{ChannelId: 1}}
	applySupplierCosts(context.Background(), again, start, end, end+10)
	assert.Equal(t, int64(150000), again[0].CostQuota)
	assert.Equal(t, 3, logRequests, "a repeated period is served from the cache")
}

func TestApplySupplyPriceCostsKeepsWhatTheSupplierReported(t *testing.T) {
	upstream := []model.OpsUpstream{
		{ChannelId: 1, CostStatus: opsCostStatusOK, CostSource: opsCostSourceSupplier, CostQuota: 900, SupplyCostQuota: 800, SupplyCoveredQuota: 1000},
		{ChannelId: 2, CostStatus: opsCostStatusError, CostError: "down", SupplyCostQuota: 50, SupplyCoveredQuota: 70},
		{ChannelId: 3, CostStatus: opsCostStatusNoToken, SupplyCostQuota: 30, SupplyCoveredQuota: 40},
		{ChannelId: 4, CostStatus: opsCostStatusNoToken},
	}

	applySupplyPriceCosts(upstream)

	assert.Equal(t, model.OpsUpstream{ChannelId: 1, CostStatus: opsCostStatusOK, CostSource: opsCostSourceSupplier, CostQuota: 900, SupplyCostQuota: 800, SupplyCoveredQuota: 1000}, upstream[0], "the supplier's own charge stays")
	assert.Equal(t, model.OpsUpstream{ChannelId: 2, CostStatus: opsCostStatusOK, CostSource: opsCostSourceSupply, CostQuota: 50, SupplyCostQuota: 50, SupplyCoveredQuota: 70}, upstream[1])
	assert.Equal(t, model.OpsUpstream{ChannelId: 3, CostStatus: opsCostStatusOK, CostSource: opsCostSourceSupply, CostQuota: 30, SupplyCostQuota: 30, SupplyCoveredQuota: 40}, upstream[2])
	assert.Equal(t, model.OpsUpstream{ChannelId: 4, CostStatus: opsCostStatusNoToken}, upstream[3], "a channel without supply prices keeps its state")
}

// supplierWithLogs serves a USD supplier whose channel key is token 12, now
// named "new-name", and the given consume and refund log pages.
func supplierWithLogs(t *testing.T, tokenItems string, consume string, refund string) string {
	t.Helper()
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/status":
			_, _ = w.Write([]byte(`{"success":true,"data":{"quota_display_type":"USD","usd_exchange_rate":7,"quota_per_unit":500000}}`))
		case "/api/token/search":
			assert.Equal(t, "key-1", r.URL.Query().Get("token"))
			_, _ = w.Write([]byte(`{"success":true,"data":{"items":` + tokenItems + `}}`))
		case "/api/log/self":
			assert.Empty(t, r.URL.Query().Get("token_name"), "the logs are not searched by a name the token may no longer have")
			items := consume
			if r.URL.Query().Get("type") == "6" {
				items = refund
			}
			_, _ = w.Write([]byte(`{"success":true,"data":{"items":` + items + `,"total":-1}}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	t.Cleanup(upstream.Close)
	return upstream.URL
}

func createSupplierCostChannel(t *testing.T, baseURL string) {
	t.Helper()
	require.NoError(t, model.DB.Create(&model.Channel{
		Id: 1, Type: 1, Key: "sk-key-1", Status: common.ChannelStatusEnabled, Name: "supplier",
		Group: "default", Models: "video", BaseURL: &baseURL, CreatedTime: 1,
	}).Error)
}

func TestSupplierChargesCountsARenamedTokenByItsId(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	service.InitHttpClient()
	baseURL := supplierWithLogs(t,
		`[{"id":12,"name":"new-name"}]`,
		`[{"quota":1000,"token_id":12,"token_name":"old-name"},{"quota":500,"token_id":12,"token_name":"new-name"},{"quota":7000,"token_id":24,"token_name":"other"}]`,
		`[{"quota":300,"token_id":12,"token_name":"old-name"}]`,
	)
	createSupplierCostChannel(t, baseURL)

	quota, err := supplierCharges(context.Background(), 1, "supplier-token", 1, 100)

	require.NoError(t, err)
	assert.Equal(t, int64(1200), quota, "1000 + 500 charged to token 12 under either name, less its 300 refund; token 24 is another key")
}

func TestSupplierChargesMatchesTheNameWhenTheSupplierReportsNoTokenIds(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	service.InitHttpClient()
	baseURL := supplierWithLogs(t,
		`[{"name":"new-name"}]`,
		`[{"quota":400,"token_name":"new-name"},{"quota":900,"token_name":"other"}]`,
		`[]`,
	)
	createSupplierCostChannel(t, baseURL)

	quota, err := supplierCharges(context.Background(), 1, "supplier-token", 1, 100)

	require.NoError(t, err)
	assert.Equal(t, int64(400), quota)
}

func TestWithdrawnOptionsFollowTheSupplierPrice(t *testing.T) {
	schema := map[string]jsplugin.UsageFieldSchema{
		"resolution":  {Enum: []string{"480p", "720p", "1080p"}},
		"video_input": {Enum: []string{"none", "video"}},
		"seconds":     {Type: "number"},
	}
	three := `u("resolution") == "1080p" ? tier("1080p", u("seconds") * 3) : u("resolution") == "720p" ? tier("720p", u("seconds") * 2) : tier("480p", u("seconds") * 1)`
	two := `u("resolution") == "720p" ? tier("720p", u("seconds") * 2) : tier("480p", u("seconds") * 1)`
	cases := []struct {
		name             string
		withdrawn        map[string][]string
		previous, latest string
		want             map[string][]string
	}{
		{"a tier the supplier dropped is withdrawn", nil, three, two, map[string][]string{"resolution": {"1080p"}}},
		{"an earlier withdrawal stays while the price still lacks it", map[string][]string{"resolution": {"1080p"}}, two, two, map[string][]string{"resolution": {"1080p"}}},
		{"a tier the supplier prices again is sold again", map[string][]string{"resolution": {"1080p"}}, two, three, map[string][]string{}},
		{"a single price withdraws every option its label leaves out", nil, `tier("480p", u("videos") * 3)`, `tier("480p", u("videos") * 3)`, map[string][]string{"resolution": {"720p", "1080p"}}},
		{"a value no tier ever named is left alone", nil,
			`u("video_input") == "video" ? tier("480p·video", u("seconds") * 2) : tier("480p", u("seconds") * 1)`,
			`u("video_input") == "video" ? tier("480p·video", u("seconds") * 3) : tier("480p", u("seconds") * 1)`,
			map[string][]string{}},
		{"a price that no longer tells the field apart sells it whole", map[string][]string{"resolution": {"1080p"}}, two, `tier("default", u("seconds") * 1)`, map[string][]string{}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			assert.Equal(t, tc.want, withdrawnOptionsAfter(schema, tc.withdrawn, tc.previous, tc.latest))
		})
	}
}

func TestAdoptServedLinesStartsNewLinesFromTheirLatestPrice(t *testing.T) {
	snapshot := upstreamPriceSnapshot{
		LatestTime: 2,
		Baseline:   map[string]map[string]any{"handled": {"model_price": 0.3}},
		Latest: map[string]map[string]any{
			"handled":  {"model_price": 0.4},
			"new-line": {"model_price": 0.5},
			"pending":  {"model_price": 0.6},
		},
	}
	channel := upstreamPriceChannel{ID: 1, models: []string{"handled", " new-line"}, pendingModels: []string{"pending"}}

	snapshot.adoptServedLines(channel.models)

	assert.Equal(t, map[string]any{"model_price": 0.5}, snapshot.Baseline["new-line"], "a line set up outside the review starts from its latest price")
	assert.Equal(t, map[string]any{"model_price": 0.3}, snapshot.Baseline["handled"], "a handled price is never replaced")
	assert.NotContains(t, snapshot.Baseline, "pending", "a model only listed upstream still waits for review")
	kinds := map[string]string{}
	for _, change := range snapshotChanges(channel, snapshot) {
		kinds[change.ModelName] = change.Kind
	}
	assert.Equal(t, map[string]string{"handled": "changed", "pending": "added"}, kinds)

	snapshot.Latest["new-line"]["model_price"] = 0.7
	assert.Equal(t, 0.5, snapshot.Baseline["new-line"]["model_price"], "the adopted row is a copy")
}

func TestUpstreamPriceCheckKeepsSalePricesWhenCostsFallAndListsRises(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	service.InitHttpClient()
	require.NoError(t, model.DB.AutoMigrate(&model.TaskPlugin{}))
	source := strings.NewReplacer(`"token-video"`, `"second-video"`, `tokens: {type: "number", unit: "token", description: "Billing token unit price"}`, `seconds: {type: "number", unit: "second", description: "Video generation unit price"}`, `tokens: 100000`, `seconds: 5`).Replace(tokenVideoPluginSource)
	require.NoError(t, model.SaveTaskPlugin(&model.TaskPlugin{Key: "second-video", APIVersion: 1, Version: "1.0.0", Source: model.LongText(source), SourceHash: "second-video-1", Enabled: true}))
	require.NoError(t, model.ActivateTaskPlugin("second-video", "1.0.0"))
	require.NoError(t, syncTaskPluginsOnce())
	t.Cleanup(func() { jsplugin.DefaultRegistry.Unregister("second-video") })
	videoPrice, imagePrice, videoTier := "0.1", "0.3", "720p"
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/status":
			_, _ = w.Write([]byte(`{"success":true,"data":{"quota_display_type":"USD"}}`))
		case "/api/token/search":
			_, _ = w.Write([]byte(`{"success":true,"data":{"items":[{"group":"default"}]}}`))
		default:
			_, _ = w.Write([]byte(`{"success":true,"group_ratio":{"default":1},"data":[
				{"model_name":"video","billing_mode":"tiered_expr","billing_expr":"tier(\"` + videoTier + `\", u(\"seconds\") * ` + videoPrice + `)"},
				{"model_name":"image","quota_type":1,"model_price":` + imagePrice + `}]}`))
		}
	}))
	t.Cleanup(upstream.Close)
	baseURL := upstream.URL
	require.NoError(t, model.DB.Create(&model.Channel{Id: 1, Type: 1, Key: "k1", Status: common.ChannelStatusEnabled, Name: "supplier", Group: "default", Models: "video,image", BaseURL: &baseURL}).Error)
	require.NoError(t, writeOnboardingOption(onboardingPricingTokenOption, map[string]string{"1": "t1"}))
	pricing := func(name string) model.PricingValues {
		t.Helper()
		snapshot, err := model.GetModelPricingSnapshot([]string{name})
		require.NoError(t, err)
		return snapshot.Entries[0].Configured
	}
	unitPrice := func() float64 {
		t.Helper()
		prices, err := billingexpr.TierTermPrices(pricing("video")["billing_setting.billing_expr"].(string))
		require.NoError(t, err)
		return prices["720p"]["seconds"].InexactFloat64()
	}
	factor := markupPriceFactor().InexactFloat64()

	// The first check prices both models at the supplier's price; the video
	// then sells 0.05 a second above it.
	_, err := checkUpstreamPrices(context.Background())
	require.NoError(t, err)
	recorder := httptest.NewRecorder()
	markupContext, _ := gin.CreateTestContext(recorder)
	markupContext.Request = httptest.NewRequest(http.MethodPut, "/", strings.NewReader(`{"model_name":"video","tiers":{"720p":{"field":"seconds","per_second":0.05}}}`))
	SetOnboardingPriceMarkup(markupContext)
	require.Contains(t, recorder.Body.String(), `"success":true`)
	videoSale := unitPrice()
	require.InDelta(t, 0.1+0.05/factor, videoSale, 1e-9)

	videoPrice, imagePrice = "0.08", "0.2"
	result, err := checkUpstreamPrices(context.Background())
	require.NoError(t, err)

	assert.Equal(t, []string{"image (supplier)", "video (supplier)"}, result.Lowered)
	assert.InDelta(t, videoSale, unitPrice(), 1e-9, "customers pay what they paid")
	markups := readOnboardingOption[map[string]onboardingMarkup](onboardingMarkupOption)
	assert.Equal(t, `tier("720p", u("seconds") * 0.08)`, markups["video"].BaseExpr, "the cost is the supplier's new price")
	assert.InDelta(t, 0.05+0.02*factor, markups["video"].Tiers["720p"].PerSecond, 1e-9)
	assert.InDelta(t, 0.3, pricing("image")["ModelPrice"], 1e-9)
	assert.InDelta(t, 0.2, markups["image"].BasePrice, 1e-9)
	assert.InDelta(t, 0.1*factor, markups["image"].PerRequest, 1e-9)
	assert.Zero(t, result.Rises)

	videoPrice = "0.09"
	result, err = checkUpstreamPrices(context.Background())
	require.NoError(t, err)

	assert.Empty(t, result.Lowered)
	assert.Equal(t, 1, result.Rises)
	assert.InDelta(t, videoSale, unitPrice(), 1e-9, "a rise changes nothing by itself")
	recorder = httptest.NewRecorder()
	risesContext, _ := gin.CreateTestContext(recorder)
	risesContext.Request = httptest.NewRequest(http.MethodGet, "/", nil)
	GetUpstreamCostRises(risesContext)
	var response struct {
		Data struct {
			Rises  []upstreamCostRise `json:"rises"`
			Models []string           `json:"models"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
	assert.Equal(t, []string{"video"}, response.Data.Models)
	require.Len(t, response.Data.Rises, 1)
	assert.InDelta(t, 0.125, response.Data.Rises[0].MaxRise, 1e-9)

	// A mix of a fall and a rise waits for review too.
	imagePrice = "0.25"
	videoPrice = "0.07"
	result, err = checkUpstreamPrices(context.Background())
	require.NoError(t, err)
	assert.Equal(t, []string{"video (supplier)"}, result.Lowered, "a fall below the handled price is handled even after a rise")
	assert.Equal(t, 1, result.Rises)
	assert.InDelta(t, videoSale, unitPrice(), 1e-9)

	// A change that is not a plain price move waits for review as well: the
	// badge counts its model, though it is no cost rise.
	videoTier = "1080p"
	_, err = checkUpstreamPrices(context.Background())
	require.NoError(t, err)
	recorder = httptest.NewRecorder()
	changedContext, _ := gin.CreateTestContext(recorder)
	changedContext.Request = httptest.NewRequest(http.MethodGet, "/", nil)
	GetUpstreamCostRises(changedContext)
	response.Data.Rises, response.Data.Models = nil, nil
	require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
	assert.Equal(t, []string{"image", "video"}, response.Data.Models)
	require.Len(t, response.Data.Rises, 1)
	assert.Equal(t, "image", response.Data.Rises[0].ModelName)
	assert.InDelta(t, videoSale, unitPrice(), 1e-9, "nothing is changed for it")
	videoTier = "720p"

	// Nobody pays the wallet price of a model sold for video cards alone, so
	// it follows a rise by itself and nothing waits for review.
	cardSetting := operation_setting.GetVideoCardSetting()
	previousCards := *cardSetting
	t.Cleanup(func() { *cardSetting = previousCards })
	*cardSetting = operation_setting.VideoCardSetting{Enabled: true,
		Pool: map[string]operation_setting.VideoCardPoolModel{"video": {Cards: 1, TestersOnly: true}}}
	videoPrice = "0.09"
	result, err = checkUpstreamPrices(context.Background())
	require.NoError(t, err)
	assert.Equal(t, 1, result.Rises, "only the image still waits")
	assert.InDelta(t, videoSale+0.02, unitPrice(), 1e-9, "the price is the new cost plus the same markup")
	assert.Equal(t, `tier("720p", u("seconds") * 0.09)`, readOnboardingOption[map[string]onboardingMarkup](onboardingMarkupOption)["video"].BaseExpr)
	report, err := upstreamPriceReport(result.Rows)
	require.NoError(t, err)
	assert.Equal(t, []string{"video"}, report["card_models"])
	for _, rise := range report["cost_rises"].([]upstreamCostRise) {
		assert.NotEqual(t, "video", rise.ModelName)
	}
}

func TestUpstreamPriceCheckListsServingLinesGoneFromTheSupplierList(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	service.InitHttpClient()
	list := `{"model_name":"video","quota_type":1,"model_price":0.4},{"model_name":"image","quota_type":1,"model_price":0.2}`
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/status":
			_, _ = w.Write([]byte(`{"success":true,"data":{"quota_display_type":"USD"}}`))
		case "/api/token/search":
			_, _ = w.Write([]byte(`{"success":true,"data":{"items":[{"group":"default"}]}}`))
		default:
			_, _ = w.Write([]byte(`{"success":true,"group_ratio":{"default":1},"data":[` + list + `]}`))
		}
	}))
	t.Cleanup(upstream.Close)
	baseURL := upstream.URL
	require.NoError(t, model.DB.Create(&model.Channel{Id: 1, Type: 1, Key: "k1", Status: common.ChannelStatusEnabled, Name: "supplier", Group: "default", Models: "video,image", BaseURL: &baseURL}).Error)
	require.NoError(t, writeOnboardingOption(onboardingPricingTokenOption, map[string]string{"1": "t1"}))
	_, err := checkUpstreamPrices(context.Background())
	require.NoError(t, err)

	list = `{"model_name":"video","quota_type":1,"model_price":0.4}`
	result, err := checkUpstreamPrices(context.Background())
	require.NoError(t, err)

	assert.Equal(t, 1, result.Gone)
	recorder := httptest.NewRecorder()
	goneContext, _ := gin.CreateTestContext(recorder)
	goneContext.Request = httptest.NewRequest(http.MethodGet, "/", nil)
	GetUpstreamCostRises(goneContext)
	var response struct {
		Data struct {
			Gone   []upstreamGoneLine `json:"gone"`
			Models []string           `json:"models"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
	assert.Equal(t, []string{"image"}, response.Data.Models, "the admin badge counts the gone model")
	assert.Equal(t, []upstreamGoneLine{{ModelName: "image", ChannelID: 1, ChannelName: "supplier"}}, response.Data.Gone)

	// An empty list reads as broken, not as every model taken down.
	list = ``
	result, err = checkUpstreamPrices(context.Background())
	require.NoError(t, err)
	assert.Zero(t, result.Gone)
}

func TestGoneLinesOfVideoCardModelsAreHandledByTheCheck(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	require.NoError(t, i18n.Init())
	cardSetting := operation_setting.GetVideoCardSetting()
	previousCards := *cardSetting
	t.Cleanup(func() { *cardSetting = previousCards })
	*cardSetting = operation_setting.VideoCardSetting{Enabled: true, Pool: map[string]operation_setting.VideoCardPoolModel{
		"two-card": {Cards: 1}, "one-card": {Cards: 1},
	}}
	for _, name := range []string{"one-card", "standard"} {
		require.NoError(t, (&model.Model{ModelName: name, Status: model.ModelStatusEnabled}).Insert())
	}
	status := func(name string) int {
		t.Helper()
		var meta model.Model
		require.NoError(t, model.DB.Where("model_name = ?", name).First(&meta).Error)
		return meta.Status
	}
	off := func(name string, channelID int) bool {
		return slices.ContainsFunc(model.GetModelRoutes()[name].Lines, func(line model.ModelRouteLine) bool { return line.ChannelID == channelID && line.Off })
	}
	priced := model.PricingValues{"ModelPrice": 0.1}
	lines := map[string][]upstreamModelLine{
		"two-card": {{ChannelID: 1, ChannelName: "A", Serving: true, Gone: true}, {ChannelID: 2, ChannelName: "B", Serving: true, Latest: priced}},
		"one-card": {{ChannelID: 1, ChannelName: "A", Serving: true, Gone: true}},
		"standard": {{ChannelID: 1, ChannelName: "A", Serving: true, Gone: true}},
	}
	snapshots := map[string]upstreamPriceSnapshot{"1": {Latest: map[string]map[string]any{"other": priced}}}

	gone := handleGoneCardLines(upstreamGoneLines(lines, snapshots), lines)

	require.Len(t, gone, 3)
	assert.Equal(t, []string{goneModelUnavailable, "", goneLinePaused}, []string{gone[0].Auto, gone[1].Auto, gone[2].Auto})
	assert.True(t, off("two-card", 1), "the gone line takes no more requests")
	assert.Equal(t, model.ModelStatusUnavailable, status("one-card"))
	assert.Equal(t, model.ModelStatusEnabled, status("standard"), "a standard model waits for review")
	message, urgent, _ := upstreamGoneNotice(gone, nil)
	assert.True(t, urgent)
	assert.Contains(t, message, "two-card（A）：视频卡模型，已自动暂停这条线路，还有 1 条线路在供货")
	assert.Contains(t, message, "one-card（A）：视频卡模型的唯一线路，已自动标为暂不可用")
	assert.Contains(t, message, "standard（A）：唯一线路，客户请求会失败")
	waiting := upstreamGoneLines(lines, snapshots)
	assert.NotContains(t, waiting, upstreamGoneLine{ModelName: "two-card", ChannelID: 1, ChannelName: "A", OtherLines: 1}, "a paused line is handled")
	assert.Len(t, waiting, 2)

	// The supplier lists the model again: the line opens by itself.
	lines["two-card"][0].Gone, lines["two-card"][0].Latest = false, priced
	handleGoneCardLines(upstreamGoneLines(lines, snapshots), lines)
	assert.False(t, off("two-card", 1))
	assert.Empty(t, readOnboardingOption[map[string]string](onboardingCardLinesPausedOption))
}

func TestUpstreamGoneNoticeAnnouncesEachLineOnce(t *testing.T) {
	require.NoError(t, i18n.Init())
	gone := []upstreamGoneLine{
		{ModelName: "image", ChannelID: 1, ChannelName: "A"},
		{ModelName: "video", ChannelID: 2, ChannelName: "B", OtherLines: 1},
	}

	message, urgent, notified := upstreamGoneNotice(gone, nil)
	assert.True(t, urgent, "image lost its only line")
	assert.Contains(t, message, "2 条线路")
	assert.Contains(t, message, "image（A）：唯一线路，客户请求会失败")
	assert.Contains(t, message, "video（B）：还有 1 条线路在供货")

	message, _, again := upstreamGoneNotice(gone, notified)
	assert.Empty(t, message, "lines already announced stay quiet")
	assert.Equal(t, notified, again)

	// A handled line leaves the record, so a later drop is announced again.
	_, _, notified = upstreamGoneNotice(gone[1:], notified)
	message, _, _ = upstreamGoneNotice(gone, notified)
	assert.Contains(t, message, "1 条线路")
	assert.Contains(t, message, "image（A）")
	assert.NotContains(t, message, "video")

	// Lines that still have a backup only go into the run digest.
	message, urgent, _ = upstreamGoneNotice(gone[1:], nil)
	assert.False(t, urgent)
	assert.Contains(t, message, "video（B）：还有 1 条线路在供货")
}

func TestPausedMaxforaiLineResumesWhenTheSiteReportsTheModelHealthy(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	service.InitHttpClient()
	t.Cleanup(func() { _ = model.LoadModelRoutes("") })
	health := "unavailable"
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "Bearer channel-key", r.Header.Get("Authorization"), "health is read with the channel key")
		_, _ = w.Write([]byte(`{"object":"list","currency":"CNY","data":[
			{"model":"XK-kling","pricing":{"status":"ready"},"health":{"status":"` + health + `"}},
			{"model":"官转-wan","pricing":{"status":"ready"},"health":{"status":"available"}}
		]}`))
	}))
	t.Cleanup(upstream.Close)
	require.NoError(t, model.DB.AutoMigrate(&model.TaskPlugin{}))
	require.NoError(t, model.SaveTaskPlugin(&model.TaskPlugin{Key: "maxforai", APIVersion: 1, Version: "1.0.0", Source: maxforaiTestPluginSource, SourceHash: "maxforai-1", Enabled: true}))
	require.NoError(t, model.ActivateTaskPlugin("maxforai", "1.0.0"))
	require.NoError(t, syncTaskPluginsOnce())
	t.Cleanup(func() { jsplugin.DefaultRegistry.Unregister("maxforai") })
	baseURL := upstream.URL
	setting := `{"task_plugin_key":"maxforai"}`
	require.NoError(t, model.DB.Create(&model.Channel{
		Id: 1, Type: constant.ChannelTypeTaskPlugin, Key: "channel-key", Status: common.ChannelStatusEnabled, Name: "MF",
		Group: "default", Models: "kling-MF,wan-MF", BaseURL: &baseURL, Setting: &setting,
	}).Error)
	require.NoError(t, model.DB.Create(&model.Channel{
		Id: 2, Type: 1, Key: "k", Status: common.ChannelStatusEnabled, Name: "other", Group: "default", Models: "kling-MF",
	}).Error)
	pause := func(body string) bool {
		t.Helper()
		recorder := httptest.NewRecorder()
		context, _ := gin.CreateTestContext(recorder)
		context.Request = httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body))
		PauseModelLine(context)
		var response struct {
			Success bool `json:"success"`
		}
		require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
		return response.Success
	}
	line := func(name string, channelID int) model.ModelRouteLine {
		for _, line := range model.GetModelRoutes()[name].Lines {
			if line.ChannelID == channelID {
				return line
			}
		}
		return model.ModelRouteLine{ChannelID: channelID}
	}

	assert.False(t, pause(`{"model_name":"kling-MF","channel_id":2,"paused":true,"resume_when_healthy":true}`), "a supplier that reports no health cannot resume a line by itself")
	require.True(t, pause(`{"model_name":"kling-MF","channel_id":1,"paused":true,"resume_when_healthy":true}`))
	require.True(t, pause(`{"model_name":"wan-MF","channel_id":1,"paused":true}`))
	assert.True(t, lineResumeHandler{}.Enabled(), "the check runs while a line waits for its supplier")

	resumed, err := resumeHealthyLines(context.Background())
	require.NoError(t, err)
	assert.Empty(t, resumed)
	assert.Equal(t, model.ModelRouteLine{ChannelID: 1, Off: true, ResumeWhenHealthy: true}, line("kling-MF", 1), "an unavailable model keeps its line paused")
	assert.Equal(t, model.ModelRouteLine{ChannelID: 1, Off: true}, line("wan-MF", 1), "a line paused by hand stays paused however healthy its model is")

	health = "available"
	resumed, err = resumeHealthyLines(context.Background())
	require.NoError(t, err)
	assert.Equal(t, []string{"kling-MF · MF（渠道 1）· 上游 XK-kling"}, resumed)
	assert.Equal(t, model.ModelRouteLine{ChannelID: 1}, line("kling-MF", 1), "the line serves again and forgets the mark")
	assert.False(t, lineResumeHandler{}.Enabled(), "nothing left to wait for")
}

func TestUpstreamPromptLimitsTakeTheLowestServingLine(t *testing.T) {
	limit := func(value float64) map[string]any { return map[string]any{upstreamPromptLimitField: value} }
	rows := []upstreamPriceChannel{
		{ID: 1, models: []string{"lower", "higher", "partly-stated", "same", "broken"}},
		{ID: 2, models: []string{"lower", "higher", "partly-stated"}, pendingModels: []string{"same"}},
	}
	snapshots := map[string]upstreamPriceSnapshot{
		"1": {Latest: map[string]map[string]any{
			"lower": limit(9000), "higher": limit(20000), "partly-stated": limit(20000), "same": limit(5000), "broken": limit(1),
		}},
		"2": {Latest: map[string]map[string]any{
			"lower": limit(3000), "higher": limit(8000), "partly-stated": {}, "same": limit(1000),
		}},
	}

	tightened, raised := upstreamPromptLimits(rows, snapshots)

	assert.Equal(t, map[string]int{"lower": 3000}, tightened, "one lower serving line is enough; a line that does not serve the model and a broken limit are ignored")
	assert.Equal(t, map[string]int{"higher": 8000}, raised, "a raise needs every serving line to state a higher limit")
}

func TestSupplierFlatPriceReadsOnTheTiersTheMarkupWasBuiltOn(t *testing.T) {
	expr := func(expression string) model.PricingValues {
		return model.PricingValues{"billing_setting.billing_mode": "tiered_expr", "billing_setting.billing_expr": expression}
	}
	perResolution := `u("resolution") == "1K" ? tier("1K", u("image_count") * 0.34 / 6.8) : u("resolution") == "2K" ? tier("2K", u("image_count") * 0.34 / 6.8) : tier("4K", u("image_count") * 0.34 / 6.8)`
	supplierDefault := func(price string) string { return `tier("default", u("image_count") * ` + price + `)` }
	supplierPerSize := func(price string) string {
		return `u("resolution") == "1K" ? tier("1K", u("image_count") * ` + price + `) : tier("2K", u("image_count") * ` + price + `)`
	}
	cases := []struct {
		name            string
		base            string
		handled, latest string
		// wantTiers is empty when the draft stays on the supplier's tiers.
		wantTiers []string
		wantPrice float64
	}{
		{"one supplier price under per-resolution tiers", perResolution, supplierDefault("0.05"), supplierDefault("0.0450000000000000025"), []string{"1K", "2K", "4K"}, 0.045},
		{"per-size supplier tiers under one local tier", `tier("base", u("image_count") * 0.022222222222)`, supplierPerSize("0.02222222222222222"), supplierPerSize("0.02"), []string{"base"}, 0.02},
		{"a rise reads the same way", perResolution, supplierDefault("0.05"), supplierDefault("0.06"), []string{"1K", "2K", "4K"}, 0.06},
		{"the base is not the handled price", perResolution, supplierDefault("0.04"), supplierDefault("0.03"), nil, 0},
		{"the supplier renamed its tiers", `tier("base", u("image_count") * 0.02)`, supplierDefault("0.02"), supplierPerSize("0.015"), nil, 0},
		{"local tiers at different prices", `u("resolution") == "1K" ? tier("1K", u("image_count") * 0.02) : tier("2K", u("image_count") * 0.03)`, supplierDefault("0.02"), supplierDefault("0.015"), nil, 0},
		{"a shared tier name is compared as it is", `tier("1K", u("image_count") * 0.02)`, supplierPerSize("0.02"), supplierPerSize("0.015"), nil, 0},
		{"two resolutions are not one price", `tier("1080p", u("image_count") * 0.02)`, supplierPerSize("0.02"), supplierPerSize("0.015"), nil, 0},
		{"another usage field", `tier("base", u("videos") * 0.02)`, supplierPerSize("0.02"), supplierPerSize("0.015"), nil, 0},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			markup := onboardingMarkup{BaseExpr: tc.base}
			handled, latest := expr(tc.handled), expr(tc.latest)

			got := supplierPriceOnMarkupTiers(markup, handled, latest)

			if tc.wantTiers == nil {
				assert.Equal(t, latest, got)
				return
			}
			assert.Equal(t, expr(tc.base), supplierPriceOnMarkupTiers(markup, handled, handled), "the handled price is the base as written")
			prices, err := billingexpr.TierTermPrices(got["billing_setting.billing_expr"].(string))
			require.NoError(t, err)
			assert.Equal(t, tc.wantTiers, slices.Sorted(maps.Keys(prices)))
			for _, tier := range tc.wantTiers {
				assert.InDelta(t, tc.wantPrice, prices[tier]["image_count"].InexactFloat64(), 1e-11, tier)
			}
			_, _, _, sameShape := upstreamCostMove(expr(tc.base), got)
			assert.True(t, sameShape, "only the amounts moved")
			assert.Equal(t, tc.latest, latest["billing_setting.billing_expr"], "the supplier draft is not rewritten in place")
		})
	}
}

func TestSupplierBaseRatioMovesAHandPricedModelWithItsBase(t *testing.T) {
	expr := func(expression string) model.PricingValues {
		return model.PricingValues{"billing_setting.billing_mode": "tiered_expr", "billing_setting.billing_expr": expression}
	}
	byQuality := `u("quality") == "standard" ? tier("standard", u("image_count") * 0.24 / 6.8) : tier("premium", u("image_count") * 0.48 / 6.8)`
	base := func(tier, price string) string { return `tier("` + tier + `", u("image_count") * ` + price + `)` }
	cases := []struct {
		name            string
		charged         string
		handled, latest string
		want            float64 // 0 when the model does not follow a base
	}{
		{"the base fell by a tenth", byQuality, base("default", "0.02"), base("default", "0.018"), 0.9},
		{"the base rose", byQuality, base("base", "0.02"), base("base", "0.025"), 1.25},
		{"an unchanged base", byQuality, base("default", "0.02"), base("default", "0.02"), 1},
		{"a single charged tier is the supplier price itself", base("request", "0.02"), base("default", "0.02"), base("default", "0.018"), 0},
		{"the supplier tier is an option, not a base", byQuality, base("1K", "0.02"), base("1K", "0.018"), 0},
		{"the supplier renamed its tier", byQuality, base("default", "0.02"), base("base", "0.018"), 0},
		{"the supplier prices several tiers", byQuality, base("default", "0.02"), `u("resolution") == "1K" ? tier("1K", u("image_count") * 0.018) : tier("2K", u("image_count") * 0.03)`, 0},
		{"a charged tier named like the base", `u("quality") == "standard" ? tier("default", u("image_count") * 0.24) : tier("premium", u("image_count") * 0.48)`, base("default", "0.02"), base("default", "0.018"), 0},
		{"another usage field", `u("quality") == "standard" ? tier("standard", u("videos") * 0.24) : tier("premium", u("videos") * 0.48)`, base("default", "0.02"), base("default", "0.018"), 0},
		{"a base that was free", byQuality, base("default", "0"), base("default", "0.018"), 0},
		{"never handled", byQuality, "", base("default", "0.018"), 0},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			ratio, ok := supplierBaseRatio(expr(tc.charged), expr(tc.handled), expr(tc.latest))

			assert.Equal(t, tc.want != 0, ok)
			assert.InDelta(t, tc.want, ratio.InexactFloat64(), 1e-12)
		})
	}

	// Applying the supplier price moves every tier by the ratio and keeps
	// the expression as it was written.
	ratio, ok := supplierBaseRatio(expr(byQuality), expr(base("default", "0.02")), expr(base("default", "0.018")))
	require.True(t, ok)
	scaled, err := billingexpr.ScalePrices(byQuality, ratio)
	require.NoError(t, err)
	assert.Equal(t, `u("quality") == "standard" ? tier("standard", u("image_count") * 0.216 / 6.8) : tier("premium", u("image_count") * 0.432 / 6.8)`, scaled)
}
