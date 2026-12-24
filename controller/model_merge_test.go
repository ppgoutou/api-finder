package controller

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func mergeTestPluginSource(key, name, version, models, usage string) string {
	return fmt.Sprintf(`
export const meta = {
	apiVersion: 1,
	key: %q,
	name: %q,
	version: %q,
	author: {name: "Test"},
	models: %s,
	fetchMode: "per_task",
	usageSchema: %s,
};
export function buildSubmitRequest() { return {}; }
export function parseSubmitResponse() { return {}; }
export function buildQueryRequest() { return {}; }
export function parseTaskResult() { return {}; }
`, key, name, version, models, usage)
}

// TestMergeModelsPutsOneNameOnEverySupplierLine merges two supplier models
// into one name: the name goes on a line only once the line's plugin
// declares it, takes one source's price and metadata, hides the sources, and
// a split puts everything back.
func TestMergeModelsPutsOneNameOnEverySupplierLine(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	require.NoError(t, model.DB.AutoMigrate(&model.TaskPlugin{}))
	const perVideo = `{videos: {type: "number", unit: "count", description: "Videos"}}`
	const perSecond = `{seconds: {type: "number", unit: "second", description: "Seconds"}}`
	install := func(key, name, version, models, usage string) {
		t.Helper()
		require.NoError(t, model.SaveTaskPlugin(&model.TaskPlugin{Key: key, APIVersion: 1, Version: version,
			Source: model.LongText(mergeTestPluginSource(key, name, version, models, usage)), SourceHash: key + version, Enabled: true}))
		require.NoError(t, model.ActivateTaskPlugin(key, version))
		require.NoError(t, syncTaskPluginsOnce())
	}
	install("north", "North", "1.0.0", `["clip-N"]`, perVideo)
	install("south", "South", "1.0.0", `["clip-S"]`, perVideo)
	t.Cleanup(func() {
		jsplugin.DefaultRegistry.Unregister("north")
		jsplugin.DefaultRegistry.Unregister("south")
	})
	for i, key := range []string{"north", "south"} {
		setting := `{"task_plugin_key":"` + key + `"}`
		served := "clip-N"
		if key == "south" {
			served = "clip-S,other"
		}
		priority := int64(10 - i)
		channel := &model.Channel{Id: i + 1, Type: constant.ChannelTypeTaskPlugin, Key: "k", Status: common.ChannelStatusEnabled,
			Name: key, Group: "default", Models: served, Setting: &setting, Priority: &priority}
		require.NoError(t, model.DB.Create(channel).Error)
		require.NoError(t, channel.AddAbilities(nil))
	}
	for _, metadata := range []*model.Model{
		{ModelName: "clip-N", DisplayName: "Clip", Description: "Makes clips", Tags: "video", Status: model.ModelStatusEnabled},
		{ModelName: "clip-S", DisplayName: "Clip South", Status: model.ModelStatusEnabled},
	} {
		require.NoError(t, metadata.Insert())
	}
	const price = `tier("default", u("videos") * 2)`
	snapshot, err := model.GetModelPricingSnapshot([]string{"clip-N"})
	require.NoError(t, err)
	require.NoError(t, model.UpdateModelPricing([]model.ModelPricingChange{{ModelName: "clip-N", ExpectedVersion: snapshot.EmptyVersion,
		Pricing: model.PricingValues{"billing_setting.billing_mode": "tiered_expr", "billing_setting.billing_expr": price}}}))
	require.NoError(t, writeOnboardingOption(onboardingMarkupOption, map[string]onboardingMarkup{
		"clip-N": {BaseExpr: `tier("default", u("videos") * 1.5)`, Tiers: map[string]tierMarkup{"default": {Field: "videos", PerSecond: 0.5}}, ChannelID: 1},
	}))
	require.NoError(t, model.UpdateOption(pricingCategoriesOptionKey,
		`[{"id":"clips","name":"Clips","description":"","models":["clip-S","clip-N"],"badges":{"clip-N":["hot"]}}]`))

	call := func(handler gin.HandlerFunc, body string, into any) (int, bool) {
		t.Helper()
		recorder := httptest.NewRecorder()
		context, _ := gin.CreateTestContext(recorder)
		context.Request = httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body))
		handler(context)
		var response struct {
			Success bool `json:"success"`
			Data    any  `json:"data"`
		}
		require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
		if into != nil && response.Success {
			encoded, err := common.Marshal(response.Data)
			require.NoError(t, err)
			require.NoError(t, common.Unmarshal(encoded, into))
		}
		return recorder.Code, response.Success
	}
	served := func(id int) []string {
		t.Helper()
		channel, err := model.GetChannelById(id, true)
		require.NoError(t, err)
		return channel.GetModels()
	}
	status := func(name string) int {
		t.Helper()
		metadata, err := exactModelMetadata(name)
		require.NoError(t, err)
		require.NotNil(t, metadata, name)
		return metadata.Status
	}
	const request = `{"target":"clip","sources":["clip-N","clip-S"],"price_from":"clip-N","hide_sources":true}`

	var preview modelMergePreview
	_, ok := call(PreviewModelMerge, request, &preview)
	require.True(t, ok)
	assert.Equal(t, []string{"North", "South"}, preview.MissingPlugins, "no plugin declares the name yet")
	require.Len(t, preview.Lines, 2)
	assert.False(t, preview.Lines[0].Ready)
	assert.Equal(t, "plugin", preview.Lines[0].Reason)
	code, ok := call(MergeModels, request, nil)
	assert.Equal(t, http.StatusBadRequest, code)
	assert.False(t, ok, "a name no line can serve is not merged")
	assert.Equal(t, []string{"clip-N"}, served(1))

	_, ok = call(PreviewModelMerge, `{"target":"clip-N","sources":["clip-N"]}`, &preview)
	require.True(t, ok)
	assert.Equal(t, "source", preview.TargetError)

	// North declares the name with the same usage; South bills it by the
	// second, so the per-video price cannot be charged there.
	install("north", "North", "1.1.0", `["clip-N", "clip"]`, perVideo)
	install("south", "South", "1.1.0", `["clip-S", "clip"]`, perSecond)
	_, ok = call(PreviewModelMerge, request, &preview)
	require.True(t, ok)
	assert.Empty(t, preview.MissingPlugins)
	assert.True(t, preview.Lines[0].Ready && preview.Lines[1].Ready)
	assert.Equal(t, []string{"South"}, preview.Sources[0].Misfit)
	assert.False(t, preview.Sources[1].Priced, "a model without a price of its own has none to copy")
	code, ok = call(MergeModels, request, nil)
	assert.Equal(t, http.StatusBadRequest, code)
	assert.False(t, ok, "a price one supplier cannot charge is refused")
	assert.Equal(t, []string{"clip-N"}, served(1), "a refused merge changes nothing")
	_, priced := billing_setting.GetBillingExpr("clip")
	assert.False(t, priced)

	install("south", "South", "1.2.0", `["clip-S", "clip"]`, perVideo)
	var record modelMerge
	_, ok = call(MergeModels, request, &record)
	require.True(t, ok)
	assert.Equal(t, []int{1, 2}, record.Channels)
	assert.Equal(t, []string{"clip-N", "clip-S"}, record.Hidden)
	assert.True(t, record.CreatedMetadata)
	assert.Equal(t, []string{"clip-N", "clip"}, served(1))
	assert.Equal(t, []string{"clip-S", "other", "clip"}, served(2))
	expression, _ := billing_setting.GetBillingExpr("clip")
	assert.Equal(t, price, expression, "the merged name takes the chosen price")
	markups := readOnboardingOption[map[string]onboardingMarkup](onboardingMarkupOption)
	assert.Equal(t, markups["clip-N"], markups["clip"], "and the markup it was built from")
	metadata, err := exactModelMetadata("clip")
	require.NoError(t, err)
	require.NotNil(t, metadata)
	assert.Equal(t, "Clip", metadata.DisplayName)
	assert.Equal(t, "Makes clips", metadata.Description)
	assert.Equal(t, model.ModelStatusDisabled, status("clip-N"), "the old names leave the model square")
	assert.Equal(t, model.ModelStatusDisabled, status("clip-S"))
	categories := readOnboardingOption[[]pricingCategory](pricingCategoriesOptionKey)
	assert.Equal(t, []string{"clip-S", "clip", "clip-N"}, categories[0].Models)
	assert.Equal(t, []string{"hot"}, categories[0].Badges["clip"])
	picked := map[int]bool{}
	for retry := range 2 {
		channel, err := model.GetRandomSatisfiedChannel("default", "clip", retry, nil)
		require.NoError(t, err)
		require.NotNil(t, channel)
		picked[channel.Id] = true
	}
	assert.Len(t, picked, 2, "both suppliers serve the merged name")
	channel, err := model.GetRandomSatisfiedChannel("default", "clip-N", 0, nil)
	require.NoError(t, err)
	require.NotNil(t, channel, "the old name stays callable")
	var merges map[string]modelMerge
	_, ok = call(GetModelMerges, "", &merges)
	require.True(t, ok)
	assert.Contains(t, merges, "clip")

	_, ok = call(SplitModel, `{"target":"clip"}`, nil)
	require.True(t, ok)
	assert.Equal(t, []string{"clip-N"}, served(1))
	assert.Equal(t, []string{"clip-S", "other"}, served(2))
	assert.Equal(t, model.ModelStatusEnabled, status("clip-N"))
	assert.Equal(t, model.ModelStatusEnabled, status("clip-S"))
	metadata, err = exactModelMetadata("clip")
	require.NoError(t, err)
	assert.Nil(t, metadata, "metadata the merge wrote goes with it")
	categories = readOnboardingOption[[]pricingCategory](pricingCategoriesOptionKey)
	assert.Equal(t, []string{"clip-S", "clip-N"}, categories[0].Models)
	assert.Empty(t, readModelMerges())
	code, ok = call(SplitModel, `{"target":"clip"}`, nil)
	assert.Equal(t, http.StatusBadRequest, code)
	assert.False(t, ok)
}

