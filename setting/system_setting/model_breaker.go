package system_setting

import (
	"time"

	"github.com/QuantumNous/new-api/setting/config"
)

// ModelBreakerSettings pause one model on one channel after the supplier keeps
// failing the requests sent to it for reasons that are not the customer's own.
// While a model is paused on every channel that serves it, the model is marked
// temporarily unavailable and new requests are refused at once; one real
// request per pause is let through to find out whether it works again.
//
// The defaults come from replaying 30 days of production requests
// (2026-11-19 … 2026-12-18) of models served by one line: they paused every
// real outage and no line that served its next request.
type ModelBreakerSettings struct {
	Enabled bool `json:"enabled"`
	// FailureThreshold is how many requests in a row, with no success between
	// them, a line must fail before the fast rule pauses it. A request
	// retried on the same line counts once.
	FailureThreshold int `json:"request_failure_threshold"`
	// MinSpanMinutes is how long those failures must span, first to last:
	// one customer's script failing a burst in a minute or two is not an
	// outage, and the next request usually succeeds.
	MinSpanMinutes int `json:"min_span_minutes"`
	// ResetMinutes restarts the fast rule's count when failures stop for
	// this long.
	ResetMinutes int `json:"reset_minutes"`
	// MinUsers is how many different users the fast rule's failures must
	// come from; 0 or 1 does not check.
	MinUsers int `json:"min_users"`
	// SlowFailureThreshold is the slow rule, for a model so rarely used that
	// its failures are hours apart: this many failed requests in a row from
	// SlowMinUsers users over at least SlowMinSpanMinutes, with gaps of up
	// to SlowResetMinutes. 0 turns it off.
	SlowFailureThreshold int `json:"slow_failure_threshold"`
	SlowMinUsers         int `json:"slow_min_users"`
	SlowMinSpanMinutes   int `json:"slow_min_span_minutes"`
	SlowResetMinutes     int `json:"slow_reset_minutes"`
	// RetestMinutes is the longest a paused line or model waits before one
	// request is let through to test it. The first test comes after 5
	// minutes and the second 15 minutes after a failed first, so a short
	// outage ends soon; from the third on, tests are this far apart.
	RetestMinutes int `json:"retest_minutes"`
	// TakedownHintHours sends one notice suggesting the model be taken down
	// once it has stayed paused this long, every test failing. 0 is off.
	TakedownHintHours int `json:"takedown_hint_hours"`
	// NotifyEnabled sends pauses and recoveries to the Feishu bot of the
	// upstream balance alert.
	NotifyEnabled bool `json:"notify_enabled"`
	// AutoPaused lists the models this breaker marked unavailable, with the
	// Unix time it did, so a restart can still recover them. Written by the
	// breaker only.
	AutoPaused map[string]int64 `json:"auto_paused"`
}

const (
	DefaultModelBreakerFailureThreshold     = 6
	DefaultModelBreakerMinSpanMinutes       = 3
	DefaultModelBreakerResetMinutes         = 120
	DefaultModelBreakerSlowFailureThreshold = 6
	DefaultModelBreakerSlowMinUsers         = 2
	DefaultModelBreakerSlowMinSpanMinutes   = 60
	DefaultModelBreakerSlowResetMinutes     = 24 * 60
	DefaultModelBreakerRetestMinutes        = 30
	DefaultModelBreakerTakedownHintHours    = 24
)

var modelBreakerSettings = ModelBreakerSettings{
	Enabled:              true,
	FailureThreshold:     DefaultModelBreakerFailureThreshold,
	MinSpanMinutes:       DefaultModelBreakerMinSpanMinutes,
	ResetMinutes:         DefaultModelBreakerResetMinutes,
	SlowFailureThreshold: DefaultModelBreakerSlowFailureThreshold,
	SlowMinUsers:         DefaultModelBreakerSlowMinUsers,
	SlowMinSpanMinutes:   DefaultModelBreakerSlowMinSpanMinutes,
	SlowResetMinutes:     DefaultModelBreakerSlowResetMinutes,
	RetestMinutes:        DefaultModelBreakerRetestMinutes,
	TakedownHintHours:    DefaultModelBreakerTakedownHintHours,
	NotifyEnabled:        true,
	AutoPaused:           map[string]int64{},
}

func init() {
	config.GlobalConfig.Register("model_breaker_setting", &modelBreakerSettings)
}

func GetModelBreakerSettings() *ModelBreakerSettings {
	return &modelBreakerSettings
}

// Threshold is the number of failed requests in a row that trips the fast
// rule.
func (s *ModelBreakerSettings) Threshold() int {
	if s.FailureThreshold <= 0 {
		return DefaultModelBreakerFailureThreshold
	}
	return s.FailureThreshold
}

// MinSpan is how long the fast rule's failures must last.
func (s *ModelBreakerSettings) MinSpan() time.Duration {
	if s.MinSpanMinutes < 0 {
		return DefaultModelBreakerMinSpanMinutes * time.Minute
	}
	return time.Duration(s.MinSpanMinutes) * time.Minute
}

// ResetGap is how long failures must stop before the fast rule starts over.
func (s *ModelBreakerSettings) ResetGap() time.Duration {
	if s.ResetMinutes <= 0 {
		return DefaultModelBreakerResetMinutes * time.Minute
	}
	return time.Duration(s.ResetMinutes) * time.Minute
}

// SlowThreshold is the slow rule's number of failed requests; 0 is off.
func (s *ModelBreakerSettings) SlowThreshold() int {
	return max(s.SlowFailureThreshold, 0)
}

// SlowMinSpan is how long the slow rule's failures must last.
func (s *ModelBreakerSettings) SlowMinSpan() time.Duration {
	return time.Duration(max(s.SlowMinSpanMinutes, 0)) * time.Minute
}

// SlowResetGap is how long failures must stop before the slow rule starts
// over. It is never shorter than the fast rule's.
func (s *ModelBreakerSettings) SlowResetGap() time.Duration {
	if s.SlowResetMinutes <= 0 {
		return max(DefaultModelBreakerSlowResetMinutes*time.Minute, s.ResetGap())
	}
	return max(time.Duration(s.SlowResetMinutes)*time.Minute, s.ResetGap())
}

// Retest is the longest a paused line or model waits before it is tested
// again.
func (s *ModelBreakerSettings) Retest() time.Duration {
	if s.RetestMinutes <= 0 {
		return DefaultModelBreakerRetestMinutes * time.Minute
	}
	return time.Duration(s.RetestMinutes) * time.Minute
}

// TakedownHint is how long a model stays paused before the takedown notice;
// 0 is off.
func (s *ModelBreakerSettings) TakedownHint() time.Duration {
	return time.Duration(max(s.TakedownHintHours, 0)) * time.Hour
}

// retestSteps are the waits before the first and second test of a pause; a
// 30-day replay (2026-11-19 … 2026-12-20) blocked 17 → 10 good requests with
// them against a flat 30 minutes.
var retestSteps = []time.Duration{5 * time.Minute, 15 * time.Minute}

// RetestAfter is how long a pause waits for its next test after failedTests
// tests of it failed: 5 minutes, then 15, then Retest, never longer than
// Retest.
func (s *ModelBreakerSettings) RetestAfter(failedTests int) time.Duration {
	longest := s.Retest()
	if failedTests < len(retestSteps) {
		return min(retestSteps[max(failedTests, 0)], longest)
	}
	return longest
}
