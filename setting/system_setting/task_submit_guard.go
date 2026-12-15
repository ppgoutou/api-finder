package system_setting

import (
	"github.com/QuantumNous/new-api/setting/config"
)

// Task submit guard modes.
const (
	TaskSubmitGuardOff     = "off"
	TaskSubmitGuardObserve = "observe"
	TaskSubmitGuardEnforce = "enforce"
)

// TaskSubmitGuardSettings caps how many task submissions of one upstream model
// may wait for the upstream task ID at once. When an upstream holds its submit
// responses, more orders only pile up behind it; past the cap a new request is
// answered "busy" before anything is sent upstream, so it costs nothing.
//
// Observe counts the same way but lets every request through, and sends the
// requests it would have refused to the Feishu bot of upstream balance alerts.
type TaskSubmitGuardSettings struct {
	Mode string `json:"mode"`
	// MaxPending is the number of submissions of one plugin and upstream model
	// that may wait for the upstream task ID at the same time.
	MaxPending int `json:"max_pending"`
	// RetryAfterSeconds is sent in the Retry-After header of a busy answer.
	RetryAfterSeconds int `json:"retry_after_seconds"`
	// AlertEnabled sends refused (or, in observe mode, would-be refused)
	// requests to Feishu, one message per model every AlertMinutes.
	AlertEnabled bool `json:"alert_enabled"`
	AlertMinutes int  `json:"alert_minutes"`
	// ReconcileEnabled compares, every hour, the orders fenglang lists for
	// our keys with our tasks and alerts orders that have no task.
	ReconcileEnabled bool `json:"reconcile_enabled"`
	// RefundWatchEnabled alerts when the gateway itself ends a paid task and
	// refunds it (timeout, lost polling, no channel), and reads the upstream
	// status of that order again 30 minutes and 2 hours later.
	RefundWatchEnabled bool `json:"refund_watch_enabled"`
}

const (
	DefaultTaskSubmitGuardMaxPending   = 10
	DefaultTaskSubmitGuardRetryAfter   = 120
	DefaultTaskSubmitGuardAlertMinutes = 10
)

var taskSubmitGuardSettings = TaskSubmitGuardSettings{
	Mode:              TaskSubmitGuardObserve,
	MaxPending:        DefaultTaskSubmitGuardMaxPending,
	RetryAfterSeconds: DefaultTaskSubmitGuardRetryAfter,
	AlertEnabled:      true,
	AlertMinutes:      DefaultTaskSubmitGuardAlertMinutes,
	ReconcileEnabled:  true,
}

func init() {
	config.GlobalConfig.Register("task_submit_guard_setting", &taskSubmitGuardSettings)
}

func GetTaskSubmitGuardSettings() *TaskSubmitGuardSettings {
	return &taskSubmitGuardSettings
}

// ActiveMode is the configured mode, with anything unknown read as observe.
func (s *TaskSubmitGuardSettings) ActiveMode() string {
	switch s.Mode {
	case TaskSubmitGuardOff, TaskSubmitGuardEnforce:
		return s.Mode
	default:
		return TaskSubmitGuardObserve
	}
}

// Limit is the cap on waiting submissions per model.
func (s *TaskSubmitGuardSettings) Limit() int {
	if s.MaxPending <= 0 {
		return DefaultTaskSubmitGuardMaxPending
	}
	return s.MaxPending
}

// RetryAfter is the Retry-After value of a busy answer, in seconds.
func (s *TaskSubmitGuardSettings) RetryAfter() int {
	if s.RetryAfterSeconds <= 0 {
		return DefaultTaskSubmitGuardRetryAfter
	}
	return s.RetryAfterSeconds
}

// AlertEveryMinutes is how often one model's refusals are reported.
func (s *TaskSubmitGuardSettings) AlertEveryMinutes() int {
	if s.AlertMinutes <= 0 {
		return DefaultTaskSubmitGuardAlertMinutes
	}
	return s.AlertMinutes
}
