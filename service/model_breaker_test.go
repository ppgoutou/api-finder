package service

import (
	"context"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const breakerModel = "nanobanana-2-MF"

type breakerFixture struct {
	b        *modelBreaker
	now      time.Time
	settings *system_setting.ModelBreakerSettings
	serving  []int
	marked   []string
	unmarked []string
	notices  []string
	digest   []string
	saved    map[string]int64
}

func newBreakerFixture(serving ...int) *breakerFixture {
	f := &breakerFixture{
		now: time.Date(2026, 12, 17, 16, 0, 0, 0, time.UTC),
		settings: &system_setting.ModelBreakerSettings{
			Enabled:              true,
			FailureThreshold:     6,
			MinSpanMinutes:       3,
			ResetMinutes:         120,
			SlowFailureThreshold: 6,
			SlowMinUsers:         2,
			SlowMinSpanMinutes:   60,
			SlowResetMinutes:     1440,
			RetestMinutes:        30,
			TakedownHintHours:    24,
			NotifyEnabled:        true,
		},
		serving: serving,
	}
	f.b = &modelBreaker{
		pairs:    map[modelBreakerKey]*modelBreakerPair{},
		paused:   map[string]*modelBreakerPause{},
		now:      func() time.Time { return f.now },
		settings: func() *system_setting.ModelBreakerSettings { return f.settings },
		serving:  func(string) []int { return f.serving },
		persist:  func(paused map[string]int64) { f.saved = paused },
		mark:     func(name string) { f.marked = append(f.marked, name) },
		unmark:   func(name string) { f.unmarked = append(f.unmarked, name) },
		notify:   func(text string) { f.notices = append(f.notices, text) },
		digest:   func(text string) { f.digest = append(f.digest, text) },
	}
	return f
}

// fail records n failed requests on channelID, one every step.
func (f *breakerFixture) fail(channelID int, n int, step time.Duration, userID int) {
	for range n {
		f.b.record(channelID, breakerModel, userID, ModelBreakerSubmitFailed)
		f.now = f.now.Add(step)
	}
}

func TestIsUpstreamOutOfStock(t *testing.T) {
	cases := []struct {
		raw  string
		want bool
	}{
		{`status_code=503, [user_error:service_unavailable] {"error":{"message":"No available listing sources under current routing policy","type":"new_api_error","code":"model_not_found"}}`, true},
		{`No available channel for model MF-happywan-prime under group auto`, true},
		{`当前分组 default 下对于模型 x 无可用渠道`, true},
		{`status_code=503, error code: 503`, false},
		{`status_code=520, error code: 520`, false},
		{`context deadline exceeded`, false},
		{`prompt contains sensitive words`, false},
	}
	for _, tc := range cases {
		assert.Equal(t, tc.want, IsUpstreamOutOfStock(tc.raw), tc.raw)
	}
}

func TestClassifyModelBreakerOutcome(t *testing.T) {
	cases := []struct {
		raw    string
		status int
		code   string
		local  bool
		want   ModelBreakerOutcome
	}{
		{"model_not_found", 503, "", false, ModelBreakerOutOfStock},
		{"model_not_found", 503, "", true, ModelBreakerOther},
		{"status_code=503, error code: 503", 503, "", false, ModelBreakerSubmitFailed},
		{"status_code=500, something nobody wrote a rule for", 500, "", false, ModelBreakerSubmitFailed},
		// Our wallet at the supplier: every model of the channel, the wallet breaker's job.
		{`status_code=402, {"success":false,"code":"INSUFFICIENT_BALANCE","message":"余额不足"}`, 402, "", false, ModelBreakerOther},
		// The customer's own prompt.
		{`status_code=400, {"success":false,"code":"SENSITIVE_CONTENT","message":"涉及敏感内容，无法提交，请修改重试。"}`, 400, "", false, ModelBreakerOther},
		// A line that cannot take first and last frames says nothing about the rest.
		{"[user_error:no_frames] this line does not take first and last frames", 400, "", false, ModelBreakerOther},
	}
	for _, tc := range cases {
		assert.Equal(t, tc.want, ClassifyModelBreakerOutcome(tc.raw, tc.status, tc.code, tc.local), tc.raw)
	}
}

func TestRecordModelBreakerAttemptCountsARetriedRequestOnce(t *testing.T) {
	f := newBreakerFixture(14)
	saved := defaultModelBreaker
	defaultModelBreaker = f.b
	t.Cleanup(func() { defaultModelBreaker = saved })

	for range 6 {
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		for range 3 {
			RecordModelBreakerAttempt(c, 14, breakerModel, 7, ModelBreakerSubmitFailed)
		}
		f.now = f.now.Add(time.Minute)
	}

	require.Len(t, f.b.pairs[modelBreakerKey{channelID: 14, model: breakerModel}].failures, 6)
	assert.Equal(t, []string{breakerModel}, f.marked, "six requests over five minutes, not eighteen attempts")
}

// One customer's script failing a burst inside a minute or two is not an
// outage: on 2026-12-15 gemini-omni-1.2-flash-MF failed 8 tasks in one minute
// and the next one succeeded.
func TestModelBreakerIgnoresAShortBurst(t *testing.T) {
	f := newBreakerFixture(14)

	f.fail(14, 8, 10*time.Second, 7)

	assert.Empty(t, f.marked)
	assert.False(t, f.b.admit(breakerModel).Refuse)
}

// On 2026-12-17 gpt-image-2-MF failed 13 requests in 7 minutes and stayed
// down for hours.
func TestModelBreakerPausesAfterSixFailuresOverThreeMinutes(t *testing.T) {
	f := newBreakerFixture(14)

	f.fail(14, 6, 30*time.Second, 7)
	assert.Empty(t, f.marked, "six failures over 2.5 minutes")

	f.fail(14, 1, 30*time.Second, 7)
	require.Equal(t, []string{breakerModel}, f.marked)
	require.Len(t, f.notices, 1)
	assert.Contains(t, f.notices[0], "连续 7 个请求失败")
	assert.True(t, strings.HasPrefix(f.notices[0], "🔴 要处理："+breakerModel+" 已停售"), f.notices[0])
	assert.Contains(t, f.notices[0], "5 分钟后放行一个请求试探，失败则间隔逐步加长到 30 分钟")
	assert.Contains(t, f.saved, breakerModel)

	admission := f.b.admit(breakerModel)
	assert.True(t, admission.Refuse)
	assert.Equal(t, 5*time.Minute-30*time.Second, admission.RetryAfter, "tripped 30 s ago, first test after 5 minutes")
}

func TestModelBreakerSuccessResetsTheCount(t *testing.T) {
	f := newBreakerFixture(14)

	f.fail(14, 5, time.Minute, 7)
	f.b.record(14, breakerModel, 7, ModelBreakerSuccess)
	f.fail(14, 5, time.Minute, 7)

	assert.Empty(t, f.marked)
}

func TestModelBreakerIgnoresOtherFailures(t *testing.T) {
	f := newBreakerFixture(14)

	for range 30 {
		f.b.record(14, breakerModel, 7, ModelBreakerOther)
		f.now = f.now.Add(time.Minute)
	}

	assert.Empty(t, f.marked)
	assert.Empty(t, f.b.pairs)
}

func TestModelBreakerFastRuleRestartsAfterAQuietGap(t *testing.T) {
	f := newBreakerFixture(14)
	f.settings.SlowFailureThreshold = 0

	f.fail(14, 5, time.Minute, 7)
	f.now = f.now.Add(121 * time.Minute)
	f.fail(14, 5, time.Minute, 7)

	assert.Empty(t, f.marked)
}

// magi-2-12s-AM failed requests of four users hours apart from 2026-12-02
// 23:06; the slow rule pauses it while the fast rule keeps restarting.
func TestModelBreakerSlowRulePausesARarelyUsedModel(t *testing.T) {
	f := newBreakerFixture(13)

	for i := range 6 {
		f.fail(13, 1, 0, 7+i%2)
		f.now = f.now.Add(3 * time.Hour)
	}

	require.Equal(t, []string{breakerModel}, f.marked)
	assert.Contains(t, f.notices[0], "2 个用户")
}

func TestModelBreakerSlowRuleNeedsTwoUsers(t *testing.T) {
	f := newBreakerFixture(13)

	for range 10 {
		f.fail(13, 1, 0, 7)
		f.now = f.now.Add(3 * time.Hour)
	}

	assert.Empty(t, f.marked)
}

func TestModelBreakerSlowRuleForgetsAfterADayOfQuiet(t *testing.T) {
	f := newBreakerFixture(13)

	f.fail(13, 3, 3*time.Hour, 7)
	f.now = f.now.Add(25 * time.Hour)
	f.fail(13, 3, 3*time.Hour, 8)

	assert.Empty(t, f.marked)
}

func TestModelBreakerProbeSuccessListsTheModelAgain(t *testing.T) {
	f := newBreakerFixture(14)
	f.fail(14, 6, time.Minute, 7)
	require.Equal(t, []string{breakerModel}, f.marked)

	f.now = f.now.Add(30 * time.Minute)
	first := f.b.admit(breakerModel)
	second := f.b.admit(breakerModel)
	assert.True(t, first.Probe)
	assert.True(t, second.Refuse, "only one request tests the model")

	f.b.record(14, breakerModel, 8, ModelBreakerSuccess)

	assert.Equal(t, []string{breakerModel}, f.unmarked)
	assert.NotContains(t, f.saved, breakerModel)
	assert.Len(t, f.notices, 2)
	admission := f.b.admit(breakerModel)
	assert.False(t, admission.Refuse)
	assert.Empty(t, admission.Excluded)
}

// Each failed test lengthens the wait for the next: 5, 15, then the setting.
func TestModelBreakerProbeFailurePausesLongerEachTime(t *testing.T) {
	f := newBreakerFixture(14)
	f.fail(14, 6, time.Minute, 7)

	// A request already under way when the model was paused is no test.
	f.b.record(14, breakerModel, 9, ModelBreakerSubmitFailed)
	assert.Equal(t, 5*time.Minute, f.b.admit(breakerModel).RetryAfter)

	for _, wait := range []time.Duration{15 * time.Minute, 30 * time.Minute, 30 * time.Minute} {
		f.now = f.now.Add(f.b.admit(breakerModel).RetryAfter)
		require.True(t, f.b.admit(breakerModel).Probe)
		f.b.record(14, breakerModel, 8, ModelBreakerSubmitFailed)

		admission := f.b.admit(breakerModel)
		assert.True(t, admission.Refuse)
		assert.Equal(t, wait, admission.RetryAfter)
	}
	assert.Empty(t, f.unmarked)

	// A shorter setting caps the steps.
	f.settings.RetestMinutes = 10
	assert.Equal(t, 5*time.Minute, f.settings.RetestAfter(0))
	assert.Equal(t, 10*time.Minute, f.settings.RetestAfter(1))
}

func TestModelBreakerChannelPauseLengthensAfterAFailedTest(t *testing.T) {
	f := newBreakerFixture(14, 11)
	f.fail(14, 6, time.Minute, 7) // tripped one minute ago

	f.now = f.now.Add(3 * time.Minute)
	assert.Equal(t, []int{14}, f.b.admit(breakerModel).Excluded)
	f.now = f.now.Add(time.Minute)
	require.Empty(t, f.b.admit(breakerModel).Excluded, "tested after 5 minutes")
	f.b.record(14, breakerModel, 8, ModelBreakerSubmitFailed)

	f.now = f.now.Add(14 * time.Minute)
	assert.Equal(t, []int{14}, f.b.admit(breakerModel).Excluded)
	f.now = f.now.Add(time.Minute)
	assert.Empty(t, f.b.admit(breakerModel).Excluded, "tested again after 15 minutes")
}

func TestModelBreakerProbeEndingInAnotherErrorFreesTheSlot(t *testing.T) {
	f := newBreakerFixture(14)
	f.fail(14, 6, time.Minute, 7)
	f.now = f.now.Add(30 * time.Minute)
	require.True(t, f.b.admit(breakerModel).Probe)

	f.b.record(14, breakerModel, 8, ModelBreakerOther)

	assert.True(t, f.b.admit(breakerModel).Probe)
}

// magi-2-AM failed every test from 2026-11-27 and was taken down by hand.
func TestModelBreakerSuggestsATakedownOnceAfterADay(t *testing.T) {
	f := newBreakerFixture(13)
	f.fail(13, 6, time.Minute, 7)
	require.Len(t, f.notices, 1)

	for range 50 {
		f.now = f.now.Add(30 * time.Minute)
		require.True(t, f.b.admit(breakerModel).Probe)
		f.b.record(13, breakerModel, 8, ModelBreakerSubmitFailed)
	}

	require.Len(t, f.notices, 2, "one takedown notice, not one per test")
	assert.Contains(t, f.notices[1], "建议下架")
	assert.Contains(t, f.notices[1], "24 小时")
}

func TestModelBreakerPausesOneChannelWhileAnotherServes(t *testing.T) {
	f := newBreakerFixture(14, 11)

	f.fail(14, 6, time.Minute, 7)

	assert.Empty(t, f.marked, "channel 11 still serves the model")
	assert.Empty(t, f.notices, "nobody has to act while another channel serves")
	require.Len(t, f.digest, 1)
	assert.Contains(t, f.digest[0], "请求已改走其他渠道")
	admission := f.b.admit(breakerModel)
	assert.False(t, admission.Refuse)
	assert.Equal(t, []int{14}, admission.Excluded)

	// After the pause one request tests channel 14 instead of skipping it.
	f.now = f.now.Add(30 * time.Minute)
	assert.Empty(t, f.b.admit(breakerModel).Excluded)
	assert.Equal(t, []int{14}, f.b.admit(breakerModel).Excluded)
}

func TestModelBreakerRequiresDistinctUsersWhenSet(t *testing.T) {
	f := newBreakerFixture(14)
	f.settings.MinUsers = 2
	f.settings.SlowFailureThreshold = 0

	f.fail(14, 12, time.Minute, 7)
	assert.Empty(t, f.marked)

	f.fail(14, 1, time.Minute, 8)
	assert.Equal(t, []string{breakerModel}, f.marked)
}

func TestModelBreakerDoesNothingWhenDisabled(t *testing.T) {
	f := newBreakerFixture(14)
	f.settings.Enabled = false

	f.fail(14, 20, time.Minute, 7)

	assert.Empty(t, f.marked)
	assert.Empty(t, f.b.pairs)
}

func TestModelBreakerClearForgetsAPause(t *testing.T) {
	f := newBreakerFixture(14)
	f.fail(14, 6, time.Minute, 7)
	require.True(t, f.b.admit(breakerModel).Refuse)

	f.b.clear(breakerModel)

	assert.False(t, f.b.admit(breakerModel).Refuse)
	assert.NotContains(t, f.saved, breakerModel)
}

func TestModelBreakerTestsAPausedModelRightAfterRestart(t *testing.T) {
	f := newBreakerFixture(14)
	f.settings.AutoPaused = map[string]int64{breakerModel: f.now.Add(-time.Hour).Unix()}

	assert.True(t, f.b.admit(breakerModel).Probe)
	assert.True(t, f.b.admit(breakerModel).Refuse)
}

// genFail records n tasks that channelID took and then failed, one every step.
func (f *breakerFixture) genFail(channelID int, n int, step time.Duration, userID int) {
	for range n {
		f.b.record(channelID, breakerModel, userID, ModelBreakerAccepted)
		f.b.record(channelID, breakerModel, userID, ModelBreakerGenerationFailed)
		f.now = f.now.Add(step)
	}
}

func TestClassifyTaskFailureOutcomeSkipsCustomerCausedFailures(t *testing.T) {
	cases := []struct {
		reason string
		want   ModelBreakerOutcome
	}{
		{"任务请求失败，请直接重新提交", ModelBreakerGenerationFailed},
		{"render_cluster_failed: 无法生成，请重试。当前渲染算力波动或长视频生成超时，本次未扣费，请直接重新提交", ModelBreakerGenerationFailed},
		{"内容审核未通过，请修改提示词或参考素材后再试。", ModelBreakerOther},
		{"The request failed because the input video 'content[0]' may contain real person. Request id: 1", ModelBreakerOther},
	}
	for _, tc := range cases {
		assert.Equal(t, tc.want, ClassifyTaskFailureOutcome(tc.reason, 120), tc.reason)
	}
}

// A route ranks its lines by success rate, which a customer's rejected prompt
// must not lower.
func TestRouteSuccessRateCountsOnlyTheLinesOwnFailures(t *testing.T) {
	truncate(t)
	const channelID, name = 9101, "route-outcome-model"
	finish := func(status model.TaskStatus, reason string) {
		task := &model.Task{TaskID: "task_route_outcome", ChannelId: channelID, Status: status, FailReason: reason,
			SubmitTime: 1000, FinishTime: 1120, Properties: model.Properties{OriginModelName: name}}
		finalizeTerminalTask(context.Background(), &scriptedPollingAdaptor{}, task, &relaycommon.TaskInfo{})
	}

	finish(model.TaskStatusSuccess, "")
	finish(model.TaskStatusFailure, "内容审核未通过，请修改提示词或参考素材后再试。")
	assert.Equal(t, model.RouteSuccess{Successes: 1, Total: 1}, model.ModelRouteSuccess(channelID, name))
	finish(model.TaskStatusFailure, "任务请求失败，请直接重新提交")
	assert.Equal(t, model.RouteSuccess{Successes: 1, Total: 2}, model.ModelRouteSuccess(channelID, name))
}

// On 2026-12-19 channel 13 took muse-video-2-MF four times in seven minutes
// and failed each, while channel 14 served it.
func TestModelBreakerCountsGenerationFailuresWithSubmitFailures(t *testing.T) {
	f := newBreakerFixture(13, 14)

	f.genFail(13, 4, 2*time.Minute, 7)
	assert.Empty(t, f.b.admit(breakerModel).Excluded, "accepted submits between failures do not reset the count")

	f.fail(13, 1, time.Minute, 7)
	f.genFail(13, 1, time.Minute, 7)

	assert.Empty(t, f.marked, "channel 14 still serves the model")
	require.Len(t, f.digest, 1)
	assert.Contains(t, f.digest[0], "生成失败")
	assert.Equal(t, []int{13}, f.b.admit(breakerModel).Excluded)
}

func TestModelBreakerGenerationPauseWaitsForAFinishedTask(t *testing.T) {
	f := newBreakerFixture(13)
	f.genFail(13, 6, time.Minute, 7)
	require.Equal(t, []string{breakerModel}, f.marked)

	f.now = f.now.Add(30 * time.Minute)
	require.True(t, f.b.admit(breakerModel).Probe)
	f.b.record(13, breakerModel, 8, ModelBreakerAccepted)
	assert.Empty(t, f.unmarked, "taking the test task is not a result")
	assert.True(t, f.b.admit(breakerModel).Refuse)

	f.b.record(13, breakerModel, 8, ModelBreakerSuccess)
	assert.Equal(t, []string{breakerModel}, f.unmarked)
}

func TestModelBreakerAcceptedTaskEndsASubmitPause(t *testing.T) {
	f := newBreakerFixture(14)
	f.fail(14, 6, time.Minute, 7)
	f.now = f.now.Add(30 * time.Minute)
	require.True(t, f.b.admit(breakerModel).Probe)

	f.b.record(14, breakerModel, 8, ModelBreakerAccepted)

	assert.Equal(t, []string{breakerModel}, f.unmarked)
}

// The run digest covers fixed periods from Beijing midnight, and repeated
// notes are shown once with their count.
func TestFeishuDigestWindowAndNotes(t *testing.T) {
	now := time.Date(2026, 12, 20, 12, 30, 0, 0, time.UTC) // 20:30 in Beijing
	start, end := FeishuDigestWindow(now, 4*time.Hour)
	assert.Equal(t, "12-20 16:00", FeishuClock(start, "01-02 15:04"))
	assert.Equal(t, "12-20 20:00", FeishuClock(end, "01-02 15:04"))
	start, end = FeishuDigestWindow(time.Date(2026, 12, 20, 16, 10, 0, 0, time.UTC), 4*time.Hour) // 00:10 next day
	assert.Equal(t, "12-20 20:00", FeishuClock(start, "01-02 15:04"))
	assert.Equal(t, "12-21 00:00", FeishuClock(end, "01-02 15:04"))

	TakeFeishuDigestNotes()
	AddFeishuDigestNote("#13 对 muse 熔断")
	AddFeishuDigestNote("a")
	AddFeishuDigestNote("#13 对 muse 熔断")
	assert.Equal(t, []string{"#13 对 muse 熔断 ×2", "a"}, TakeFeishuDigestNotes())
	assert.Empty(t, TakeFeishuDigestNotes())
}
