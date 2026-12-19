package system_setting

import (
	"time"

	"github.com/QuantumNous/new-api/setting/config"
)

// ModelBreakerSettings pause one model on one channel after the supplier keeps
// answering that it has no source for it. While a model is paused on every
// channel that serves it, the model is marked temporarily unavailable and new
// requests are refused at once; one real request per pause is let through to
// find out whether the supplier has stock again.
type ModelBreakerSettings struct {
	Enabled bool `json:"enabled"`
	// FailureThreshold is how many "no source" failures in a row, with no
	// success between them, trip the breaker.
	FailureThreshold int `json:"failure_threshold"`
	// GenerationFailureThreshold is how many tasks in a row a line takes and
	// then fails, for a reason that is not the customer's own, before it is
	// paused for the model. 0 turns it off.
	GenerationFailureThreshold int `json:"generation_failure_threshold"`
	// MinMinutes is how long those failures must span, first to last, so a
	// burst from one script does not trip it.
	MinMinutes int `json:"min_minutes"`
	// PauseMinutes is how long a tripped model waits before one request is
	// let through to test it.
	PauseMinutes int `json:"pause_minutes"`
	// ResetMinutes restarts the failure count when failures stop for this
	// long. It is long on purpose: an out-of-stock model may get only a few
	// requests an hour, and a success in between resets the count anyway.
	ResetMinutes int `json:"reset_minutes"`
	// MinUsers is how many different users the failures must come from;
	// 0 or 1 does not check.
	MinUsers int `json:"min_users"`
	// NotifyEnabled sends trips and recoveries to the Feishu bot of the
	// upstream balance alert.
	NotifyEnabled bool `json:"notify_enabled"`
	// AutoPaused lists the models this breaker marked unavailable, with the
	// Unix time it did, so a restart can still recover them. Written by the
	// breaker only.
	AutoPaused map[string]int64 `json:"auto_paused"`
}

const (
	DefaultModelBreakerFailureThreshold = 10
	// Four: on 2026-12-19 a line failed muse-video-2-MF four times in seven
	// minutes, twice in one morning, while the other line served it.
	DefaultModelBreakerGenerationFailureThreshold = 4
	DefaultModelBreakerMinMinutes                 = 5
	DefaultModelBreakerPauseMinutes               = 10
	DefaultModelBreakerResetMinutes               = 120
)

var modelBreakerSettings = ModelBreakerSettings{
	Enabled:                    true,
	FailureThreshold:           DefaultModelBreakerFailureThreshold,
	GenerationFailureThreshold: DefaultModelBreakerGenerationFailureThreshold,
	MinMinutes:                 DefaultModelBreakerMinMinutes,
	PauseMinutes:               DefaultModelBreakerPauseMinutes,
	ResetMinutes:               DefaultModelBreakerResetMinutes,
	NotifyEnabled:              true,
	AutoPaused:                 map[string]int64{},
}

func init() {
	config.GlobalConfig.Register("model_breaker_setting", &modelBreakerSettings)
}

func GetModelBreakerSettings() *ModelBreakerSettings {
	return &modelBreakerSettings
}

// Threshold is the number of failures in a row that trips the breaker.
func (s *ModelBreakerSettings) Threshold() int {
	if s.FailureThreshold <= 0 {
		return DefaultModelBreakerFailureThreshold
	}
	return s.FailureThreshold
}

// MinSpan is how long the failures must last before the breaker trips.
func (s *ModelBreakerSettings) MinSpan() time.Duration {
	if s.MinMinutes < 0 {
		return DefaultModelBreakerMinMinutes * time.Minute
	}
	return time.Duration(s.MinMinutes) * time.Minute
}

// GenerationThreshold is the number of failed generations in a row that
// trips a line; 0 is off.
func (s *ModelBreakerSettings) GenerationThreshold() int {
	return max(s.GenerationFailureThreshold, 0)
}

// Pause is how long a tripped model waits before it is tested again.
func (s *ModelBreakerSettings) Pause() time.Duration {
	if s.PauseMinutes <= 0 {
		return DefaultModelBreakerPauseMinutes * time.Minute
	}
	return time.Duration(s.PauseMinutes) * time.Minute
}

// ResetGap is how long failures must stop before the count starts over.
func (s *ModelBreakerSettings) ResetGap() time.Duration {
	if s.ResetMinutes <= 0 {
		return DefaultModelBreakerResetMinutes * time.Minute
	}
	return time.Duration(s.ResetMinutes) * time.Minute
}
