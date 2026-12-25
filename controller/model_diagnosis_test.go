package controller

import (
	"fmt"
	"net/http"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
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

// TestModelDiagnosisComparesTheDayWithTheLastRequests checks how the last 24
// hours and the last 20 requests decide together.
func TestModelDiagnosisComparesTheDayWithTheLastRequests(t *testing.T) {
	rules := system_setting.DefaultModelDiagnosisSettings()
	ones := func(count int) string { return strings.Repeat("1", count) }
	for _, test := range []struct{ name, results, severity, state string }{
		{"both windows fail", strings.Repeat("0011", 30), model.ModelIssueCritical, "ongoing"},
		{"only the last requests fail", ones(200) + "11110000111111111100", model.ModelIssueWarning, "new"},
		{"failed earlier, fine since", strings.Repeat("01", 40) + ones(20), model.ModelIssueRecovering, "recovering"},
		{"ten successes in a row end a bad run", strings.Repeat("0", 40) + ones(10), model.ModelIssueRecovering, "recovering"},
		{"healthy", ones(100) + "0" + ones(10), "", ""},
		{"two failures are chance", "0" + ones(5) + "0", "", ""},
		{"few requests, mostly failing", "0010", model.ModelIssueWarning, "few"},
		{"few requests, mostly fine", "000111111", "", ""},
		{"exactly the limit is fine", strings.Repeat("11110", 20), "", ""},
		{"no requests", "", "", ""},
	} {
		attempts := make([]lineAttempt, len(test.results))
		for i := range attempts {
			attempts[i].OK = test.results[i] == '1'
		}
		severity, state := judgeStability(attempts, &rules)
		assert.Equal(t, test.severity, severity, test.name)
		assert.Equal(t, test.state, state, test.name)
	}
}

// TestModelDiagnosisFindsAndClosesIssues runs whole checks on stored
// requests, prices and routes.
func TestModelDiagnosisFindsAndClosesIssues(t *testing.T) {
	for _, dialect := range []struct{ kind, env string }{{"sqlite", ""}, {"mysql", "TEST_MYSQL_DSN"}, {"postgres", "TEST_POSTGRES_DSN"}} {
		t.Run(dialect.kind, func(t *testing.T) {
			if dialect.env != "" && os.Getenv(dialect.env) == "" {
				t.Skip("set " + dialect.env + " to run this database")
			}
			testModelDiagnosis(t, dialect.kind, os.Getenv(dialect.env))
		})
	}
}

func testModelDiagnosis(t *testing.T, kind, dsn string) {
	modelManagementDB(t, kind, dsn)
	require.NoError(t, model.DB.AutoMigrate(&model.Task{}, &model.Log{}, &model.ModelIssue{}))
	// The table keeps its shape when a node starts again.
	require.NoError(t, model.DB.AutoMigrate(&model.ModelIssue{}))
	service.InitHttpClient()
	ratios := ratio_setting.GroupRatio2JSONString()
	settings := *system_setting.GetModelDiagnosisSettings()
	t.Cleanup(func() {
		_ = model.LoadModelRoutes("")
		_ = model.LoadModelRouteCosts("")
		_ = model.LoadModelRouteCostExprs("")
		_ = ratio_setting.UpdateGroupRatioByJSONString(ratios)
		*system_setting.GetModelDiagnosisSettings() = settings
	})
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1.25,"vip":1.15}`))
	require.NoError(t, ratio_setting.UpdateModelPriceByJSONString(`{"flaky":1,"thin":1,"gone":1}`))
	billing := map[string]string{
		"billing_mode": `{"clips":"tiered_expr"}`,
		"billing_expr": `{"clips":"u(\"resolution\") == \"720p\" ? tier(\"720p\", u(\"seconds\") * 0.1) : tier(\"4k\", u(\"seconds\") * 0.4)"}`,
	}
	require.NoError(t, config.UpdateConfigFromMap(config.GlobalConfig.Get("billing_setting"), billing))
	for id, models := range map[int]string{1: "flaky,thin,clips", 2: "flaky"} {
		channel := &model.Channel{Id: id, Type: 1, Key: "k", Status: common.ChannelStatusEnabled, Name: fmt.Sprintf("supplier %d", id), Group: "default,vip", Models: models}
		require.NoError(t, model.DB.Create(channel).Error)
		require.NoError(t, channel.AddAbilities(nil))
	}
	require.NoError(t, model.DB.Create(&model.Model{ModelName: "gone", Status: model.ModelStatusEnabled}).Error)

	now := time.Now()
	number := 0
	task := func(name string, channelID int, minutesAgo int, reason string) {
		number++
		at := now.Unix() - int64(minutesAgo)*60
		row := &model.Task{TaskID: fmt.Sprintf("task_%d", number), UserId: number, ChannelId: channelID, Status: model.TaskStatusSuccess,
			CreatedAt: at - 90, SubmitTime: at - 90, FinishTime: at, Properties: model.Properties{OriginModelName: name}}
		row.PrivateData.Execution = &model.TaskExecutionSnapshot{RequestID: fmt.Sprintf("req_%d", number)}
		if reason != "" {
			row.Status, row.FailReason = model.TaskStatusFailure, reason
		}
		require.NoError(t, model.DB.Create(row).Error)
	}
	failure := func(name string, channelID int, request, content, other string) {
		require.NoError(t, model.LOG_DB.Create(&model.Log{Type: model.LogTypeError, CreatedAt: now.Unix() - 60, ModelName: name, ChannelId: channelID, RequestId: request, Content: content, Other: other}).Error)
	}
	// Channel 1 fails half its requests; channel 2 is fine.
	for i := range 40 {
		reason := ""
		if i%2 == 0 {
			reason = "upstream returned: service temporarily unavailable"
		}
		task("flaky", 1, 60+i, reason)
		task("flaky", 2, 60+i, "")
	}
	// The customers' own mistakes do not count on the line, and an error log
	// of a request that ended as a task on the same line is one failure.
	for i := range 6 {
		failure("flaky", 1, fmt.Sprintf("bad_%d", i), "[user_error:invalid_resolution] resolution is not supported", "")
	}
	failure("flaky", 1, "req_1", "upstream returned: service temporarily unavailable", "")
	task("old", 1, 26*60, "upstream returned: service temporarily unavailable")
	// A listed model no channel serves is still called; a typo is not one.
	failure("gone", 0, "none_1", "no available channel", `{"error_code":"model_not_found"}`)
	failure("tpyo", 0, "none_2", "no available channel", `{"error_code":"model_not_found"}`)

	costs := func(raw string) {
		t.Helper()
		require.NoError(t, writeOnboardingOption(onboardingMarkupOption, map[string]any{}))
		var markups map[string]any
		require.NoError(t, common.UnmarshalJsonStr(raw, &markups))
		require.NoError(t, writeOnboardingOption(onboardingMarkupOption, markups))
	}
	// thin costs its supplier price before the group ratio: 13% at VIP.
	costs(`{"thin":{"base_price":1,"per_request":0}}`)

	check := func(at time.Time) map[string]modelIssueView {
		t.Helper()
		_, err := runModelDiagnosis(at)
		require.NoError(t, err)
		var response struct {
			Success bool
			Data    struct{ Issues []modelIssueView }
		}
		modelManagementRequest(t, GetModelDiagnosis, http.MethodGet, "/", nil, &response)
		require.True(t, response.Success)
		issues := map[string]modelIssueView{}
		for _, issue := range response.Data.Issues {
			issues[fmt.Sprintf("%s/%s/%d", issue.Topic, issue.ModelName, issue.ChannelId)] = issue
		}
		return issues
	}
	post := func(handler gin.HandlerFunc, body any) bool {
		t.Helper()
		var response struct{ Success bool }
		modelManagementRequest(t, handler, http.MethodPost, "/", body, &response)
		return response.Success
	}

	issues := check(now)
	flaky, found := issues["unstable/flaky/1"]
	require.True(t, found)
	assert.Equal(t, model.ModelIssueCritical, flaky.Severity)
	assert.Equal(t, 20, flaky.Evidence.Successes)
	assert.Equal(t, 20, flaky.Evidence.Failures, "customer errors and repeats of one request are left out")
	assert.Equal(t, 6, flaky.Evidence.Excluded)
	assert.Len(t, flaky.Evidence.Recent, 20)
	assert.Len(t, flaky.Evidence.Lines, 2)
	assert.NotContains(t, issues, "unstable/flaky/2")
	assert.NotContains(t, issues, "unstable/old/1", "a failure a day old does not count")
	assert.Contains(t, issues, "customer_error/flaky/0")
	assert.Contains(t, issues, "no_line/gone/0")
	assert.NotContains(t, issues, "no_line/tpyo/0")

	// The same problem keeps its row.
	again := check(now)["unstable/flaky/1"]
	assert.Equal(t, flaky.Id, again.Id)
	assert.Equal(t, flaky.FirstSeenAt, again.FirstSeenAt)

	// Ignored until the data changes, it stays away while the data is the
	// same and until its time when hours were given.
	require.True(t, post(IgnoreModelDiagnosis, map[string]any{"id": flaky.Id}))
	assert.Equal(t, model.ModelIssueIgnored, check(now)["unstable/flaky/1"].Status)
	require.True(t, post(IgnoreModelDiagnosis, map[string]any{"id": flaky.Id, "restore": true}))
	assert.Equal(t, model.ModelIssueOpen, check(now)["unstable/flaky/1"].Status)
	require.True(t, post(IgnoreModelDiagnosis, map[string]any{"id": flaky.Id, "hours": 1}))
	assert.Equal(t, model.ModelIssueIgnored, check(now.Add(time.Minute))["unstable/flaky/1"].Status)
	assert.Equal(t, model.ModelIssueOpen, check(now.Add(2 * time.Hour))["unstable/flaky/1"].Status)
	assert.False(t, post(IgnoreModelDiagnosis, map[string]any{"id": 999999}))

	// An issue that got more urgent shows again although it was ignored.
	require.NoError(t, model.DB.Model(&model.ModelIssue{}).Where("id = ?", flaky.Id).Update("severity", model.ModelIssueNotice).Error)
	require.True(t, post(IgnoreModelDiagnosis, map[string]any{"id": flaky.Id, "hours": 24}))
	assert.Equal(t, model.ModelIssueOpen, check(now)["unstable/flaky/1"].Status)

	// Once it stops triggering, an unstable line is recovering for two hours.
	later := now.Add(26 * time.Hour)
	require.NoError(t, model.DB.Model(&model.ModelIssue{}).Where("id = ?", flaky.Id).Update("last_seen_at", later.Unix()-600).Error)
	assert.Equal(t, model.ModelIssueRecovering, check(later)["unstable/flaky/1"].Severity)
	assert.NotContains(t, check(later.Add(3*time.Hour)), "unstable/flaky/1")

	// Pausing the line handles it at once.
	require.Contains(t, check(now), "unstable/flaky/1")
	require.NoError(t, saveModelRoute("flaky", model.ModelRoute{Lines: []model.ModelRouteLine{{ChannelID: 1, Off: true}}}))
	assert.NotContains(t, check(now), "unstable/flaky/1")

	// A model without a stored route is routed too: with its other line off
	// it has no backup.
	require.NoError(t, saveModelRoute("flaky", model.ModelRoute{Mode: model.RouteModeDefault}))
	assert.NotContains(t, check(now), "single_line/flaky/1")
	require.NoError(t, model.DB.Model(&model.Channel{}).Where("id = ?", 2).Update("status", common.ChannelStatusManuallyDisabled).Error)
	assert.Contains(t, check(now), "single_line/flaky/1")

	// Its own floor is kept on its route, although none was stored.
	require.NotContains(t, model.GetModelRoutes(), "flaky")
	require.True(t, post(SetModelDiagnosisFloor, map[string]any{"model_name": "flaky", "percent": 5}))
	floor, routed := model.ModelRouteMinMargin("flaky")
	assert.True(t, routed)
	assert.InDelta(t, 0.05, floor, 1e-9)
}

const diagnosisTestPluginSource = `
export const meta = {
	apiVersion: 1,
	key: "diagnosis",
	name: "Diagnosis",
	version: "1.0.0",
	author: {name: "Test"},
	models: ["clips", "reel"],
	fetchMode: "per_task",
	usageSchema: {
		seconds: {type: "number", unit: "second", description: "Video"},
		input_video_seconds: {type: "number", unit: "second", description: "Input video"},
		resolution: {enum: ["720p", "2K", "4k"], description: "Resolution"},
	},
};
export function buildSubmitRequest() { return {}; }
export function parseSubmitResponse() { return {}; }
export function buildQueryRequest() { return {}; }
export function parseTaskResult() { return {}; }
`

// TestModelDiagnosisRaisesPricesToTheFloor offers a markup that lifts every
// group and option to the floor, and nothing for a price it cannot raise.
func TestModelDiagnosisRaisesPricesToTheFloor(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	ratios := ratio_setting.GroupRatio2JSONString()
	floor := system_setting.GetModelRouteSettings().MinMarginPercent
	system_setting.GetModelRouteSettings().MinMarginPercent = 20
	t.Cleanup(func() {
		_ = ratio_setting.UpdateGroupRatioByJSONString(ratios)
		system_setting.GetModelRouteSettings().MinMarginPercent = floor
	})
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1.25,"vip":1.15}`))
	require.NoError(t, model.DB.AutoMigrate(&model.TaskPlugin{}))
	require.NoError(t, model.SaveTaskPlugin(&model.TaskPlugin{Key: "diagnosis", APIVersion: 1, Version: "1.0.0", Source: diagnosisTestPluginSource, SourceHash: "diagnosis-1", Enabled: true}))
	require.NoError(t, model.ActivateTaskPlugin("diagnosis", "1.0.0"))
	require.NoError(t, syncTaskPluginsOnce())
	t.Cleanup(func() { jsplugin.DefaultRegistry.Unregister("diagnosis") })
	require.NoError(t, model.UpdateOption("ModelPrice", `{"fixed":1}`))
	expression := `u("resolution") == "720p" ? tier("720p", u("seconds") * 0.1) : tier("4k", (u("seconds") + u("input_video_seconds")) * 0.4)`
	billing, err := common.Marshal(map[string]string{"clips": expression, "chat": `tier("base", p * 2 + c * 8)`})
	require.NoError(t, err)
	require.NoError(t, model.UpdateOption("billing_setting.billing_expr", string(billing)))
	require.NoError(t, model.UpdateOption("billing_setting.billing_mode", `{"clips":"tiered_expr","chat":"tiered_expr"}`))
	channel := &model.Channel{Id: 1, Type: 1, Key: "k", Status: common.ChannelStatusEnabled, Name: "supplier", Group: "default,vip", Models: "fixed,clips,chat"}
	require.NoError(t, model.DB.Create(channel).Error)
	require.NoError(t, channel.AddAbilities(nil))

	preview := func(name string) (repriceProposal, bool) {
		t.Helper()
		var response struct {
			Success bool
			Data    repriceProposal
		}
		modelManagementRequest(t, PreviewModelDiagnosisReprice, http.MethodGet, "/?model_name="+name, nil, &response)
		return response.Data, response.Success
	}
	for _, name := range []string{"fixed", "clips"} {
		proposal, ok := preview(name)
		require.True(t, ok, name)
		assert.InDelta(t, 0.2, proposal.Floor, 1e-9)
		vip := slices.IndexFunc(proposal.Rows, func(row repriceRow) bool { return row.Group == "vip" })
		require.GreaterOrEqual(t, vip, 0)
		assert.InDelta(t, 1-1/1.15, proposal.Rows[vip].MarginBefore, 1e-5)
		for _, row := range proposal.Rows {
			assert.GreaterOrEqual(t, row.MarginAfter, 0.2, "%s %s %s", name, row.Spec, row.Group)
			assert.Less(t, row.MarginAfter, 0.28, "%s %s %s", name, row.Spec, row.Group)
		}
		// Saved, the markup leaves nothing to raise.
		var saved struct {
			Success bool
			Message any
		}
		modelManagementRequest(t, SetOnboardingPriceMarkup, http.MethodPut, "/", map[string]any{"model_name": name, "tiers": proposal.Tiers, "per_request": proposal.PerRequest}, &saved)
		require.True(t, saved.Success, "%s: %v", name, saved.Message)
		_, ok = preview(name)
		assert.False(t, ok, name)
	}
	_, ok := preview("chat")
	assert.False(t, ok, "a token price is changed on the prices page")

	// The price ends on 720p and the cost on 4K. The plugin lists every
	// resolution, so each is compared with itself and never one branch with
	// the other; "2K" is found under the spelling the plugin declares.
	price := `u("resolution") == "4k" ? tier("4k", u("seconds") * 0.5) : u("resolution") == "2K" ? tier("2K", u("seconds") * 0.25) : tier("720p", u("seconds") * 0.1)`
	cost := `u("resolution") == "720p" ? tier("720p", u("seconds") * 0.08) : u("resolution") == "2K" ? tier("2K", u("seconds") * 0.2) : tier("4k", u("seconds") * 0.4)`
	billing, err = common.Marshal(map[string]string{"reel": price})
	require.NoError(t, err)
	require.NoError(t, model.UpdateOption("billing_setting.billing_mode", `{}`))
	require.NoError(t, model.UpdateOption("billing_setting.billing_expr", string(billing)))
	require.NoError(t, model.UpdateOption("billing_setting.billing_mode", `{"reel":"tiered_expr"}`))
	costs := map[string]float64{}
	for _, spec := range modelRouteSpecs("reel", nil, map[int]float64{1: 0.4}, map[int]string{1: cost}) {
		require.NotNil(t, spec.Price)
		costs[spec.Label] = spec.Costs[1]
		assert.InDelta(t, 0.2, 1-spec.Costs[1]/(*spec.Price), 1e-9, spec.Label)
	}
	assert.Equal(t, map[string]float64{"720p": 0.08, "2K": 0.2, "4k": 0.4}, costs)
	lower, ok := model.ExpressionRequestCost(cost, map[string]any{"seconds": 1.0, "resolution": "2k"})
	require.True(t, ok)
	assert.InDelta(t, 0.2, lower, 1e-9, "a request read in lower case costs its own tier")

	// A withdrawn option is no longer sold, so it is not priced either.
	require.NoError(t, model.UpdateOption("ModelWithdrawnOptions", `{"reel":{"resolution":["4k"]}}`))
	t.Cleanup(func() { _ = model.UpdateOption("ModelWithdrawnOptions", "{}") })
	labels := []string{}
	for _, spec := range modelRouteSpecs("reel", nil, map[int]float64{1: 0.4}, map[int]string{1: cost}) {
		labels = append(labels, spec.Label)
	}
	assert.ElementsMatch(t, []string{"720p", "2K"}, labels)

	// A model sold for video cards alone is judged by what its cards bring
	// in, once for every group: $1.50 for 10 cards and 2 extra ones is
	// $0.125 a card. 720p earns the 20% floor exactly, 2K falls under it.
	cardSetting := operation_setting.GetVideoCardSetting()
	previousCards := *cardSetting
	t.Cleanup(func() { *cardSetting = previousCards })
	*cardSetting = operation_setting.VideoCardSetting{Enabled: true,
		Pool:  map[string]operation_setting.VideoCardPoolModel{"reel": {TestersOnly: true, ResolutionCards: map[string]int{"720p": 1, "2k": 2, "4k": 3}}},
		Packs: []operation_setting.VideoCardPack{{Cards: 10, PriceUSD: 1.5, NewUserBonus: 1, USDTBonus: 1}}}
	rules := *system_setting.GetModelDiagnosisSettings()
	rules.MarginBelowPoints = 0
	cardCost := `u("resolution") == "720p" ? tier("720p", u("seconds") * 0.1) : tier("2K", u("seconds") * 0.24)`
	input := &diagnosisInput{Rules: &rules,
		Channels: []*model.Channel{{Id: 2, Status: common.ChannelStatusEnabled, Name: "cards", Group: "default,vip", Models: "reel"}},
		Costs:    map[string]map[int]float64{"reel": {2: 0.24}}, Exprs: map[string]map[int]string{"reel": {2: cardCost}}}
	ofReel := func(findings []diagnosisFinding) []diagnosisFinding {
		return slices.DeleteFunc(findings, func(finding diagnosisFinding) bool { return finding.issue.ModelName != "reel" })
	}
	assert.Empty(t, ofReel(input.diagnoseMargins()), "nobody pays its wallet price, so no group margin is reported")
	found := ofReel(input.diagnoseCardMargins())
	require.Len(t, found, 1)
	assert.Equal(t, diagnosisCardMargin, found[0].issue.Topic)
	assert.Equal(t, model.ModelIssueWarning, found[0].issue.Severity)
	require.Len(t, found[0].evidence.CardMargins, 2)
	assert.Equal(t, "720p", found[0].evidence.CardMargins[0].Spec)
	assert.Equal(t, 1, found[0].evidence.CardMargins[0].Cards)
	assert.InDelta(t, 0.2, found[0].evidence.CardMargins[0].Margin, 1e-9)
	assert.Equal(t, "2K", found[0].evidence.CardMargins[1].Spec)
	assert.Equal(t, 2, found[0].evidence.CardMargins[1].Cards)
	assert.InDelta(t, 0.04, found[0].evidence.CardMargins[1].Margin, 1e-9)

	// A pool model still sold for balance keeps its group margins beside
	// the one of its cards.
	cardSetting.Pool["reel"] = operation_setting.VideoCardPoolModel{ResolutionCards: map[string]int{"720p": 1, "2k": 2}}
	wallet := ofReel(input.diagnoseMargins())
	require.Len(t, wallet, 1)
	assert.Equal(t, diagnosisMargin, wallet[0].issue.Topic)
	assert.Len(t, ofReel(input.diagnoseCardMargins()), 1)
}
