package controller

import (
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/config"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// TestModelRoutesPickChannelsByTheChosenMode saves each route mode for one
// model served by three suppliers and checks the channel every attempt gets,
// with and without the channel memory cache.
func TestModelRoutesPickChannelsByTheChosenMode(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	service.InitHttpClient()
	t.Cleanup(func() {
		_ = model.LoadModelRoutes("")
		_ = model.LoadModelRouteCosts("")
		_ = model.LoadModelRouteCostExprs("")
	})
	supplier := func(price string) string {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			switch r.URL.Path {
			case "/api/status":
				_, _ = w.Write([]byte(`{"success":true,"data":{"quota_display_type":"USD"}}`))
			case "/api/token/search":
				_, _ = w.Write([]byte(`{"success":true,"data":{"items":[{"group":"default"}]}}`))
			default:
				_, _ = w.Write([]byte(`{"success":true,"group_ratio":{"default":1},"data":[
					{"model_name":"video","quota_type":1,"model_price":` + price + `}]}`))
			}
		}))
		t.Cleanup(server.Close)
		return server.URL
	}
	priority := func(value int64) *int64 { return &value }
	urls := []string{supplier("0.5"), supplier("0.2"), supplier("0.3")}
	for i, url := range urls {
		channel := &model.Channel{Id: i + 1, Type: 1, Key: "k", Status: common.ChannelStatusEnabled,
			Name: string(rune('a' + i)), Group: "default", Models: "video", BaseURL: &url, Priority: priority(int64(10 - i))}
		require.NoError(t, model.DB.Create(channel).Error)
		require.NoError(t, channel.AddAbilities(nil))
	}
	// A channel set up for one customer's group: it serves the same model,
	// and another model next to a default-group channel.
	special := &model.Channel{Id: 4, Type: 1, Key: "k", Status: common.ChannelStatusEnabled,
		Name: "special", Group: "special", Models: "video,solo", Priority: priority(99)}
	require.NoError(t, model.DB.Create(special).Error)
	require.NoError(t, special.AddAbilities(nil))
	solo := &model.Channel{Id: 5, Type: 1, Key: "k", Status: common.ChannelStatusEnabled,
		Name: "solo", Group: "default", Models: "solo"}
	require.NoError(t, model.DB.Create(solo).Error)
	require.NoError(t, solo.AddAbilities(nil))
	require.NoError(t, writeOnboardingOption(onboardingPricingTokenOption, map[string]string{"1": "t", "2": "t", "3": "t"}))

	call := func(handler gin.HandlerFunc, method, body string) (bool, any) {
		t.Helper()
		recorder := httptest.NewRecorder()
		context, _ := gin.CreateTestContext(recorder)
		context.Request = httptest.NewRequest(method, "/", strings.NewReader(body))
		handler(context)
		var response struct {
			Success bool `json:"success"`
			Data    any  `json:"data"`
		}
		require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
		return response.Success, response.Data
	}
	ok, _ := call(CheckOnboardingUpstreamPrices, http.MethodPost, "")
	require.True(t, ok)
	assert.Equal(t, map[int]float64{1: 0.5, 2: 0.2, 3: 0.3}, model.GetModelRouteCosts()["video"], "the price check stores each line's cost")

	attempts := func() []int {
		t.Helper()
		picked := make([]int, 0, 3)
		for retry := range 3 {
			channel, err := model.GetRandomSatisfiedChannel("default", "video", retry, nil)
			require.NoError(t, err)
			require.NotNil(t, channel)
			picked = append(picked, channel.Id)
		}
		return picked
	}
	save := func(body string) {
		t.Helper()
		ok, data := call(SetModelRoute, http.MethodPut, body)
		require.True(t, ok, data)
	}

	for _, cached := range []bool{false, true} {
		common.MemoryCacheEnabled = cached
		model.InitChannelCache()

		save(`{"model_name":"video","mode":""}`)
		assert.Equal(t, []int{1, 2, 3}, attempts(), "without a route or results the lines go by channel priority")

		save(`{"model_name":"video","mode":"failover","lines":[{"channel_id":3},{"channel_id":1},{"channel_id":2,"off":true}]}`)
		assert.Equal(t, []int{3, 1, 1}, attempts(), "failover keeps the admin's order and drops an off line")

		save(`{"model_name":"video","mode":"cost","lines":[{"channel_id":1},{"channel_id":3}]}`)
		assert.Equal(t, []int{3, 1, 2}, attempts(), "cost first ranks the listed lines by supply cost; an unlisted line comes after them")

		// Line 1 is the cheapest at 720p and the dearest at 1080p.
		require.NoError(t, model.LoadModelRouteCostExprs(`{"video":{"1":"u(\"resolution\") == \"720p\" ? tier(\"720p\", u(\"videos\") * 0.1) : tier(\"1080p\", u(\"videos\") * 0.9)"}}`))
		request := func(body string) *gin.Context {
			t.Helper()
			context, _ := gin.CreateTestContext(httptest.NewRecorder())
			context.Request = httptest.NewRequest(http.MethodPost, "/v1/video/generations", strings.NewReader(body))
			context.Request.Header.Set("Content-Type", "application/json")
			service.AddRouteUsageFilter(context, "video")
			return context
		}
		first := func(context *gin.Context) int {
			t.Helper()
			channel, err := model.GetRandomSatisfiedChannel("default", "video", 0, service.GetChannelConstraints(context).Filters)
			require.NoError(t, err)
			require.NotNil(t, channel)
			return channel.Id
		}
		assert.Equal(t, 1, first(request(`{"model":"video","resolution":"720P","duration":5}`)), "a line priced by usage is ranked on the request's own resolution")
		assert.Equal(t, 3, first(request(`{"model":"video","resolution":"1080p"}`)), "the same line goes after a cheaper one at a resolution it sells dearer")
		assert.Equal(t, 3, first(request(`not json`)), "without readable usage the reference request's costs decide")
		assert.Equal(t, 3, first(request(`{"model":"video"}`)), "a resolution left out counts as one unit of every field, as the reference cost does")

		refused := request(`{"model":"video","resolution":"720p"}`)
		assert.True(t, service.ExcludeRejectingLine(refused, "default", "video", 1), "another line can still take a request line 1 refused")
		assert.Equal(t, 3, first(refused), "the request moves on to the next line by cost")
		assert.True(t, service.ExcludeRejectingLine(refused, "default", "video", 3))
		assert.Equal(t, 2, first(refused), "then to a line the route does not list")
		assert.False(t, service.ExcludeRejectingLine(refused, "default", "video", 2), "once every line refused it there is nowhere left to try")
		require.NoError(t, model.LoadModelRouteCostExprs(""))

		model.RecordModelRouteOutcome(3, "video", false)
		model.RecordModelRouteOutcome(3, "video", false)
		model.RecordModelRouteOutcome(1, "video", true)
		save(`{"model_name":"video","mode":"success","lines":[{"channel_id":3},{"channel_id":2},{"channel_id":1}]}`)
		assert.Equal(t, []int{1, 2, 3}, attempts(), "success first ranks by recent results; no results sits in the middle")

		save(`{"model_name":"video","mode":"weighted","lines":[{"channel_id":1,"weight":1},{"channel_id":2},{"channel_id":3,"off":true}]}`)
		for range 20 {
			channel, err := model.GetRandomSatisfiedChannel("default", "video", 1, nil)
			require.NoError(t, err)
			assert.Equal(t, 1, channel.Id, "weighted shares one attempt group by weight; a zero weight gets none")
		}
		channel, err := model.GetRandomSatisfiedChannel("special", "video", 0, nil)
		require.NoError(t, err)
		require.NotNil(t, channel)
		assert.Equal(t, 4, channel.Id, "another group keeps its own channel whatever the route says")

		save(`{"model_name":"video","mode":""}`)
		ok, data := call(PauseModelLine, http.MethodPost, `{"model_name":"video","channel_id":1,"paused":true}`)
		require.True(t, ok, data)
		assert.Equal(t, []int{2, 3, 3}, attempts(), "a paused line takes no requests, also without a route")
		ok, data = call(PauseModelLine, http.MethodPost, `{"model_name":"video","channel_id":1,"paused":false}`)
		require.True(t, ok, data)
		assert.Equal(t, []int{1, 2, 3}, attempts(), "a resumed line serves again")
		assert.NotContains(t, model.GetModelRoutes(), "video", "a default route that pauses nothing is not kept")
	}

	ok, data := call(PauseModelLine, http.MethodPost, `{"model_name":"video","channel_id":3,"paused":true}`)
	require.True(t, ok, data)
	recorder := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(recorder)
	context.Request = httptest.NewRequest(http.MethodGet, "/?model=video", nil)
	GetModelLines(context)
	var listed struct {
		Data map[string]modelLinesView `json:"data"`
	}
	require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &listed))
	lines := listed.Data["video"].Lines
	require.Len(t, lines, 4)
	positions := map[int]int{}
	for _, line := range lines {
		positions[line.ChannelID] = line.Position
		assert.Equal(t, line.ChannelID == 3, line.Paused)
		assert.Equal(t, line.ChannelID != 4, line.Routable, "a line alone in its group, like a channel opened for one customer group, has nothing to route against")
	}
	assert.Equal(t, map[int]int{1: 1, 2: 2, 4: 1, 3: 0}, positions, "serving lines are numbered in the order their group tries them; a paused one is not")
	assert.Equal(t, 3, lines[3].ChannelID, "a paused line is listed last")
	assert.Equal(t, 1, lines[0].ChannelID)
	require.NotNil(t, lines[0].Cost)
	assert.Equal(t, 0.5, *lines[0].Cost)

	ok, data = call(RemoveModelLine, http.MethodPost, `{"model_name":"video","channel_id":3}`)
	require.True(t, ok, data)
	removed, err := model.GetChannelById(3, true)
	require.NoError(t, err)
	assert.NotContains(t, removed.GetModels(), "video", "taking a line down takes the model off the channel")
	assert.NotContains(t, model.GetModelRoutes(), "video", "and out of the model's route")
	ok, _ = call(PauseModelLine, http.MethodPost, `{"model_name":"video","channel_id":3,"paused":true}`)
	assert.False(t, ok, "a channel that no longer serves the model cannot be paused")

	save(`{"model_name":"video","mode":""}`)
	ok, data = call(GetModelRoutes, http.MethodGet, "")
	require.True(t, ok)
	views := data.([]any)
	require.Len(t, views, 1, "a model whose lines sit in different groups has nothing to route")
	view := views[0].(map[string]any)
	assert.Equal(t, "video", view["model_name"])
	assert.Equal(t, []any{map[string]any{"group": "default", "order": []any{[]any{1.0}, []any{2.0}}}}, view["orders"], "a model without a route goes by recent results")
	assert.Equal(t, "success", view["route"].(map[string]any)["mode"], "and says so")
	for range 5 {
		model.RecordModelRouteOutcome(1, "video", false)
	}
	ok, data = call(GetModelRoutes, http.MethodGet, "")
	require.True(t, ok)
	assert.Equal(t, []any{map[string]any{"group": "default", "order": []any{[]any{2.0}, []any{1.0}}}}, data.([]any)[0].(map[string]any)["orders"],
		"a line that keeps failing goes last whatever its channel priority")
	picked, err := model.GetRandomSatisfiedChannel("default", "video", 0, nil)
	require.NoError(t, err)
	assert.Equal(t, 2, picked.Id, "and requests follow that order")

	routeLines := view["lines"].([]any)
	require.Len(t, routeLines, 3, "the taken-down line is gone")
	for _, line := range routeLines {
		entry := line.(map[string]any)
		assert.Equal(t, entry["channel_id"] != 4.0, entry["routable"], "the single-group channel is not a line to route")
	}

	ok, _ = call(SetModelRoute, http.MethodPut, `{"model_name":"video","mode":"failover","lines":[{"channel_id":9}]}`)
	assert.False(t, ok, "a channel that does not serve the model is refused")
	ok, _ = call(SetModelRoute, http.MethodPut, `{"model_name":"video","mode":"fastest"}`)
	assert.False(t, ok, "an unknown mode is refused")

	// With one line left in the group nothing is routed: the model leaves the
	// page and its route settings go, but a paused line stays paused.
	ok, data = call(SetModelRoute, http.MethodPut, `{"model_name":"video","mode":"cost","min_margin_percent":20,"lines":[{"channel_id":1,"off":true},{"channel_id":2}]}`)
	require.True(t, ok, data)
	ok, data = call(RemoveModelLine, http.MethodPost, `{"model_name":"video","channel_id":2}`)
	require.True(t, ok, data)
	ok, data = call(GetModelRoutes, http.MethodGet, "")
	require.True(t, ok)
	assert.Empty(t, data)
	assert.Equal(t, model.ModelRoute{Mode: model.RouteModeDefault, Lines: []model.ModelRouteLine{{ChannelID: 1, Off: true}}}, model.GetModelRoutes()["video"])

	ok, data = call(PauseModelLine, http.MethodPost, `{"model_name":"video","channel_id":1,"paused":false}`)
	require.True(t, ok, data)
	ok, data = call(SetModelRoute, http.MethodPut, `{"model_name":"video","mode":"cost","lines":[{"channel_id":1}]}`)
	require.True(t, ok, data)
	ok, _ = call(GetModelRoutes, http.MethodGet, "")
	require.True(t, ok)
	assert.NotContains(t, model.GetModelRoutes(), "video")
}

