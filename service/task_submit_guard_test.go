package service

import (
	"net/http"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/constant"
	taskdto "github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/pkg/usererror"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/setting/system_setting"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func newTestTaskSubmitGuard(now *time.Time) (*taskSubmitGuard, *[]string) {
	alerts := []string{}
	guard := newTaskSubmitGuard(func() time.Time { return *now }, func(text string) { alerts = append(alerts, text) })
	return guard, &alerts
}

func TestTaskSubmitGuardEnforceRefusesAtTheCapAndFreesOnRelease(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	guard, alerts := newTestTaskSubmitGuard(&now)
	settings := &system_setting.TaskSubmitGuardSettings{Mode: system_setting.TaskSubmitGuardEnforce, MaxPending: 2, AlertEnabled: true, AlertMinutes: 10}

	first, err := guard.acquire("fenglang", "seedance-2.5-stable", settings)
	require.Nil(t, err)
	second, err := guard.acquire("fenglang", "seedance-2.5-stable", settings)
	require.Nil(t, err)

	// Another model of the same plugin has its own cap.
	other, err := guard.acquire("fenglang", "seedance-2.5", settings)
	require.Nil(t, err)
	require.NotNil(t, other)

	refused, err := guard.acquire("fenglang", "seedance-2.5-stable", settings)
	assert.Nil(t, refused)
	require.NotNil(t, err)
	assert.Equal(t, TaskSubmitBusyCode, err.Code)
	assert.Equal(t, http.StatusServiceUnavailable, err.StatusCode)
	assert.True(t, err.LocalError)
	assert.True(t, err.NoRetry)
	assert.Equal(t, usererror.CodeServiceBusy, usererror.Classify(usererror.Input{Raw: err.Message, StatusCode: err.StatusCode}).Code)
	require.Len(t, *alerts, 1)
	assert.Contains(t, (*alerts)[0], "seedance-2.5-stable")

	// A second refusal inside the alert window is counted, not sent.
	_, err = guard.acquire("fenglang", "seedance-2.5-stable", settings)
	require.NotNil(t, err)
	assert.Len(t, *alerts, 1)

	first.Release()
	first.Release()
	third, err := guard.acquire("fenglang", "seedance-2.5-stable", settings)
	require.Nil(t, err)
	require.NotNil(t, third)

	second.Release()
	third.Release()
	other.Release()
}

func TestTaskSubmitGuardObserveAdmitsAndReportsOncePerWindow(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	guard, alerts := newTestTaskSubmitGuard(&now)
	settings := &system_setting.TaskSubmitGuardSettings{Mode: system_setting.TaskSubmitGuardObserve, MaxPending: 1, AlertEnabled: true, AlertMinutes: 10}

	for range 3 {
		slot, err := guard.acquire("fenglang", "seedance-2.5-stable", settings)
		require.Nil(t, err)
		require.NotNil(t, slot)
	}
	require.Len(t, *alerts, 1)

	now = now.Add(11 * time.Minute)
	_, err := guard.acquire("fenglang", "seedance-2.5-stable", settings)
	require.Nil(t, err)
	require.Len(t, *alerts, 2)
	// The new window's message carries the previous window's two refusals.
	assert.Contains(t, (*alerts)[1], "共 2 单")
	assert.NotContains(t, (*alerts)[0], "共")
}

func TestTaskSubmitGuardSlotExpiresWithTheSubmissionBound(t *testing.T) {
	previous := constant.TaskSubmitTimeoutSeconds
	constant.TaskSubmitTimeoutSeconds = 600
	t.Cleanup(func() { constant.TaskSubmitTimeoutSeconds = previous })

	now := time.Unix(1_800_000_000, 0)
	guard, _ := newTestTaskSubmitGuard(&now)
	settings := &system_setting.TaskSubmitGuardSettings{Mode: system_setting.TaskSubmitGuardEnforce, MaxPending: 1}

	_, err := guard.acquire("fenglang", "seedance-2.5-stable", settings)
	require.Nil(t, err)
	_, err = guard.acquire("fenglang", "seedance-2.5-stable", settings)
	require.NotNil(t, err)

	// A slot that was never released stops counting after 10 + 1 minutes.
	now = now.Add(11*time.Minute + time.Second)
	slot, err := guard.acquire("fenglang", "seedance-2.5-stable", settings)
	require.Nil(t, err)
	assert.NotNil(t, slot)
}

func TestTaskSubmitGuardOffCountsNothing(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	guard, alerts := newTestTaskSubmitGuard(&now)
	settings := &system_setting.TaskSubmitGuardSettings{Mode: system_setting.TaskSubmitGuardOff, MaxPending: 1, AlertEnabled: true}

	for range 3 {
		slot, err := guard.acquire("fenglang", "seedance-2.5-stable", settings)
		require.Nil(t, err)
		assert.Nil(t, slot)
	}
	assert.Empty(t, *alerts)
	assert.Empty(t, guard.waiting)
}

