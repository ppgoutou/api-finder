package system_setting

import "github.com/QuantumNous/new-api/setting/config"

// ModelRouteSettings are the routing knobs shared by every model.
type ModelRouteSettings struct {
	// SuccessWindowMinutes is how far back success-first routes and the
	// line success rates look.
	SuccessWindowMinutes int `json:"success_window_minutes"`
	// MinMarginPercent is the least gross margin a routed model's request
	// may earn on the line that serves it; 0 turns the check off.
	MinMarginPercent int `json:"min_margin_percent"`
}

const (
	DefaultModelRouteSuccessWindowMinutes = 60
	// MaxModelRouteSuccessWindowMinutes keeps the window to one day.
	MaxModelRouteSuccessWindowMinutes = 1440
	DefaultModelRouteMinMarginPercent = 15
	// MaxModelRouteMinMarginPercent leaves some line able to serve.
	MaxModelRouteMinMarginPercent = 90
)

var modelRouteSettings = ModelRouteSettings{
	SuccessWindowMinutes: DefaultModelRouteSuccessWindowMinutes,
	MinMarginPercent:     DefaultModelRouteMinMarginPercent,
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