// TestRouteMarginFloorKeepsLossMakingLinesOff routes one model over a line
// priced per second and a line priced per video, and checks a request only
// reaches lines that earn the margin floor on it at the customer's own price.
func TestRouteMarginFloorKeepsLossMakingLinesOff(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	routeSettings := *system_setting.GetModelRouteSettings()
	t.Cleanup(func() {
		*system_setting.GetModelRouteSettings() = routeSettings
		_ = model.LoadModelRoutes("")
		_ = model.LoadModelRouteCosts("")
		_ = model.LoadModelRouteCostExprs("")
		_ = ratio_setting.UpdateGroupRatioByJSONString(`{"default":1,"vip":1,"svip":1}`)
	})
	common.MemoryCacheEnabled = false
	for id := 1; id <= 2; id++ {
		channel := &model.Channel{Id: id, Type: 1, Key: "k", Status: common.ChannelStatusEnabled,
			Name: string(rune('a' + id)), Group: "default,cheap", Models: "clip"}
		require.NoError(t, model.DB.Create(channel).Error)
		require.NoError(t, channel.AddAbilities(nil))
	}
	// The customer pays 0.12 a second. Loaded straight into the setting: the
	// option check wants a task plugin that declares seconds.
	billing := config.GlobalConfig.Get("billing_setting")
	previousBilling, err := config.ConfigToMap(billing)
	require.NoError(t, err)
	t.Cleanup(func() { _ = config.UpdateConfigFromMap(billing, previousBilling) })
	require.NoError(t, config.UpdateConfigFromMap(billing, map[string]string{
		"billing_mode": `{"clip":"tiered_expr"}`,
		"billing_expr": `{"clip":"u(\"seconds\") * 0.12"}`,
	}))
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1,"cheap":0.5}`))
	// Line 1 costs 0.1 a second, line 2 costs 0.5 a video.
	require.NoError(t, model.LoadModelRoutes(`{"clip":{"mode":"cost","lines":[{"channel_id":1},{"channel_id":2}]}}`))
	require.NoError(t, model.LoadModelRouteCosts(`{"clip":{"1":0.1,"2":0.5}}`))
	require.NoError(t, model.LoadModelRouteCostExprs(`{"clip":{"1":"u(\"seconds\") * 0.1"}}`))

	request := func(group, body string) *gin.Context {
		t.Helper()
		context, _ := gin.CreateTestContext(httptest.NewRecorder())
		context.Request = httptest.NewRequest(http.MethodPost, "/v1/videos", strings.NewReader(body))
		context.Request.Header.Set("Content-Type", "application/json")
		common.SetContextKey(context, constant.ContextKeyUserGroup, group)
		common.SetContextKey(context, constant.ContextKeyUsingGroup, group)
		service.AddRouteUsageFilter(context, "clip")
		service.AddRouteMarginFilter(context, "clip")
		return context
	}
	attempts := func(group string, context *gin.Context) []int {
		t.Helper()
		picked := []int{}
		for retry := range 2 {
			channel, err := model.GetRandomSatisfiedChannel(group, "clip", retry, service.GetChannelConstraints(context).Filters)
			require.NoError(t, err)
			if channel != nil {
				picked = append(picked, channel.Id)
			}
		}
		return picked
	}

	long := request("default", `{"model":"clip","seconds":10}`)
	assert.Equal(t, []int{2, 1}, attempts("default", long), "a long order earns the floor on both lines and goes to the cheaper one first")
	assert.False(t, service.RouteMarginExcluded(long))

	short := request("default", `{"model":"clip","duration":3}`)
	assert.Equal(t, []int{1, 1}, attempts("default", short), "a short order would lose money on the per-video line, so neither the first try nor a retry goes there")
	assert.Equal(t, &service.RouteMarginDecision{Floor: 0.15, Lines: []service.RouteMarginLine{
		{ChannelID: 1, Margin: 0.1667}, {ChannelID: 2, Margin: -0.3889, Excluded: true},
	}}, service.RouteMarginDecisionOf(short), "the admin log shows each line's margin on this order")

	// A partner pays its set 0.13 a second and must earn its 26% where a line
	// allows it; it shares the default group's lines.
	partnerSaved := map[string]string{}
	require.NoError(t, config.GlobalConfig.SaveToDB(func(key, value string) error {
		partnerSaved[key] = value
		return nil
	}))
	t.Cleanup(func() { _ = config.GlobalConfig.LoadFromDB(partnerSaved) })
	require.NoError(t, config.GlobalConfig.LoadFromDB(map[string]string{
		"partner_pricing_setting.groups": `{"bigco":{"margin":0.26,"channel_group":"default","prices":{"clip":{"base_expr":"u(\"seconds\") * 0.13"}}}}`,
	}))
	partnerRequest := func(body string) *gin.Context {
		t.Helper()
		context, _ := gin.CreateTestContext(httptest.NewRecorder())
		context.Request = httptest.NewRequest(http.MethodPost, "/v1/videos", strings.NewReader(body))
		context.Request.Header.Set("Content-Type", "application/json")
		common.SetContextKey(context, constant.ContextKeyUserGroup, "bigco")
		common.SetContextKey(context, constant.ContextKeyUsingGroup, "default")
		service.AddRouteUsageFilter(context, "clip")
		service.AddRouteMarginFilter(context, "clip")
		return context
	}
	partnerLong := partnerRequest(`{"model":"clip","seconds":10}`)
	assert.Equal(t, []int{2, 2}, attempts("default", partnerLong), "a partner order keeps off the line under the partner's margin while another line earns it")
	partnerShort := partnerRequest(`{"model":"clip","seconds":3}`)
	assert.Equal(t, []int{1, 1}, attempts("default", partnerShort), "when no line earns the partner's margin, the site's floor alone applies")
	require.NoError(t, config.GlobalConfig.LoadFromDB(partnerSaved))

	// Two cards sold for $0.28 each bring $0.56: enough for 3 seconds on line 1
	// at $0.30, too little for the $0.50 of line 2 at the 15% floor.
	cardSetting, previousRate := operation_setting.GetVideoCardSetting(), operation_setting.USDExchangeRate
	previousCards := *cardSetting
	t.Cleanup(func() { *cardSetting, operation_setting.USDExchangeRate = previousCards, previousRate })
	operation_setting.USDExchangeRate = 5
	*cardSetting = operation_setting.VideoCardSetting{Enabled: true, TesterUserIds: []int{31}, StopAtLoss: true,
		Pool:  map[string]operation_setting.VideoCardPoolModel{"clip": {Cards: 2}},
		Packs: []operation_setting.VideoCardPack{{Cards: 10, PriceCNY: 14}}}
	cardRequest := func(body string) *gin.Context {
		t.Helper()
		context, _ := gin.CreateTestContext(httptest.NewRecorder())
		context.Request = httptest.NewRequest(http.MethodPost, "/v1/videos", strings.NewReader(body))
		context.Request.Header.Set("Content-Type", "application/json")
		context.Set("id", 31)
		common.SetContextKey(context, constant.ContextKeyUserGroup, "cheap")
		common.SetContextKey(context, constant.ContextKeyUsingGroup, "cheap")
		service.AddRouteUsageFilter(context, "clip")
		service.AddRouteMarginFilter(context, "clip")
		return context
	}
	assert.Equal(t, &service.RouteMarginDecision{Floor: 0.15, Lines: []service.RouteMarginLine{
		{ChannelID: 1, Margin: 0.4643}, {ChannelID: 2, Margin: 0.1071, Excluded: true},
	}}, service.RouteMarginDecisionOf(cardRequest(`{"model":"clip","seconds":3}`)), "a card request is judged on its cards, not on the group's price")
	cardSetting.StopAtLoss = false
	assert.False(t, service.RouteMarginExcluded(cardRequest(`{"model":"clip","seconds":30}`)), "with the stop off a card request may go to any line")
	*cardSetting = previousCards

	cheap := request("cheap", `{"model":"clip","seconds":3}`)
	assert.Empty(t, attempts("cheap", cheap), "at a group price no line can serve above the floor, the request gets no line")
	assert.True(t, service.RouteMarginExcluded(cheap), "and is marked so it fails with its own text")

	require.NoError(t, model.LoadModelRoutes(`{"clip":{"mode":"cost","min_margin_percent":20,"lines":[{"channel_id":1},{"channel_id":2}]}}`))
	strict := request("default", `{"model":"clip","seconds":3}`)
	assert.Empty(t, attempts("default", strict), "a model's own floor replaces the routing settings' one")
	require.NoError(t, model.LoadModelRoutes(`{"clip":{"mode":"cost","min_margin_percent":0,"lines":[{"channel_id":1},{"channel_id":2}]}}`))
	free := request("cheap", `{"model":"clip","seconds":3}`)
	assert.Equal(t, []int{1, 2}, attempts("cheap", free), "a model's floor of 0 turns the check off for that model alone")
	assert.Error(t, model.LoadModelRoutes(`{"clip":{"mode":"cost","min_margin_percent":95,"lines":[{"channel_id":1}]}}`), "a floor no line could meet is refused")

	require.NoError(t, model.LoadModelRoutes(""))
	for _, cached := range []bool{false, true} {
		common.MemoryCacheEnabled = cached
		model.InitChannelCache()
		assert.Equal(t, []int{1, 1}, attempts("default", request("default", `{"model":"clip","seconds":3}`)), "a model without a route of its own keeps the floor too")
	}
	require.NoError(t, model.DB.Model(&model.Channel{}).Where("id = ?", 2).Update("models", "other").Error)
	require.NoError(t, model.DB.Where("channel_id = ?", 2).Delete(&model.Ability{}).Error)
	for _, cached := range []bool{false, true} {
		common.MemoryCacheEnabled = cached
		model.InitChannelCache()
		assert.Equal(t, []int{1, 1}, attempts("cheap", request("cheap", `{"model":"clip","seconds":3}`)), "a model with a single line is not routed, so the floor never refuses it")
	}
	common.MemoryCacheEnabled = false
	line := &model.Channel{Id: 3, Type: 1, Key: "k", Status: common.ChannelStatusEnabled, Name: "d", Group: "default,cheap", Models: "clip"}
	require.NoError(t, model.DB.Create(line).Error)
	require.NoError(t, line.AddAbilities(nil))

	require.NoError(t, model.LoadModelRoutes(`{"clip":{"mode":"cost","lines":[{"channel_id":1},{"channel_id":3}]}}`))
	require.NoError(t, model.LoadModelRouteCosts(`{"clip":{"1":0.1,"3":0.5}}`))
	system_setting.GetModelRouteSettings().MinMarginPercent = 0
	off := request("cheap", `{"model":"clip","seconds":3}`)
	assert.Equal(t, []int{1, 3}, attempts("cheap", off), "a floor of 0 turns the check off: both lines serve again, cheaper first")
}

// TestRouteMarginFloorHoldsOnPluginDefaults checks the floor on requests that
// leave the resolution to the plugin's default or send seconds as text, as
// OpenAI's video API does: a line is kept only if it earns the floor at
// every resolution the request may end up at.
func TestRouteMarginFloorHoldsOnPluginDefaults(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	routeSettings := *system_setting.GetModelRouteSettings()
	t.Cleanup(func() {
		*system_setting.GetModelRouteSettings() = routeSettings
		_ = model.LoadModelRoutes("")
		_ = model.LoadModelRouteCosts("")
		_ = model.LoadModelRouteCostExprs("")
		_ = ratio_setting.UpdateGroupRatioByJSONString(`{"default":1,"vip":1,"svip":1}`)
	})
	common.MemoryCacheEnabled = false
	for id := 1; id <= 2; id++ {
		channel := &model.Channel{Id: id, Type: 1, Key: "k", Status: common.ChannelStatusEnabled,
			Name: string(rune('a' + id)), Group: "default", Models: "film,draft"}
		require.NoError(t, model.DB.Create(channel).Error)
		require.NoError(t, channel.AddAbilities(nil))
	}
	billing := config.GlobalConfig.Get("billing_setting")
	previousBilling, err := config.ConfigToMap(billing)
	require.NoError(t, err)
	t.Cleanup(func() { _ = config.UpdateConfigFromMap(billing, previousBilling) })
	// film: 0.1 a second at 720p, 0.4 at 4K (the last branch). draft: 0.1 a
	// second at 1080p, 0.04 at 480p (the last branch).
	require.NoError(t, config.UpdateConfigFromMap(billing, map[string]string{
		"billing_mode": `{"film":"tiered_expr","draft":"tiered_expr"}`,
		"billing_expr": `{"film":"u(\"resolution\") == \"720p\" ? tier(\"720p\", u(\"seconds\") * 0.1) : tier(\"4k\", u(\"seconds\") * 0.4)",` +
			`"draft":"u(\"resolution\") == \"1080p\" ? tier(\"1080p\", u(\"seconds\") * 0.1) : tier(\"480p\", u(\"seconds\") * 0.04)"}`,
	}))
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1}`))
	// film: line 1 per second (0.08 at 720p, 0.3 at 4K), line 2 0.5 a video
	// at 720p. draft: both lines per second, 0.02 at 480p and 0.08 at 1080p,
	// their last branch being 1080p where the price's is 480p.
	require.NoError(t, model.LoadModelRoutes(`{"film":{"mode":"cost","lines":[{"channel_id":1},{"channel_id":2}]},`+
		`"draft":{"mode":"cost","lines":[{"channel_id":1},{"channel_id":2}]}}`))
	require.NoError(t, model.LoadModelRouteCosts(`{"film":{"1":0.4,"2":0.5},"draft":{"1":0.1,"2":0.1}}`))
	require.NoError(t, model.LoadModelRouteCostExprs(`{"film":{`+
		`"1":"u(\"resolution\") == \"720p\" ? tier(\"720p\", u(\"seconds\") * 0.08) : tier(\"4k\", u(\"seconds\") * 0.3)",`+
		`"2":"tier(\"720p\", u(\"videos\") * 0.5)"},"draft":{`+
		`"1":"u(\"resolution\") == \"480p\" ? tier(\"480p\", u(\"seconds\") * 0.02) : tier(\"1080p\", u(\"seconds\") * 0.08)",`+
		`"2":"u(\"resolution\") == \"480p\" ? tier(\"480p\", u(\"seconds\") * 0.02) : tier(\"1080p\", u(\"seconds\") * 0.08)"}}`))

	attempts := func(modelName, body string) ([]int, *gin.Context) {
		t.Helper()
		context, _ := gin.CreateTestContext(httptest.NewRecorder())
		context.Request = httptest.NewRequest(http.MethodPost, "/v1/videos", strings.NewReader(body))
		context.Request.Header.Set("Content-Type", "application/json")
		common.SetContextKey(context, constant.ContextKeyUserGroup, "default")
		common.SetContextKey(context, constant.ContextKeyUsingGroup, "default")
		service.AddRouteUsageFilter(context, modelName)
		service.AddRouteMarginFilter(context, modelName)
		picked := []int{}
		for retry := range 2 {
			channel, err := model.GetRandomSatisfiedChannel("default", modelName, retry, service.GetChannelConstraints(context).Filters)
			require.NoError(t, err)
			if channel != nil {
				picked = append(picked, channel.Id)
			}
		}
		return picked, context
	}

	picked, short := attempts("film", `{"model":"film","seconds":5}`)
	assert.Equal(t, []int{1, 1}, picked, "with no resolution the plugin may make 720p, where the per-video line loses money: it is kept off, not priced at 4K")
	assert.Equal(t, []service.RouteMarginLine{{ChannelID: 1, Margin: 0.2}, {ChannelID: 2, Margin: 0, Excluded: true}},
		service.RouteMarginDecisionOf(short).Lines, "each line shows its lowest margin across the resolutions")

	picked, _ = attempts("film", `{"model":"film","seconds":"5","resolution":"720p"}`)
	assert.Equal(t, []int{1, 1}, picked, "seconds sent as text are priced like a number, so the floor still holds")

	picked, long := attempts("film", `{"model":"film","seconds":10}`)
	assert.Equal(t, []int{2, 1}, picked, "a long order earns the floor on the per-video line at every resolution, and it is the cheaper one")
	assert.False(t, service.RouteMarginExcluded(long))

	picked, draft := attempts("draft", `{"model":"draft","seconds":5}`)
	assert.Equal(t, []int{1, 2}, picked, "a line priced on another branch at an unnamed resolution is not refused: each resolution is checked against its own price")
	assert.False(t, service.RouteMarginExcluded(draft))
}