// TestModelListFoldsMergedOldNames lists a merge's hidden old names under
// the merged model when asked to, and on their own whenever the merged model
// is not in the result or an old name was listed again.
func TestModelListFoldsMergedOldNames(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	for _, metadata := range []*model.Model{
		{ModelName: "clip", Status: model.ModelStatusEnabled},
		{ModelName: "clip-N", Status: model.ModelStatusEnabled},
		{ModelName: "clip-S", Status: model.ModelStatusEnabled},
		{ModelName: "other", Status: model.ModelStatusEnabled},
	} {
		require.NoError(t, metadata.Insert())
	}
	// The default tag turns a zero status into 1 on insert.
	require.NoError(t, model.DB.Model(&model.Model{}).Where("model_name = ?", "clip-N").Update("status", model.ModelStatusDisabled).Error)
	require.NoError(t, writeOnboardingOption(modelMergesOption, map[string]modelMerge{
		"clip": {Sources: []string{"clip-N", "clip-S"}, Hidden: []string{"clip-N", "clip-S"}},
	}))

	list := func(handler gin.HandlerFunc, path string) (map[string][]string, int64) {
		t.Helper()
		var response struct {
			Data struct {
				Items []model.Model `json:"items"`
				Total int64         `json:"total"`
			} `json:"data"`
		}
		modelManagementRequest(t, handler, http.MethodGet, path, nil, &response)
		rows := make(map[string][]string, len(response.Data.Items))
		for _, item := range response.Data.Items {
			rows[item.ModelName] = item.MergedFrom
		}
		return rows, response.Data.Total
	}

	rows, total := list(GetAllModelsMeta, "/api/models/?fold_merged=true&p=1&page_size=10")
	assert.Equal(t, map[string][]string{"clip": {"clip-N"}, "clip-S": nil, "other": nil}, rows,
		"the hidden old name folds; the one listed again keeps its row")
	assert.EqualValues(t, 3, total)

	rows, total = list(GetAllModelsMeta, "/api/models/?p=1&page_size=10")
	assert.Len(t, rows, 4, "without the option every name has its own row")
	assert.EqualValues(t, 4, total)

	rows, _ = list(SearchModelsMeta, "/api/models/search?fold_merged=true&keyword=clip-N&p=1&page_size=10")
	assert.Equal(t, map[string][]string{"clip-N": nil}, rows, "a search that leaves the merged model out still finds the old name")

	cards := operation_setting.GetVideoCardSetting()
	previousPool := cards.Pool
	t.Cleanup(func() { cards.Pool = previousPool })
	cards.Pool = map[string]operation_setting.VideoCardPoolModel{"clip": {Cards: 1}}
	rows, total = list(GetAllModelsMeta, "/api/models/?fold_merged=true&video_cards=only&p=1&page_size=10")
	assert.Equal(t, map[string][]string{"clip": {"clip-N"}}, rows)
	assert.EqualValues(t, 1, total)
	rows, total = list(GetAllModelsMeta, "/api/models/?fold_merged=true&video_cards=exclude&p=1&page_size=10")
	assert.Equal(t, map[string][]string{"clip-S": nil, "other": nil}, rows, "an old name folds under a model paid with cards, not into the standard list")
	assert.EqualValues(t, 2, total)
}
