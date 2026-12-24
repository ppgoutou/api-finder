package controller

import (
	"net/http"
	"strconv"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/system_setting"

	"github.com/gin-gonic/gin"
)

// modelRouteSettings gathers every knob of routing and the model auto pause
// in one place for the routes page.
type modelRouteSettings struct {
	// RetryTimes is how many more channels a failed request tries, after the
	// first attempt.
	RetryTimes           int `json:"retry_times"`
	SuccessWindowMinutes int `json:"success_window_minutes"`
	// MinMarginPercent is the routed models' margin floor; 0 is off.
	MinMarginPercent int `json:"min_margin_percent"`
	// The success floor of cost-first, weighted and tiered routes, the
	// attempts it needs, and the cost tolerance; 0 turns each off.
	SuccessFloorPercent     int `json:"success_floor_percent"`
	SuccessFloorMinRequests int `json:"success_floor_min_requests"`
	CostTolerancePercent    int `json:"cost_tolerance_percent"`
	// MarginAlertPerHour is the hourly margin refusals of one model that
	// send a Feishu notice; 0 is off.
	MarginAlertPerHour int `json:"margin_alert_per_hour"`
	// BackupSharePercent starts this share of ranked routes' requests on a
	// backup line; MaxWaitSeconds stops retrying after this long. 0 is off.
	BackupSharePercent int `json:"backup_share_percent"`
	MaxWaitSeconds     int `json:"max_wait_seconds"`

	BreakerEnabled bool `json:"breaker_enabled"`
	// The fast rule: failed requests in a row, their minimum span, the quiet
	// gap that restarts the count, and the different users they need.
	BreakerFailureThreshold int `json:"breaker_failure_threshold"`
	BreakerMinMinutes       int `json:"breaker_min_minutes"`
	BreakerResetMinutes     int `json:"breaker_reset_minutes"`
	BreakerMinUsers         int `json:"breaker_min_users"`
	// The slow rule for rarely used models; a threshold of 0 is off.
	BreakerSlowFailureThreshold int `json:"breaker_slow_failure_threshold"`
	BreakerSlowMinUsers         int `json:"breaker_slow_min_users"`
	BreakerSlowMinMinutes       int `json:"breaker_slow_min_minutes"`
	BreakerSlowResetMinutes     int `json:"breaker_slow_reset_minutes"`
	// BreakerPauseMinutes is how long a paused line waits for its test.
	BreakerPauseMinutes int `json:"breaker_pause_minutes"`
	// BreakerTakedownHintHours suggests taking down a model paused this
	// long; 0 is off.
	BreakerTakedownHintHours int  `json:"breaker_takedown_hint_hours"`
	BreakerNotifyEnabled     bool `json:"breaker_notify_enabled"`
}

func currentModelRouteSettings() modelRouteSettings {
	breaker := system_setting.GetModelBreakerSettings()
	routes := system_setting.GetModelRouteSettings()
	return modelRouteSettings{
		RetryTimes:                  common.RetryTimes,
		SuccessWindowMinutes:        routes.SuccessWindow(),
		MinMarginPercent:            int(routes.MinMargin()*100 + 0.5),
		SuccessFloorPercent:         routes.SuccessFloorPercent,
		SuccessFloorMinRequests:     routes.SuccessFloorRequests(),
		CostTolerancePercent:        routes.CostTolerancePercent,
		MarginAlertPerHour:          routes.MarginAlertPerHour,
		BackupSharePercent:          routes.BackupSharePercent,
		MaxWaitSeconds:              routes.MaxWaitSeconds,
		BreakerEnabled:              breaker.Enabled,
		BreakerFailureThreshold:     breaker.Threshold(),
		BreakerMinMinutes:           int(breaker.MinSpan().Minutes()),
		BreakerResetMinutes:         int(breaker.ResetGap().Minutes()),
		BreakerMinUsers:             breaker.MinUsers,
		BreakerSlowFailureThreshold: breaker.SlowThreshold(),
		BreakerSlowMinUsers:         breaker.SlowMinUsers,
		BreakerSlowMinMinutes:       int(breaker.SlowMinSpan().Minutes()),
		BreakerSlowResetMinutes:     int(breaker.SlowResetGap().Minutes()),
		BreakerPauseMinutes:         int(breaker.Retest().Minutes()),
		BreakerTakedownHintHours:    int(breaker.TakedownHint().Hours()),
		BreakerNotifyEnabled:        breaker.NotifyEnabled,
	}
}