// TestRouteLineHasNoCostAtAnOptionItsPluginRefuses checks a line whose task
// plugin sells fewer resolutions than the model is not costed at the others:
// its cost expression's last branch is not the price of a resolution it
// refuses.
func TestRouteLineHasNoCostAtAnOptionItsPluginRefuses(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	routeSettings := *system_setting.GetModelRouteSettings()
	t.Cleanup(func() {
		*system_setting.GetModelRouteSettings() = routeSettings
		_ = model.LoadModelRoutes("")
		_ = model.LoadModelRouteCosts("")
		_ = model.LoadModelRouteCostExprs("")
		_ = ratio_setting.UpdateGroupRatioByJSONString(`{"default":1,"vip":1,"svip":1}`)
	})
	common.MemoryCacheEnabled = false
	system_setting.GetModelRouteSettings().MinMarginPercent = 20
	require.NoError(t, model.DB.AutoMigrate(&model.TaskPlugin{}))
	plugin := func(key, resolutions string) {
		source := `export const meta = {apiVersion: 1, key: "` + key + `", name: "` + key + `", version: "1.0.0", author: {name: "Test"},
	models: ["clip"], fetchMode: "per_task",
	usageSchema: {seconds: {type: "number", unit: "second", description: "Video generation unit price"},
		resolution: {enum: [` + resolutions + `], description: "Output video resolution"}}};
export function buildSubmitRequest() { return {}; }
export function parseSubmitResponse() { return {}; }
export function buildQueryRequest() { return {}; }
export function parseTaskResult() { return {}; }`
		require.NoError(t, model.SaveTaskPlugin(&model.TaskPlugin{Key: key, APIVersion: 1, Version: "1.0.0", Source: model.LongText(source), SourceHash: key, Enabled: true}))
		require.NoError(t, model.ActivateTaskPlugin(key, "1.0.0"))
		t.Cleanup(func() { _ = jsplugin.DefaultRegistry.Unregister(key) })
	}
	plugin("wide", `"480p", "720p", "1080p"`)
	plugin("narrow", `"720p", "1080p"`)
	require.NoError(t, syncTaskPluginsOnce())
	for id, key := range map[int]string{1: "wide", 2: "narrow"} {
		setting := `{"task_plugin_key":"` + key + `"}`
		channel := &model.Channel{Id: id, Type: constant.ChannelTypeTaskPlugin, Key: "k", Status: common.ChannelStatusEnabled,
			Name: key, Group: "default", Models: "clip", Setting: &setting}
		require.NoError(t, model.DB.Create(channel).Error)
		require.NoError(t, channel.AddAbilities(nil))
	}
	billing := config.GlobalConfig.Get("billing_setting")
	previousBilling, err := config.ConfigToMap(billing)
	require.NoError(t, err)
	t.Cleanup(func() { _ = config.UpdateConfigFromMap(billing, previousBilling) })
	// A second sells for 0.05 at 480p, 0.1 at 720p and 0.3 at 1080p.
	require.NoError(t, config.UpdateConfigFromMap(billing, map[string]string{
		"billing_mode": `{"clip":"tiered_expr"}`,
		"billing_expr": `{"clip":"u(\"resolution\") == \"480p\" ? tier(\"480p\", u(\"seconds\") * 0.05) : u(\"resolution\") == \"720p\" ? tier(\"720p\", u(\"seconds\") * 0.1) : tier(\"1080p\", u(\"seconds\") * 0.3)"}`,
	}))
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1}`))
	// The wide line costs 0.04, 0.09 and 0.2 a second; the narrow one 0.05
	// at 720p and 0.1 at 1080p, its last branch.
	require.NoError(t, model.LoadModelRoutes(`{"clip":{"mode":"failover","lines":[{"channel_id":1},{"channel_id":2}]}}`))
	require.NoError(t, model.LoadModelRouteCosts(`{"clip":{"1":0.2,"2":0.1}}`))
	exprs := map[int]string{
		1: `u("resolution") == "480p" ? tier("480p", u("seconds") * 0.04) : u("resolution") == "720p" ? tier("720p", u("seconds") * 0.09) : tier("1080p", u("seconds") * 0.2)`,
		2: `u("resolution") == "720p" ? tier("720p", u("seconds") * 0.05) : tier("1080p", u("seconds") * 0.1)`,
	}
	stored, err := common.Marshal(map[string]map[int]string{"clip": exprs})
	require.NoError(t, err)
	require.NoError(t, model.LoadModelRouteCostExprs(string(stored)))

	costs := map[string]map[int]float64{}
	for _, spec := range modelRouteSpecs("clip", nil, model.GetModelRouteCosts()["clip"], exprs) {
		costs[spec.Label] = spec.Costs
	}
	assert.Equal(t, map[string]map[int]float64{"480p": {1: 0.04}, "720p": {1: 0.09, 2: 0.05}, "1080p": {1: 0.2, 2: 0.1}}, costs,
		"the narrow line has no cost at 480p, which its plugin refuses")

	decision := func(body string) *service.RouteMarginDecision {
		context, _ := gin.CreateTestContext(httptest.NewRecorder())
		context.Request = httptest.NewRequest(http.MethodPost, "/v1/videos", strings.NewReader(body))
		context.Request.Header.Set("Content-Type", "application/json")
		common.SetContextKey(context, constant.ContextKeyUserGroup, "default")
		common.SetContextKey(context, constant.ContextKeyUsingGroup, "default")
		service.AddRouteMarginFilter(context, "clip")
		return service.RouteMarginDecisionOf(context)
	}
	assert.Nil(t, decision(`{"model":"clip","seconds":1,"resolution":"480p"}`),
		"a 480p order is not held against the narrow line's 1080p cost: the wide line earns the floor and no line is kept off")
	open := decision(`{"model":"clip","seconds":1}`)
	require.NotNil(t, open)
	assert.Equal(t, []service.RouteMarginLine{{ChannelID: 1, Margin: 0.1, Excluded: true}, {ChannelID: 2, Margin: 0.5}}, open.Lines,
		"with no resolution each line is judged on the resolutions it takes")
}

// TestCostRouteWeighsSuccessAgainstCost checks a cost-first route treats
// lines costing within the tolerance of the cheapest as equally cheap, ranked
// by success rate, and sends a line under the success floor to the back, as
// weighted and tiered routes do.
func TestCostRouteWeighsSuccessAgainstCost(t *testing.T) {
	settings := *system_setting.GetModelRouteSettings()
	t.Cleanup(func() {
		*system_setting.GetModelRouteSettings() = settings
		_ = model.LoadModelRouteCosts("")
	})
	const name = "cost-success-model"
	require.NoError(t, model.LoadModelRouteCosts(`{"cost-success-model":{"1":1,"2":1.05,"3":2}}`))
	route := model.ModelRoute{Mode: model.RouteModeCost, Lines: []model.ModelRouteLine{{ChannelID: 2}, {ChannelID: 1}, {ChannelID: 3}}}
	order := func() [][]int {
		return model.ModelRouteOrder(route, name, []int{1, 2, 3}, func(int) int64 { return 0 })
	}
	record := func(channelID, successes, failures int) {
		for range successes {
			model.RecordModelRouteOutcome(channelID, name, true)
		}
		for range failures {
			model.RecordModelRouteOutcome(channelID, name, false)
		}
	}
	system_setting.GetModelRouteSettings().SuccessFloorPercent = 80
	system_setting.GetModelRouteSettings().SuccessFloorMinRequests = 10

	system_setting.GetModelRouteSettings().CostTolerancePercent = 10
	assert.Equal(t, [][]int{{2}, {1}, {3}}, order(), "lines within 10% of the cheapest with no results keep the admin's order")
	system_setting.GetModelRouteSettings().CostTolerancePercent = 0
	assert.Equal(t, [][]int{{1}, {2}, {3}}, order(), "without a tolerance the cheapest goes first")

	record(1, 5, 0)
	record(2, 3, 2)
	system_setting.GetModelRouteSettings().CostTolerancePercent = 10
	assert.Equal(t, [][]int{{1}, {2}, {3}}, order(), "among equally cheap lines the more successful one goes first")

	record(1, 2, 8)
	assert.Equal(t, [][]int{{2}, {3}, {1}}, order(), "a line under the success floor over enough attempts goes last, whatever it costs")
	system_setting.GetModelRouteSettings().SuccessFloorPercent = 0
	assert.Equal(t, [][]int{{2}, {1}, {3}}, order(), "a floor of 0 leaves it among the equally cheap, ranked by success")

	route = model.ModelRoute{Mode: model.RouteModeWeighted, Lines: []model.ModelRouteLine{{ChannelID: 1, Weight: 4}, {ChannelID: 2, Weight: 6}, {ChannelID: 3}}}
	assert.Equal(t, [][]int{{1, 2, 3}}, order(), "a floor of 0 leaves a weighted route one tier")
	system_setting.GetModelRouteSettings().SuccessFloorPercent = 80
	assert.Equal(t, [][]int{{2, 3}, {1}}, order(), "a weighted line under the floor waits behind the others; one with too few attempts stays")
	route.Mode = model.RouteModeTiered
	route.Lines[1].Tier, route.Lines[2].Tier = 2, 3
	assert.Equal(t, [][]int{{2}, {3}, {1}}, order(), "a first-tier line under the floor goes behind every tier")
	record(2, 0, 10)
	assert.Equal(t, [][]int{{3}, {1}, {2}}, order(), "lines under the floor keep their tiers among themselves")
	record(3, 0, 10)
	route.Mode = model.RouteModeWeighted
	assert.Equal(t, [][]int{{1, 2, 3}}, order(), "with every line under the floor the split by weight stays")
}

// TestRouteGroupsBackupShareAndWalletPause routes one model over two lines
// and checks a user group's own route, the share of requests that start on
// the backup line, and that a line with a low supplier wallet is skipped
// while another line can take the request.
func TestRouteGroupsBackupShareAndWalletPause(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	settings := *system_setting.GetModelRouteSettings()
	t.Cleanup(func() {
		*system_setting.GetModelRouteSettings() = settings
		_ = model.LoadModelRoutes("")
		_ = model.LoadModelRouteCosts("")
		service.SetUpstreamLowBalance(1, false)
		service.SetUpstreamLowBalance(2, false)
	})
	common.MemoryCacheEnabled = false
	for id := 1; id <= 2; id++ {
		channel := &model.Channel{Id: id, Type: 1, Key: "k", Status: common.ChannelStatusEnabled,
			Name: string(rune('a' + id)), Group: "default,vip", Models: "reel"}
		require.NoError(t, model.DB.Create(channel).Error)
		require.NoError(t, channel.AddAbilities(nil))
	}
	require.NoError(t, model.LoadModelRouteCosts(`{"reel":{"1":1,"2":2}}`))
	require.NoError(t, model.LoadModelRoutes(`{"reel":{"mode":"cost","lines":[{"channel_id":1},{"channel_id":2}],
		"group_routes":{"vip":{"mode":"failover","off":[1]}}}}`))
	system_setting.GetModelRouteSettings().BackupSharePercent = 0

	attempts := func(group string, filters []dto.ChannelFilter) []int {
		t.Helper()
		picked := []int{}
		for retry := range 2 {
			channel, err := model.GetRandomSatisfiedChannel(group, "reel", retry, filters)
			require.NoError(t, err)
			if channel != nil {
				picked = append(picked, channel.Id)
			}
		}
		return picked
	}
	assert.Equal(t, []int{1, 2}, attempts("default", nil), "the default group follows the model's cost-first route")
	assert.Equal(t, []int{2, 2}, attempts("vip", nil), "the vip group keeps off the line it turned off")
	assert.Error(t, model.LoadModelRoutes(`{"reel":{"mode":"cost","lines":[{"channel_id":1}],"group_routes":{"vip":{"mode":"failover","off":[2]}}}}`),
		"a group cannot turn off a line the route does not list")

	system_setting.GetModelRouteSettings().BackupSharePercent = 10
	draw := func(value float64) []dto.ChannelFilter {
		return []dto.ChannelFilter{{Kind: dto.FilterRouteDraw, RouteDraw: value}}
	}
	assert.Equal(t, []int{2, 1}, attempts("default", draw(0.05)), "a draw inside the share starts on the backup line and retries on the first")
	assert.Equal(t, []int{1, 2}, attempts("default", draw(0.5)), "a draw outside the share keeps the order")
	assert.Equal(t, [][]int{{1}, {2}}, model.ModelRouteOrder(model.GetModelRoutes()["reel"], "reel", []int{1, 2}, func(int) int64 { return 0 }),
		"the order shown to the admin has no draw")

	request := func(group string) *gin.Context {
		context, _ := gin.CreateTestContext(httptest.NewRecorder())
		context.Request = httptest.NewRequest(http.MethodPost, "/v1/videos", strings.NewReader(`{"model":"reel"}`))
		common.SetContextKey(context, constant.ContextKeyUsingGroup, group)
		return context
	}
	service.SetUpstreamLowBalance(1, true)
	low := request("default")
	service.AddUpstreamWalletFilter(low, "default", "reel")
	assert.Equal(t, []int{2, 2}, attempts("default", service.GetChannelConstraints(low).Filters), "a line under its pause line is skipped while another line can serve")
	service.SetUpstreamLowBalance(1, false)
	service.SetUpstreamLowBalance(2, true)
	only := request("vip")
	service.AddUpstreamWalletFilter(only, "vip", "reel")
	assert.Equal(t, []int{2, 2}, attempts("vip", service.GetChannelConstraints(only).Filters), "with no other line the request still goes to the low line")
}

// TestRouteRetriesOnALineNotTriedYet checks a request whose line failed goes
// to another one, though the failure itself moved the lines around, and comes
// back to a tried line only when no other is left.
func TestRouteRetriesOnALineNotTriedYet(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	t.Cleanup(func() { _ = model.LoadModelRoutes("") })
	common.MemoryCacheEnabled = false
	for id := 1; id <= 2; id++ {
		channel := &model.Channel{Id: id, Type: 1, Key: "k", Status: common.ChannelStatusEnabled,
			Name: string(rune('a' + id)), Group: "default", Models: "retry-success,retry-weighted"}
		require.NoError(t, model.DB.Create(channel).Error)
		require.NoError(t, channel.AddAbilities(nil))
	}
	require.NoError(t, model.LoadModelRoutes(`{
		"retry-success":{"mode":"success","lines":[{"channel_id":1},{"channel_id":2}]},
		"retry-weighted":{"mode":"weighted","lines":[{"channel_id":1,"weight":100},{"channel_id":2}]}}`))
	// Line 1 leads until it fails once more: 2 of 2 against 1 of 1.
	model.RecordModelRouteOutcome(1, "retry-success", true)
	model.RecordModelRouteOutcome(1, "retry-success", true)
	model.RecordModelRouteOutcome(2, "retry-success", true)

	for _, cached := range []bool{false, true} {
		common.MemoryCacheEnabled = cached
		model.InitChannelCache()
		for _, name := range []string{"retry-success", "retry-weighted"} {
			context, _ := gin.CreateTestContext(httptest.NewRecorder())
			attempt := func(retry int) int {
				t.Helper()
				channel, err := model.GetRandomSatisfiedChannel("default", name, retry, service.GetChannelConstraints(context).Filters)
				require.NoError(t, err)
				require.NotNil(t, channel)
				service.AppendUsedChannel(context, channel.Id)
				return channel.Id
			}
			first := attempt(0)
			model.RecordModelRouteOutcome(first, name, false)
			assert.Equal(t, 3-first, attempt(1), "%s retries on the other line", name)
			assert.Contains(t, []int{1, 2}, attempt(2), "%s still answers once every line was tried", name)
		}
	}
}

// TestTieredRouteAndModelSettings checks a tiered route spends a whole tier
// before the next one, a sticky session leaves a paused line, and a model's
// own session mode, retry count and longest wait replace the shared ones and
// survive saving in the default mode.
func TestTieredRouteAndModelSettings(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	settings, retries := *system_setting.GetModelRouteSettings(), common.RetryTimes
	t.Cleanup(func() {
		*system_setting.GetModelRouteSettings(), common.RetryTimes = settings, retries
		_ = model.LoadModelRoutes("")
	})
	common.RetryTimes = 2
	system_setting.GetModelRouteSettings().MaxWaitSeconds = 60
	for id := 1; id <= 3; id++ {
		channel := &model.Channel{Id: id, Type: 1, Key: "k", Status: common.ChannelStatusEnabled,
			Name: string(rune('a' + id)), Group: "default,vip", Models: "tier,sticky"}
		require.NoError(t, model.DB.Create(channel).Error)
		require.NoError(t, channel.AddAbilities(nil))
	}
	request := func(name, session string) *gin.Context {
		context, _ := gin.CreateTestContext(httptest.NewRecorder())
		context.Request = httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(`{"model":"`+name+`"}`))
		context.Request.Header.Set("Session-Id", session)
		common.SetContextKey(context, constant.ContextKeyOriginalModel, name)
		return context
	}
	pick := func(context *gin.Context, name, group string, retry int) (int, *service.ChannelSelectError) {
		channel, _, selectErr := service.SelectChannelForRequest(context, name, &service.RetryParam{Ctx: context, TokenGroup: group, ModelName: name, Retry: &retry})
		if channel == nil {
			return 0, selectErr
		}
		return channel.Id, selectErr
	}

	for _, cached := range []bool{false, true} {
		common.MemoryCacheEnabled = cached
		model.InitChannelCache()

		require.NoError(t, model.LoadModelRoutes(`{"tier":{"mode":"tiered","lines":[
			{"channel_id":3,"tier":2},{"channel_id":1,"weight":100},{"channel_id":2,"tier":1}]}}`))
		assert.Equal(t, [][]int{{1, 2}, {3}}, model.ModelRouteOrder(model.GetModelRoutes()["tier"], "tier", []int{1, 2, 3}, func(int) int64 { return 0 }))
		context := request("tier", "")
		order := []int{}
		for retry := range 3 {
			id, selectErr := pick(context, "tier", "default", retry)
			require.Nil(t, selectErr)
			service.AppendUsedChannel(context, id)
			order = append(order, id)
		}
		assert.Equal(t, []int{1, 2, 3}, order, "the weighted line starts, its tier is spent, then the next tier serves")

		// The session starts on line 1 and stays there though the route's
		// order changes, until line 1 is paused for its group.
		session := "session-" + common.GetRandomString(8)
		stick := func(group, routes string) (int, *service.ChannelSelectError) {
			require.NoError(t, model.LoadModelRoutes(routes))
			context := request("sticky", session)
			id, selectErr := pick(context, "sticky", group, 0)
			if selectErr == nil {
				service.RecordChannelAffinity(context, id)
			}
			return id, selectErr
		}
		lines := func(first, second string) string {
			return `"mode":"failover","lines":[{"channel_id":` + first + `},{"channel_id":` + second + `},{"channel_id":3}]`
		}
		for _, group := range []string{"default", "vip"} {
			id, _ := stick(group, `{"sticky":{"session_mode":"prefer",`+lines("1", "2")+`}}`)
			assert.Equal(t, 1, id)
			id, _ = stick(group, `{"sticky":{"session_mode":"prefer",`+lines("2", "1")+`}}`)
			assert.Equal(t, 1, id, "a session keeps its line when the order changes")
		}
		id, _ := stick("vip", `{"sticky":{"session_mode":"prefer","group_routes":{"vip":{"mode":"failover","off":[1]}},`+lines("2", "1")+`}}`)
		assert.Equal(t, 2, id, "a line off for the group no longer serves its sessions")
		id, _ = stick("default", `{"sticky":{"session_mode":"prefer","mode":"failover","lines":[{"channel_id":1,"off":true},{"channel_id":3},{"channel_id":2}]}}`)
		assert.Equal(t, 3, id, "a paused line no longer serves its sessions")
		id, _ = stick("default", `{"sticky":{"session_mode":"off",`+lines("2", "1")+`}}`)
		assert.Equal(t, 2, id, "off follows the route")
		id, _ = stick("default", `{"sticky":{`+lines("1", "2")+`}}`)
		assert.Equal(t, 1, id, "without a mode of its own a model no rule names is not sticky")
	}

	require.NoError(t, model.LoadModelRoutes(`{"tier":{"mode":"cost","retry_times":0,"max_wait_seconds":0}}`))
	assert.Equal(t, 0, (&service.RetryParam{ModelName: "tier"}).MaxRetries(), "an explicit 0 does not retry")
	assert.Equal(t, 2, (&service.RetryParam{ModelName: "sticky"}).MaxRetries())
	late := func(name string) bool {
		context := request(name, "")
		common.SetContextKey(context, constant.ContextKeyRequestStartTime, time.Now().Add(-2*time.Minute))
		return service.RouteWaitExceeded(context)
	}
	assert.False(t, late("tier"), "an explicit 0 lifts the wait limit")
	assert.True(t, late("sticky"))

	save := func(body string) int {
		recorder := httptest.NewRecorder()
		context, _ := gin.CreateTestContext(recorder)
		context.Request = httptest.NewRequest(http.MethodPut, "/api/models/routes", strings.NewReader(body))
		SetModelRoute(context)
		return recorder.Code
	}
	assert.Equal(t, http.StatusOK, save(`{"model_name":"sticky","mode":"success","session_mode":"strict","retry_times":1,"max_wait_seconds":30}`))
	saved := model.GetModelRoutes()["sticky"]
	assert.Equal(t, "strict", saved.SessionMode)
	assert.Equal(t, 1, model.ModelRouteRetryTimes("sticky"))
	assert.Equal(t, 30*time.Second, model.ModelRouteMaxWait("sticky"))
	for _, body := range []string{`"session_mode":"always"`, `"retry_times":100`, `"max_wait_seconds":3601`, `"lines":[{"channel_id":1,"tier":10}]`} {
		assert.Equal(t, http.StatusBadRequest, save(`{"model_name":"sticky","mode":"tiered",`+body+`}`), body)
	}
	assert.Equal(t, http.StatusOK, save(`{"model_name":"sticky","mode":"success"}`))
	assert.NotContains(t, model.GetModelRoutes(), "sticky", "a route that sets nothing is not kept")
}

// TestRouteCostsFallBackToTheSupplyPrice checks a line whose supplier lists
// no price for the model: it is costed at the supply price under the model's
// own price, so a cost-first route can weigh it against a listed line.
func TestRouteCostsFallBackToTheSupplyPrice(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	common.MemoryCacheEnabled = false
	for id := 1; id <= 3; id++ {
		served := "flat"
		if id == 3 {
			served = "other"
		}
		channel := &model.Channel{Id: id, Type: 1, Key: "k", Status: common.ChannelStatusEnabled,
			Name: string(rune('a' + id)), Group: "default", Models: served}
		require.NoError(t, model.DB.Create(channel).Error)
	}
	// The model sells at 2 a video: the supply price 1.5 plus a 0.5 markup.
	// Loaded straight into the setting: the option check wants a task plugin
	// that declares videos.
	billing := config.GlobalConfig.Get("billing_setting")
	previousBilling, err := config.ConfigToMap(billing)
	require.NoError(t, err)
	t.Cleanup(func() { _ = config.UpdateConfigFromMap(billing, previousBilling) })
	require.NoError(t, config.UpdateConfigFromMap(billing, map[string]string{
		"billing_mode": `{"flat":"tiered_expr"}`,
		"billing_expr": `{"flat":"tier(\"default\", u(\"videos\") * 2)"}`,
	}))
	// Channel 2's supplier lists the model at 1.8 a video; channel 1's lists
	// nothing for it.
	rows := []upstreamPriceChannel{{ID: 2, Name: "listed", models: []string{"flat"}}}
	snapshots := map[string]upstreamPriceSnapshot{"2": {
		LatestTime:     1,
		Latest:         map[string]map[string]any{"flat": {"billing_mode": "tiered_expr", "billing_expr": `tier("default", u("videos") * 1.8)`}},
		LatestCurrency: &upstreamCurrency{DisplayType: "USD"},
		LatestKeyGroup: &upstreamKeyGroup{Name: "default", Ratio: 1},
	}}
	markup := func(channelID int) map[string]onboardingMarkup {
		return map[string]onboardingMarkup{"flat": {BaseExpr: `tier("default", u("videos") * 1.5)`,
			Tiers: map[string]tierMarkup{"default": {Field: "videos", PerSecond: 0.5}}, ChannelID: channelID}}
	}

	for _, tc := range []struct {
		name    string
		markups map[string]onboardingMarkup
		want    map[int]float64
	}{
		{name: "a markup naming no line costs the only unlisted line", markups: markup(0), want: map[int]float64{1: 1.5, 2: 1.8}},
		{name: "a markup naming the unlisted line costs it", markups: markup(1), want: map[int]float64{1: 1.5, 2: 1.8}},
		{name: "a listed line keeps its listed price", markups: markup(2), want: map[int]float64{2: 1.8}},
		{name: "no markup leaves the unlisted line uncosted", markups: map[string]onboardingMarkup{}, want: map[int]float64{2: 1.8}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			require.NoError(t, writeOnboardingOption(onboardingMarkupOption, tc.markups))
			costs, _, exprs := modelRouteCosts(rows, snapshots)
			assert.Equal(t, tc.want, costs["flat"])
			if _, costed := tc.want[1]; costed {
				assert.Equal(t, `tier("default", u("videos") * 1.5)`, exprs["flat"][1], "requests on the line are priced on the supply expression")
			}
			assert.NotContains(t, costs, "other", "a model without a supply price gets no cost")
		})
	}

	// Two unlisted lines and a markup naming neither: the supply price could
	// be either's, so neither is costed.
	second := &model.Channel{Id: 4, Type: 1, Key: "k", Status: common.ChannelStatusEnabled, Name: "e", Group: "default", Models: "flat"}
	require.NoError(t, model.DB.Create(second).Error)
	require.NoError(t, writeOnboardingOption(onboardingMarkupOption, markup(0)))
	costs, _, _ := modelRouteCosts(rows, snapshots)
	assert.Equal(t, map[int]float64{2: 1.8}, costs["flat"])
}

// TestRoutePageShowsHourlyResultsAndPricesByOption checks what the routing
// page reads: each line's results by clock hour, kept in the database and
// added up across flushes, the margin refusals, and the model's price and
// line costs at each priced option without reference media.
func TestRoutePageShowsHourlyResultsAndPricesByOption(t *testing.T) {
	for _, dialect := range []struct{ kind, env string }{{"sqlite", ""}, {"mysql", "TEST_MYSQL_DSN"}, {"postgres", "TEST_POSTGRES_DSN"}} {
		t.Run(dialect.kind, func(t *testing.T) {
			if dialect.env != "" && os.Getenv(dialect.env) == "" {
				t.Skip("set " + dialect.env + " to run this database")
			}
			db := modelManagementDB(t, dialect.kind, os.Getenv(dialect.env))
			require.NoError(t, db.AutoMigrate(&model.RouteLineStat{}))
			require.NoError(t, db.AutoMigrate(&model.RouteLineStat{}), "migrating again changes nothing")
			t.Cleanup(func() {
				model.FlushRouteLineStats()
				_ = model.LoadModelRouteCostExprs("")
				_ = ratio_setting.UpdateGroupRatioByJSONString(`{"default":1,"vip":1,"svip":1}`)
			})
			name := "hourly-" + dialect.kind
			for id := 1; id <= 2; id++ {
				channel := &model.Channel{Id: id, Type: 1, Key: "k", Status: common.ChannelStatusEnabled,
					Name: string(rune('a' + id)), Group: "default,vip", Models: name}
				require.NoError(t, db.Create(channel).Error)
			}
			require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1,"vip":0.92}`))

			record := func(channelID, successes, failures int) {
				for range successes {
					model.RecordModelRouteOutcome(channelID, name, true)
				}
				for range failures {
					model.RecordModelRouteOutcome(channelID, name, false)
				}
			}
			record(1, 3, 1)
			record(2, 1, 0)
			model.RecordRouteMarginRefusalStat(name)
			model.RecordRouteMarginRefusalStat(name)
			model.FlushRouteLineStats()
			record(1, 1, 0)
			model.FlushRouteLineStats()
			// Not written yet: the page counts it from memory.
			record(1, 1, 0)
			// Three of line 1's successes were tasks: 60 and 200 seconds
			// written in two flushes, 100 still in memory.
			timed := func(seconds int64) {
				now := time.Now().Unix()
				model.RecordRouteLineGenerationTime(&model.Task{ChannelId: 1, SubmitTime: now - seconds, FinishTime: now}, name)
			}
			timed(200)
			model.FlushRouteLineStats()
			timed(60)
			model.FlushRouteLineStats()
			timed(100)

			var rows int64
			require.NoError(t, db.Model(&model.RouteLineStat{}).Where("model_name = ? AND channel_id = ?", name, 1).Count(&rows).Error)
			assert.LessOrEqual(t, rows, int64(2), "a later flush adds to the hour's row")

			recorder := httptest.NewRecorder()
			context, _ := gin.CreateTestContext(recorder)
			context.Request = httptest.NewRequest(http.MethodGet, "/", nil)
			GetModelRoutes(context)
			var response struct {
				Success bool             `json:"success"`
				Data    []modelRouteView `json:"data"`
			}
			require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
			require.True(t, response.Success)
			index := slices.IndexFunc(response.Data, func(view modelRouteView) bool { return view.ModelName == name })
			require.GreaterOrEqual(t, index, 0)
			view := response.Data[index]
			assert.Equal(t, int64(2), view.Refusals24h)
			assert.Equal(t, map[string]float64{"default": 1, "vip": 0.92}, view.GroupRatios)
			totals := map[int][2]int64{}
			times := map[int][3]int64{}
			for _, line := range view.Lines {
				require.Len(t, line.Hourly, 24, "every hour of the day is present")
				var sum [2]int64
				for _, hour := range line.Hourly {
					sum[0] += hour.Successes
					sum[1] += hour.Total
				}
				totals[line.ChannelID] = sum
				var timedSum [3]int64
				for _, hour := range line.Hourly {
					timedSum[0] += hour.Timed
					timedSum[1] += hour.Seconds
					timedSum[2] = max(timedSum[2], hour.Slowest)
				}
				times[line.ChannelID] = timedSum
			}
			assert.Equal(t, map[int][2]int64{1: {5, 6}, 2: {1, 1}}, totals)
			assert.Equal(t, map[int][3]int64{1: {3, 360, 200}, 2: {0, 0, 0}}, times,
				"generation times add up across flushes and the longest is kept")

			// 0.1 a second at 720p, 0.2 at 1080p, 0.4 above; reference video
			// seconds cost extra and stay out of the reference request.
			billing := config.GlobalConfig.Get("billing_setting")
			require.NoError(t, config.UpdateConfigFromMap(billing, map[string]string{
				"billing_mode": `{"` + name + `":"tiered_expr"}`,
				"billing_expr": `{"` + name + `":"u(\"resolution\") == \"720p\" ? tier(\"720p\", u(\"seconds\") * 0.1 + u(\"input_video_seconds\") * 0.05) : ` +
					`u(\"resolution\") == \"1080p\" ? tier(\"1080p\", u(\"seconds\") * 0.2) : tier(\"4k\", u(\"seconds\") * 0.4)"}`,
			}))
			exprs := map[int]string{1: `u("resolution") == "720p" ? tier("720p", u("seconds") * 0.08) : tier("1080p", u("seconds") * 0.19)`}
			require.NoError(t, model.LoadModelRouteCostExprs(`{"`+name+`":{"1":"u(\"resolution\") == \"720p\" ? tier(\"720p\", u(\"seconds\") * 0.08) : tier(\"1080p\", u(\"seconds\") * 0.19)"}}`))
			specs := map[string]modelRouteSpec{}
			for _, spec := range modelRouteSpecs(name, nil, map[int]float64{1: 0.3, 2: 0.5}, exprs) {
				specs[spec.Label] = spec
			}
			require.Contains(t, specs, "720p")
			require.Contains(t, specs, "1080p")
			assert.InDelta(t, 0.1, *specs["720p"].Price, 1e-9)
			assert.InDelta(t, 0.08, specs["720p"].Costs[1], 1e-9, "a line priced by usage costs what this option does")
			assert.InDelta(t, 0.5, specs["720p"].Costs[2], 1e-9, "a line with one cost keeps it at every option")
			assert.InDelta(t, 0.2, *specs["1080p"].Price, 1e-9)
			assert.InDelta(t, 0.19, specs["1080p"].Costs[1], 1e-9)
			require.Contains(t, specs, "", "the price's last branch, a value no option names, gets its own row")
			assert.InDelta(t, 0.4, *specs[""].Price, 1e-9)
			assert.Len(t, specs, 3)
		})
	}
}

