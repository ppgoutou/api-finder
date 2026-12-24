package system_setting

import (
	"time"

	"github.com/QuantumNous/new-api/setting/config"
)

// ModelRouteSettings are the routing knobs shared by every model.
type ModelRouteSettings struct {
	// SuccessWindowMinutes is how far back success-first routes and the
	// line success rates look.
	SuccessWindowMinutes int `json:"success_window_minutes"`
	// MinMarginPercent is the least gross margin a routed model's request
	// may earn on the line that serves it; 0 turns the check off.
	MinMarginPercent int `json:"min_margin_percent"`
	// SuccessFloorPercent sends a cost-first, weighted or tiered route's line
	// whose success rate in the window is under it to the back, once it has made at least
	// SuccessFloorMinRequests attempts; 0 turns this off.
	SuccessFloorPercent     int `json:"success_floor_percent"`
	SuccessFloorMinRequests int `json:"success_floor_min_requests"`
	// CostTolerancePercent counts a cost-first route's lines costing within
	// it of the cheapest as equally cheap, ranked by success rate; 0 is off.
	CostTolerancePercent int `json:"cost_tolerance_percent"`
	// MarginAlertPerHour sends a Feishu notice when a model's requests
	// refused by the margin floor in one hour reach it; 0 turns it off.
	MarginAlertPerHour int `json:"margin_alert_per_hour"`
	// BackupSharePercent sends this share of a cost-first or success-first
	// route's requests to one of its other lines first, so their success
	// rates stay known; 0 turns it off.
	BackupSharePercent int `json:"backup_share_percent"`
	// MaxWaitSeconds stops retrying a request once this long has passed
	// since it arrived; 0 lets the retry count alone decide.
	MaxWaitSeconds int `json:"max_wait_seconds"`
}

const (
	DefaultModelRouteSuccessWindowMinutes = 60
	// MaxModelRouteSuccessWindowMinutes keeps the window to one day.
	MaxModelRouteSuccessWindowMinutes = 1440
	DefaultModelRouteMinMarginPercent = 15
	// MaxModelRouteMinMarginPercent leaves some line able to serve.
	MaxModelRouteMinMarginPercent = 90

	DefaultModelRouteSuccessFloorPercent     = 80
	DefaultModelRouteSuccessFloorMinRequests = 10
	DefaultModelRouteCostTolerancePercent    = 10
	MaxModelRouteCostTolerancePercent        = 100
	DefaultModelRouteMarginAlertPerHour      = 5
	DefaultModelRouteBackupSharePercent      = 2
	MaxModelRouteBackupSharePercent          = 20
	MaxModelRouteMaxWaitSeconds              = 3600
)

var modelRouteSettings = ModelRouteSettings{
	SuccessWindowMinutes: DefaultModelRouteSuccessWindowMinutes,
	MinMarginPercent:     DefaultModelRouteMinMarginPercent,

	SuccessFloorPercent:     DefaultModelRouteSuccessFloorPercent,
	SuccessFloorMinRequests: DefaultModelRouteSuccessFloorMinRequests,
	CostTolerancePercent:    DefaultModelRouteCostTolerancePercent,
	MarginAlertPerHour:      DefaultModelRouteMarginAlertPerHour,
	BackupSharePercent:      DefaultModelRouteBackupSharePercent,
}

func init() {
	config.GlobalConfig.Register("model_route_setting", &modelRouteSettings)
}

func GetModelRouteSettings() *ModelRouteSettings {
	return &modelRouteSettings
}

// SuccessWindow is the success window in minutes, within its bounds.
func (s *ModelRouteSettings) SuccessWindow() int {
	if s.SuccessWindowMinutes <= 0 {
		return DefaultModelRouteSuccessWindowMinutes
	}
	return min(s.SuccessWindowMinutes, MaxModelRouteSuccessWindowMinutes)
}

// MinMargin is the least gross margin as a fraction, 0 when off.
func (s *ModelRouteSettings) MinMargin() float64 {
	return float64(min(max(s.MinMarginPercent, 0), MaxModelRouteMinMarginPercent)) / 100
}

// SuccessFloor is the success rate under which a cost-first line goes last,
// as a fraction, 0 when off.
func (s *ModelRouteSettings) SuccessFloor() float64 {
	return float64(min(max(s.SuccessFloorPercent, 0), 100)) / 100
}

// SuccessFloorRequests is the attempts a line needs in the window before
// the success floor judges it, at least one.
func (s *ModelRouteSettings) SuccessFloorRequests() int {
	return max(s.SuccessFloorMinRequests, 1)
}

// CostTolerance is how much dearer than the cheapest a cost-first line may
// be and still count as equally cheap, as a fraction, 0 when off.
func (s *ModelRouteSettings) CostTolerance() float64 {
	return float64(min(max(s.CostTolerancePercent, 0), MaxModelRouteCostTolerancePercent)) / 100
}

// BackupShare is the share of a route's requests that start on a backup
// line, as a fraction, 0 when off.
func (s *ModelRouteSettings) BackupShare() float64 {
	return float64(min(max(s.BackupSharePercent, 0), MaxModelRouteBackupSharePercent)) / 100
}

// MaxWait is how long a request may keep retrying, 0 when unlimited.
func (s *ModelRouteSettings) MaxWait() time.Duration {
	return time.Duration(min(max(s.MaxWaitSeconds, 0), MaxModelRouteMaxWaitSeconds)) * time.Second
}
