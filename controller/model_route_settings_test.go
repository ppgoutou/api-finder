package controller

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/system_setting"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// TestModelRouteSettingsSaveEveryKnob saves the routes page settings and
// checks each one reaches the setting routing and the auto pause read.
func TestModelRouteSettingsSaveEveryKnob(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	retry := common.RetryTimes
	breaker := *system_setting.GetModelBreakerSettings()
	route := *system_setting.GetModelRouteSettings()
	t.Cleanup(func() {
		common.RetryTimes = retry
		*system_setting.GetModelBreakerSettings() = breaker
		*system_setting.GetModelRouteSettings() = route
	})

	call := func(handler gin.HandlerFunc, method, body string) (int, modelRouteSettings) {
		t.Helper()
		recorder := httptest.NewRecorder()
		context, _ := gin.CreateTestContext(recorder)
		context.Request = httptest.NewRequest(method, "/", strings.NewReader(body))
		handler(context)
		var response struct {
			Data modelRouteSettings `json:"data"`
		}
		require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
		return recorder.Code, response.Data
	}

	_, current := call(GetModelRouteSettings, http.MethodGet, "")
	assert.Equal(t, 60, current.SuccessWindowMinutes, "the success window defaults to an hour")
	assert.Equal(t, 120, current.BreakerResetMinutes)
	assert.Equal(t, 6, current.BreakerFailureThreshold, "six failed requests pause a line by default")
	assert.Equal(t, 3, current.BreakerMinMinutes)
	assert.Equal(t, 6, current.BreakerSlowFailureThreshold)
	assert.Equal(t, 2, current.BreakerSlowMinUsers)
	assert.Equal(t, 60, current.BreakerSlowMinMinutes)
	assert.Equal(t, 1440, current.BreakerSlowResetMinutes)
	assert.Equal(t, 30, current.BreakerPauseMinutes)
	assert.Equal(t, 24, current.BreakerTakedownHintHours)
	assert.Equal(t, 15, current.MinMarginPercent, "routed models keep at least a 15% margin by default")
	assert.Equal(t, 80, current.SuccessFloorPercent)
	assert.Equal(t, 10, current.SuccessFloorMinRequests)
	assert.Equal(t, 10, current.CostTolerancePercent)
	assert.Equal(t, 5, current.MarginAlertPerHour)
	assert.Equal(t, 2, current.BackupSharePercent, "2% of ranked routes' requests start on a backup line by default")
	assert.Zero(t, current.MaxWaitSeconds, "the retry count alone limits retries by default")

	code, saved := call(UpdateModelRouteSettings, http.MethodPut, `{"retry_times":3,"success_window_minutes":30,"min_margin_percent":20,
		"success_floor_percent":70,"success_floor_min_requests":4,"cost_tolerance_percent":0,"margin_alert_per_hour":3,
		"backup_share_percent":5,"max_wait_seconds":300,
		"breaker_enabled":false,"breaker_failure_threshold":4,"breaker_min_minutes":2,"breaker_pause_minutes":15,
		"breaker_reset_minutes":20,"breaker_min_users":2,"breaker_slow_failure_threshold":0,"breaker_slow_reset_minutes":0,
		"breaker_takedown_hint_hours":0,"breaker_notify_enabled":false}`)
	require.Equal(t, http.StatusOK, code)
	assert.Equal(t, modelRouteSettings{RetryTimes: 3, SuccessWindowMinutes: 30, MinMarginPercent: 20,
		SuccessFloorPercent: 70, SuccessFloorMinRequests: 4, MarginAlertPerHour: 3, BackupSharePercent: 5, MaxWaitSeconds: 300, BreakerFailureThreshold: 4,
		BreakerMinMinutes: 2, BreakerPauseMinutes: 15, BreakerResetMinutes: 20, BreakerMinUsers: 2,
		BreakerSlowMinUsers: 0, BreakerSlowMinMinutes: 0, BreakerSlowResetMinutes: 1440}, saved)
	assert.Equal(t, 3, common.RetryTimes)
	assert.Equal(t, 20*time.Minute, system_setting.GetModelBreakerSettings().ResetGap())
	assert.Zero(t, system_setting.GetModelBreakerSettings().SlowThreshold(), "0 turns the slow rule off")
	assert.Zero(t, system_setting.GetModelBreakerSettings().TakedownHint(), "0 turns the takedown notice off")
	var stored model.Option
	require.NoError(t, model.DB.First(&stored, "key = ?", "model_route_setting.success_window_minutes").Error)
	assert.Equal(t, "30", stored.Value, "settings are stored, so they survive a restart")

	assert.Zero(t, system_setting.GetModelRouteSettings().CostTolerance(), "a tolerance of 0 is kept, not replaced by the default")

	code, _ = call(UpdateModelRouteSettings, http.MethodPut, `{"retry_times":3,"success_window_minutes":5,"success_floor_min_requests":4,
		"breaker_failure_threshold":4,"breaker_pause_minutes":15,"breaker_reset_minutes":20}`)
	assert.Equal(t, http.StatusBadRequest, code, "a window under ten minutes is refused")
	assert.Equal(t, 30, system_setting.GetModelRouteSettings().SuccessWindow())

	code, _ = call(UpdateModelRouteSettings, http.MethodPut, `{"retry_times":3,"success_window_minutes":30,"min_margin_percent":95,"success_floor_min_requests":4,
		"breaker_failure_threshold":4,"breaker_pause_minutes":15,"breaker_reset_minutes":20}`)
	assert.Equal(t, http.StatusBadRequest, code, "a floor no line could meet is refused")
	assert.InDelta(t, 0.2, system_setting.GetModelRouteSettings().MinMargin(), 1e-9)
}

// TestRouteSuccessFollowsTheWindow counts outcomes in the current window and
// drops those counted under another window length.
func TestRouteSuccessFollowsTheWindow(t *testing.T) {
	route := *system_setting.GetModelRouteSettings()
	t.Cleanup(func() { *system_setting.GetModelRouteSettings() = route })
	system_setting.GetModelRouteSettings().SuccessWindowMinutes = 60
	model.RecordModelRouteOutcome(77, "window-model", true)
	assert.Equal(t, model.RouteSuccess{Successes: 1, Total: 1}, model.ModelRouteSuccess(77, "window-model"))
	system_setting.GetModelRouteSettings().SuccessWindowMinutes = 30
	assert.Equal(t, model.RouteSuccess{}, model.ModelRouteSuccess(77, "window-model"), "counts from another window length are not mixed in")
	model.RecordModelRouteOutcome(77, "window-model", false)
	assert.Equal(t, model.RouteSuccess{Total: 1}, model.ModelRouteSuccess(77, "window-model"))
}