// TestRouteHoursBeforeTheyWereKeptComeFromFinishedTasks checks the fill of
// past hours: finished tasks of the last days become hourly rows of their
// line, under the model the customer asked for, while hours already kept,
// tasks still running and tasks past retention stay out, and a second run
// adds nothing.
func TestRouteHoursBeforeTheyWereKeptComeFromFinishedTasks(t *testing.T) {
	for _, dialect := range []struct{ kind, env string }{{"sqlite", ""}, {"mysql", "TEST_MYSQL_DSN"}, {"postgres", "TEST_POSTGRES_DSN"}} {
		t.Run(dialect.kind, func(t *testing.T) {
			if dialect.env != "" && os.Getenv(dialect.env) == "" {
				t.Skip("set " + dialect.env + " to run this database")
			}
			db := modelManagementDB(t, dialect.kind, os.Getenv(dialect.env))
			require.NoError(t, db.AutoMigrate(&model.Task{}))
			require.NoError(t, db.Exec("DELETE FROM tasks").Error)
			require.NoError(t, db.Exec("DELETE FROM route_line_stats").Error)
			t.Cleanup(func() {
				db.Exec("DELETE FROM tasks")
				db.Exec("DELETE FROM route_line_stats")
			})
			const hour = int64(3600)
			name := "past-" + dialect.kind
			thisHour := time.Now().Unix() / hour * hour
			kept := thisHour - 2*hour
			require.NoError(t, db.Create(&model.RouteLineStat{ChannelId: 1, ModelName: name, BucketTs: kept, Total: 9, Successes: 9}).Error)

			add := func(channelID int, status model.TaskStatus, finish int64, routed string) {
				task := &model.Task{TaskID: common.GetUUID(), ChannelId: channelID, Status: status, FinishTime: finish,
					SubmitTime: max(finish-90, 0),
					Properties: model.Properties{OriginModelName: name}}
				if routed != "" {
					task.Properties.OriginModelName = "upstream-name"
					task.PrivateData.BillingContext = &model.TaskBillingContext{OriginModelName: routed}
				}
				require.NoError(t, db.Create(task).Error)
			}
			past := thisHour - 30*hour
			add(1, model.TaskStatusSuccess, past+10, name)
			add(1, model.TaskStatusSuccess, past+20, "")
			add(1, model.TaskStatusFailure, past+30, "")
			add(2, model.TaskStatusSuccess, past+40, "")
			add(1, model.TaskStatusSuccess, past+hour+5, "")
			add(1, model.TaskStatusInProgress, 0, "")
			add(1, model.TaskStatusSuccess, kept+5, "")
			add(1, model.TaskStatusSuccess, thisHour-hour+5, "")
			add(1, model.TaskStatusSuccess, thisHour-9*24*hour, "")
			add(0, model.TaskStatusSuccess, past+50, "")

			written, err := model.BackfillRouteLineStats()
			require.NoError(t, err)
			assert.Equal(t, 3, written)
			again, err := model.BackfillRouteLineStats()
			require.NoError(t, err)
			assert.Zero(t, again, "a second run adds nothing")

			read := func() [][7]int64 {
				var rows []model.RouteLineStat
				require.NoError(t, db.Order("bucket_ts, channel_id").Find(&rows).Error)
				got := make([][7]int64, 0, len(rows))
				for _, row := range rows {
					assert.Equal(t, name, row.ModelName)
					got = append(got, [7]int64{int64(row.ChannelId), row.BucketTs, row.Total, row.Successes, row.Timed, row.Seconds, row.Slowest})
				}
				return got
			}
			assert.Equal(t, [][7]int64{
				{1, past, 3, 2, 2, 180, 90},
				{2, past, 1, 1, 1, 90, 90},
				{1, past + hour, 1, 1, 1, 90, 90},
				{1, kept, 9, 9, 0, 0, 0},
			}, read(), "hours from the oldest kept one on are left as they are")

			// The kept hour of the last day has no generation times yet: its
			// one finished task gives them, once.
			changed, err := model.BackfillRouteLineGenerationTimes()
			require.NoError(t, err)
			assert.Equal(t, 1, changed)
			changed, err = model.BackfillRouteLineGenerationTimes()
			require.NoError(t, err)
			assert.Zero(t, changed, "a second run changes nothing")
			assert.Equal(t, [7]int64{1, kept, 9, 9, 1, 90, 90}, read()[3])
		})
	}
}
