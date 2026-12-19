package service

import (
	"testing"
	"time"

	"github.com/QuantumNous/new-api/setting/system_setting"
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
	saved    map[string]int64
}

func newBreakerFixture(serving ...int) *breakerFixture {
	f := &breakerFixture{
		now: time.Date(2026, 12, 17, 16, 0, 0, 0, time.UTC),
		settings: &system_setting.ModelBreakerSettings{
			Enabled:          true,
			FailureThreshold: 10,
			MinMinutes:       5,
			PauseMinutes:     10,
			NotifyEnabled:    true,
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
	}
	return f
}

// fail records n out-of-stock failures on channelID, one every step.
func (f *breakerFixture) fail(channelID int, n int, step time.Duration, userID int) {
	for range n {
		f.b.record(channelID, breakerModel, userID, ModelBreakerOutOfStock)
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

func TestClassifyModelBreakerOutcomeIgnoresLocalErrors(t *testing.T) {
	assert.Equal(t, ModelBreakerOutOfStock, ClassifyModelBreakerOutcome("model_not_found", false))
	assert.Equal(t, ModelBreakerOther, ClassifyModelBreakerOutcome("model_not_found", true))
}

func TestModelBreakerTripsOnlyAfterThresholdAndMinimumSpan(t *testing.T) {
	f := newBreakerFixture(14)

	// Ten failures within 90 seconds: a burst, not an outage.
	f.fail(14, 10, 10*time.Second, 7)
	assert.Empty(t, f.marked)
	assert.False(t, f.b.admit(breakerModel).Refuse)

	// The failures keep coming until five minutes have passed.
	f.fail(14, 25, 10*time.Second, 7)
	require.Equal(t, []string{breakerModel}, f.marked)
	require.Len(t, f.notices, 1)
	assert.Contains(t, f.notices[0], breakerModel)
	assert.Contains(t, f.saved, breakerModel)

	admission := f.b.admit(breakerModel)
	assert.True(t, admission.Refuse)
	assert.GreaterOrEqual(t, admission.RetryAfter, time.Minute)
}

func TestModelBreakerSuccessResetsTheCount(t *testing.T) {
	f := newBreakerFixture(14)

	f.fail(14, 9, time.Minute, 7)
	f.b.record(14, breakerModel, 7, ModelBreakerSuccess)
	f.fail(14, 9, time.Minute, 7)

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

func TestModelBreakerRestartsCountAfterAQuietGap(t *testing.T) {
	f := newBreakerFixture(14)

	f.fail(14, 9, time.Minute, 7)
	f.now = f.now.Add(system_setting.GetModelBreakerSettings().ResetGap() + time.Minute)
	f.fail(14, 5, time.Minute, 7)

	assert.Empty(t, f.marked)
	assert.Equal(t, 5, f.b.pairs[modelBreakerKey{channelID: 14, model: breakerModel}].failures)
}

// A model few people call still trips: on 2026-12-17 nanobanana-2-MF got 8
// no-source answers in one minute and 2 more 23 minutes later, with no success.
func TestModelBreakerTripsOnSparseFailuresWithinTheResetGap(t *testing.T) {
	f := newBreakerFixture(14)

	f.fail(14, 8, 8*time.Second, 7)
	f.now = f.now.Add(23 * time.Minute)
	f.fail(14, 2, 10*time.Second, 7)

	assert.Equal(t, []string{breakerModel}, f.marked)
}

func TestModelBreakerProbeSuccessListsTheModelAgain(t *testing.T) {
	f := newBreakerFixture(14)
	f.fail(14, 10, time.Minute, 7)
	require.Equal(t, []string{breakerModel}, f.marked)

	f.now = f.now.Add(10 * time.Minute)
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

func TestModelBreakerProbeFailurePausesAgain(t *testing.T) {
	f := newBreakerFixture(14)
	f.fail(14, 10, time.Minute, 7)
	f.now = f.now.Add(10 * time.Minute)
	require.True(t, f.b.admit(breakerModel).Probe)

	f.b.record(14, breakerModel, 8, ModelBreakerOutOfStock)

	admission := f.b.admit(breakerModel)
	assert.True(t, admission.Refuse)
	assert.Equal(t, 10*time.Minute, admission.RetryAfter)
	assert.Empty(t, f.unmarked)
}

func TestModelBreakerProbeEndingInAnotherErrorFreesTheSlot(t *testing.T) {
	f := newBreakerFixture(14)
	f.fail(14, 10, time.Minute, 7)
	f.now = f.now.Add(10 * time.Minute)
	require.True(t, f.b.admit(breakerModel).Probe)

	f.b.record(14, breakerModel, 8, ModelBreakerOther)

	assert.True(t, f.b.admit(breakerModel).Probe)
}

func TestModelBreakerPausesOneChannelWhileAnotherServes(t *testing.T) {
	f := newBreakerFixture(14, 11)

	f.fail(14, 10, time.Minute, 7)

	assert.Empty(t, f.marked, "channel 11 still serves the model")
	require.Len(t, f.notices, 1)
	admission := f.b.admit(breakerModel)
	assert.False(t, admission.Refuse)
	assert.Equal(t, []int{14}, admission.Excluded)

	// After the pause one request tests channel 14 instead of skipping it.
	f.now = f.now.Add(10 * time.Minute)
	assert.Empty(t, f.b.admit(breakerModel).Excluded)
	assert.Equal(t, []int{14}, f.b.admit(breakerModel).Excluded)
}

func TestModelBreakerRequiresDistinctUsersWhenSet(t *testing.T) {
	f := newBreakerFixture(14)
	f.settings.MinUsers = 2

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
	f.fail(14, 10, time.Minute, 7)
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

// On 2026-12-19 channel 13 took muse-video-2-MF four times in seven minutes
// and failed each, while channel 14 served it.
func TestModelBreakerPausesALineThatKeepsFailingGenerations(t *testing.T) {
	f := newBreakerFixture(13, 14)
	f.settings.GenerationFailureThreshold = 4

	f.genFail(13, 3, 2*time.Minute, 7)
	assert.Empty(t, f.b.admit(breakerModel).Excluded, "accepted submits between failures do not reset the count")

	f.genFail(13, 1, 2*time.Minute, 7)

	assert.Empty(t, f.marked, "channel 14 still serves the model")
	require.Len(t, f.notices, 1)
	assert.Contains(t, f.notices[0], "生成失败")
	assert.Equal(t, []int{13}, f.b.admit(breakerModel).Excluded)
}

func TestModelBreakerGenerationSuccessResetsTheCount(t *testing.T) {
	f := newBreakerFixture(13, 14)
	f.settings.GenerationFailureThreshold = 4

	f.genFail(13, 3, time.Minute, 7)
	f.b.record(13, breakerModel, 7, ModelBreakerSuccess)
	f.genFail(13, 3, time.Minute, 7)

	assert.Empty(t, f.notices)
	assert.Empty(t, f.b.admit(breakerModel).Excluded)
}

func TestModelBreakerGenerationPauseWaitsForAFinishedTask(t *testing.T) {
	f := newBreakerFixture(13)
	f.settings.GenerationFailureThreshold = 4
	f.genFail(13, 4, time.Minute, 7)
	require.Equal(t, []string{breakerModel}, f.marked)

	f.now = f.now.Add(10 * time.Minute)
	require.True(t, f.b.admit(breakerModel).Probe)
	f.b.record(13, breakerModel, 8, ModelBreakerAccepted)
	assert.Empty(t, f.unmarked, "taking the test task is not a result")
	assert.True(t, f.b.admit(breakerModel).Refuse)

	f.b.record(13, breakerModel, 8, ModelBreakerSuccess)
	assert.Equal(t, []string{breakerModel}, f.unmarked)
}

func TestModelBreakerAcceptedTaskEndsAnOutOfStockPause(t *testing.T) {
	f := newBreakerFixture(14)
	f.fail(14, 10, time.Minute, 7)
	f.now = f.now.Add(10 * time.Minute)
	require.True(t, f.b.admit(breakerModel).Probe)

	f.b.record(14, breakerModel, 8, ModelBreakerAccepted)

	assert.Equal(t, []string{breakerModel}, f.unmarked)
}

func TestModelBreakerIgnoresGenerationFailuresWhenOff(t *testing.T) {
	f := newBreakerFixture(13)
	f.settings.GenerationFailureThreshold = 0

	f.genFail(13, 10, time.Minute, 7)

	assert.Empty(t, f.marked)
	assert.Empty(t, f.b.pairs)
}