// options lists the stored option of each setting.
func (s modelRouteSettings) options() map[string]string {
	return map[string]string{
		"RetryTimes": strconv.Itoa(s.RetryTimes),
		"model_route_setting.success_window_minutes":      strconv.Itoa(s.SuccessWindowMinutes),
		"model_route_setting.min_margin_percent":          strconv.Itoa(s.MinMarginPercent),
		"model_route_setting.success_floor_percent":       strconv.Itoa(s.SuccessFloorPercent),
		"model_route_setting.success_floor_min_requests":  strconv.Itoa(s.SuccessFloorMinRequests),
		"model_route_setting.cost_tolerance_percent":      strconv.Itoa(s.CostTolerancePercent),
		"model_route_setting.margin_alert_per_hour":       strconv.Itoa(s.MarginAlertPerHour),
		"model_route_setting.backup_share_percent":        strconv.Itoa(s.BackupSharePercent),
		"model_route_setting.max_wait_seconds":            strconv.Itoa(s.MaxWaitSeconds),
		"model_breaker_setting.enabled":                   strconv.FormatBool(s.BreakerEnabled),
		"model_breaker_setting.request_failure_threshold": strconv.Itoa(s.BreakerFailureThreshold),
		"model_breaker_setting.min_span_minutes":          strconv.Itoa(s.BreakerMinMinutes),
		"model_breaker_setting.reset_minutes":             strconv.Itoa(s.BreakerResetMinutes),
		"model_breaker_setting.min_users":                 strconv.Itoa(s.BreakerMinUsers),
		"model_breaker_setting.slow_failure_threshold":    strconv.Itoa(s.BreakerSlowFailureThreshold),
		"model_breaker_setting.slow_min_users":            strconv.Itoa(s.BreakerSlowMinUsers),
		"model_breaker_setting.slow_min_span_minutes":     strconv.Itoa(s.BreakerSlowMinMinutes),
		"model_breaker_setting.slow_reset_minutes":        strconv.Itoa(s.BreakerSlowResetMinutes),
		"model_breaker_setting.retest_minutes":            strconv.Itoa(s.BreakerPauseMinutes),
		"model_breaker_setting.takedown_hint_hours":       strconv.Itoa(s.BreakerTakedownHintHours),
		"model_breaker_setting.notify_enabled":            strconv.FormatBool(s.BreakerNotifyEnabled),
	}
}

func (s modelRouteSettings) valid() bool {
	return s.RetryTimes >= 0 && s.RetryTimes <= 99 &&
		s.SuccessWindowMinutes >= 10 && s.SuccessWindowMinutes <= system_setting.MaxModelRouteSuccessWindowMinutes &&
		s.MinMarginPercent >= 0 && s.MinMarginPercent <= system_setting.MaxModelRouteMinMarginPercent &&
		s.SuccessFloorPercent >= 0 && s.SuccessFloorPercent <= 100 && s.SuccessFloorMinRequests >= 1 &&
		s.CostTolerancePercent >= 0 && s.CostTolerancePercent <= system_setting.MaxModelRouteCostTolerancePercent &&
		s.MarginAlertPerHour >= 0 &&
		s.BackupSharePercent >= 0 && s.BackupSharePercent <= system_setting.MaxModelRouteBackupSharePercent &&
		s.MaxWaitSeconds >= 0 && s.MaxWaitSeconds <= system_setting.MaxModelRouteMaxWaitSeconds &&
		s.BreakerFailureThreshold >= 1 && s.BreakerMinMinutes >= 0 && s.BreakerResetMinutes >= 1 && s.BreakerMinUsers >= 0 &&
		s.BreakerSlowFailureThreshold >= 0 && s.BreakerSlowMinUsers >= 0 && s.BreakerSlowMinMinutes >= 0 &&
		(s.BreakerSlowFailureThreshold == 0 || s.BreakerSlowResetMinutes >= s.BreakerResetMinutes) &&
		s.BreakerPauseMinutes >= 1 && s.BreakerTakedownHintHours >= 0
}

// GetModelRouteSettings returns the routing and auto pause settings.
func GetModelRouteSettings(c *gin.Context) {
	common.ApiSuccess(c, currentModelRouteSettings())
}

// UpdateModelRouteSettings saves the routing and auto pause settings that
// changed.
func UpdateModelRouteSettings(c *gin.Context) {
	var request modelRouteSettings
	if err := common.DecodeJson(c.Request.Body, &request); err != nil || !request.valid() {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid route settings"))
		return
	}
	current := currentModelRouteSettings().options()
	for key, value := range request.options() {
		if current[key] == value {
			continue
		}
		if err := model.UpdateOption(key, value); err != nil {
			common.ApiError(c, err)
			return
		}
	}
	common.ApiSuccess(c, currentModelRouteSettings())
}
