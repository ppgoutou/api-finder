package system_setting

import "github.com/QuantumNous/new-api/setting/config"

// ModelRouteSettings are the routing knobs shared by every model.
type ModelRouteSettings struct {
	// SuccessWindowMinutes is how far back success-first routes and the
	// line success rates look.
	SuccessWindowMinutes int `json:"success_window_minutes"`
}

const (
	DefaultModelRouteSuccessWindowMinutes = 60
	// MaxModelRouteSuccessWindowMinutes keeps the window to one day.
	MaxModelRouteSuccessWindowMinutes = 1440
)

var modelRouteSettings = ModelRouteSettings{
	SuccessWindowMinutes: DefaultModelRouteSuccessWindowMinutes,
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
