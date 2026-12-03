package service

import (
	"net/http"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/pkg/usererror"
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