// Our empty wallet at a supplier pauses the channel: submissions are answered
// locally, with the supplier refusal's customer message, until the pause ends.
func TestUpstreamWalletBreakerPausesTheChannel(t *testing.T) {
	supplier := &taskdto.TaskError{Code: "fail_to_fetch_task", StatusCode: http.StatusPaymentRequired,
		Message: `{"success":false,"code":"INSUFFICIENT_BALANCE","message":"余额不足","detail":null}`}
	require.True(t, IsUpstreamWalletRefusal(supplier))
	customer := &taskdto.TaskError{Code: "insufficient_user_quota", StatusCode: http.StatusForbidden,
		Message: "Your balance is too low: ＄0.10 available, ＄0.50 needed for this request. Please top up and try again."}
	assert.False(t, IsUpstreamWalletRefusal(customer), "the customer's own balance never pauses a channel")
	assert.False(t, IsUpstreamWalletRefusal(&taskdto.TaskError{Code: "fail_to_fetch_task", StatusCode: http.StatusBadRequest, Message: "prompt is required"}))

	now := time.Unix(1_800_000_000, 0)
	breaker := &upstreamWalletBreaker{until: map[int]time.Time{}, now: func() time.Time { return now }}
	assert.Nil(t, breaker.check(11))
	breaker.trip(11)
	refused := breaker.check(11)
	require.NotNil(t, refused)
	assert.True(t, refused.NoRetry)
	assert.True(t, refused.LocalError)
	assert.Equal(t, UpstreamWalletEmptyCode, refused.Code)
	assert.Equal(t, usererror.CodeServiceCannotProcess, usererror.Classify(usererror.Input{Raw: refused.Message, StatusCode: refused.StatusCode}).Code)
	assert.Nil(t, breaker.check(12), "other channels are not paused")

	// A second refusal during the pause does not extend it.
	now = now.Add(upstreamWalletPause - time.Second)
	breaker.trip(11)
	require.NotNil(t, breaker.check(11))
	now = now.Add(time.Second)
	assert.Nil(t, breaker.check(11), "the next submission probes the supplier again")
}

func newTestBalanceRefusalThrottle(now *time.Time, quota *int) *balanceRefusalThrottle {
	return &balanceRefusalThrottle{
		tokens: map[int]*balanceRefusals{},
		now:    func() time.Time { return *now },
		quota:  func(int) (int, error) { return *quota, nil },
	}
}

func TestBalanceRefusalThrottlePausesALoopingToken(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	quota := 100
	throttle := newTestBalanceRefusalThrottle(&now, &quota)

	for range balanceRefusalLimit - 1 {
		throttle.note(7, 70)
		now = now.Add(10 * time.Second)
	}
	assert.False(t, throttle.paused(7), "below the limit the token is still checked normally")

	throttle.note(7, 70)
	assert.True(t, throttle.paused(7))
	assert.False(t, throttle.paused(8), "other tokens are not paused")
	assert.Equal(t, int(balanceRefusalPause/time.Second), throttle.secondsLeft(7))

	now = now.Add(balanceRefusalPause)
	assert.False(t, throttle.paused(7), "the pause ends on time")
	assert.Equal(t, 0, throttle.secondsLeft(7))
}

func TestBalanceRefusalThrottleCountsWithinOneWindow(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	quota := 100
	throttle := newTestBalanceRefusalThrottle(&now, &quota)

	// One refusal a minute never reaches the limit inside a window.
	for range balanceRefusalLimit * 2 {
		throttle.note(7, 70)
		now = now.Add(balanceRefusalWindow / 2)
	}
	assert.False(t, throttle.paused(7))
}

func TestBalanceRefusalThrottleEndsWhenTheBalanceGoesUp(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	quota := 100
	throttle := newTestBalanceRefusalThrottle(&now, &quota)
	for range balanceRefusalLimit {
		throttle.note(7, 70)
	}
	require.True(t, throttle.paused(7))

	quota = 5_000
	assert.False(t, throttle.paused(7), "a top-up lets the next submission through")
}

func TestBalanceRefusalThrottleSkipsTheConsole(t *testing.T) {
	assert.False(t, throttledRelay(&relaycommon.RelayInfo{TokenId: 7, IsPlayground: true}))
	assert.False(t, throttledRelay(&relaycommon.RelayInfo{TokenId: 0}))
	assert.True(t, throttledRelay(&relaycommon.RelayInfo{TokenId: 7}))
}
