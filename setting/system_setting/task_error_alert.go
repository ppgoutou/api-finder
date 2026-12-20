package system_setting

import (
	"time"

	"github.com/QuantumNous/new-api/setting/config"
)

// TaskErrorAlertSettings sends failed requests and tasks to the Feishu bot of
// the upstream balance alert. Only errors someone has to act on are sent as
// they happen (our wallet or key at a supplier, settlement, internal errors,
// no line or no price, errors no rule recognizes), with repeats of the same
// channel and kind merged for MergeMinutes. Everything handled on its own —
// other upstream failures, customer-caused errors, the task counts — goes
// into the run digest.
type TaskErrorAlertSettings struct {
	Enabled bool `json:"enabled"`
	// MergeMinutes is how long repeats of one error are held back and then
	// sent as one message with their count.
	MergeMinutes int `json:"merge_minutes"`
	// HourlyStatsEnabled sends the run digest: every DigestHours hours (on
	// Beijing time) one message with the tasks, the upstream balances, what
	// was handled automatically and the customer-caused errors. It does not
	// need Enabled. The key keeps its old name so the stored switch carries
	// over from the hourly task report it replaces.
	HourlyStatsEnabled bool `json:"hourly_stats_enabled"`
	DigestHours        int  `json:"digest_hours"`
}

const (
	DefaultTaskErrorAlertMergeMinutes = 10
	DefaultTaskErrorAlertDigestHours  = 4
)

var taskErrorAlertSettings = TaskErrorAlertSettings{
	MergeMinutes:       DefaultTaskErrorAlertMergeMinutes,
	HourlyStatsEnabled: true,
	DigestHours:        DefaultTaskErrorAlertDigestHours,
}

func init() {
	config.GlobalConfig.Register("task_error_alert_setting", &taskErrorAlertSettings)
}

// MergeWindow is how long repeats of one upstream error are merged.
func (s *TaskErrorAlertSettings) MergeWindow() time.Duration {
	minutes := s.MergeMinutes
	if minutes <= 0 {
		minutes = DefaultTaskErrorAlertMergeMinutes
	}
	return time.Duration(minutes) * time.Minute
}

// DigestInterval is how often the run digest is sent: whole hours from 1 to
// 24.
func (s *TaskErrorAlertSettings) DigestInterval() time.Duration {
	hours := s.DigestHours
	if hours <= 0 {
		hours = DefaultTaskErrorAlertDigestHours
	}
	return time.Duration(min(hours, 24)) * time.Hour
}

func GetTaskErrorAlertSettings() *TaskErrorAlertSettings {
	return &taskErrorAlertSettings
}
