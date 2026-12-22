package system_setting

import "github.com/QuantumNous/new-api/setting/config"

// ModelDiagnosisSettings are the rules the model diagnosis judges by.
type ModelDiagnosisSettings struct {
	// A line is failing when its success rate is under SuccessPercent and it
	// failed at least MinFailures times, over the last 24 hours and over its
	// last RecentRequests requests inside them.
	SuccessPercent int `json:"success_percent"`
	MinFailures    int `json:"min_failures"`
	RecentRequests int `json:"recent_requests"`
	// RecoveredRun is how many successes in a row count as recovering.
	RecoveredRun int `json:"recovered_run"`
	// MarginBelowPoints is how far under its floor a margin must be to warn,
	// MarginNearPoints how close above it to be noted, in percentage points.
	MarginBelowPoints int `json:"margin_below_points"`
	MarginNearPoints  int `json:"margin_near_points"`
	// CustomerErrors is how often one customer error of a model must repeat
	// in 24 hours to be worth a clearer check or text.
	CustomerErrors int `json:"customer_errors"`
	// MarginFloors is the margin floor in percent of models without a route,
	// which have no floor of their own; others follow the routing settings.
	MarginFloors map[string]int `json:"margin_floors"`
}

var modelDiagnosisSettings = DefaultModelDiagnosisSettings()

// DefaultModelDiagnosisSettings are the rules before anyone changed them.
func DefaultModelDiagnosisSettings() ModelDiagnosisSettings {
	return ModelDiagnosisSettings{
		SuccessPercent: 80, MinFailures: 3, RecentRequests: 20, RecoveredRun: 10,
		MarginNearPoints: 2, CustomerErrors: 5, MarginFloors: map[string]int{},
	}
}

func init() {
	config.GlobalConfig.Register("model_diagnosis_setting", &modelDiagnosisSettings)
}

func GetModelDiagnosisSettings() *ModelDiagnosisSettings {
	return &modelDiagnosisSettings
}

// Valid reports whether every rule is inside its bounds.
func (s ModelDiagnosisSettings) Valid() bool {
	for name, floor := range s.MarginFloors {
		if name == "" || floor < 0 || floor > MaxModelRouteMinMarginPercent {
			return false
		}
	}
	return s.SuccessPercent >= 1 && s.SuccessPercent <= 100 && s.MinFailures >= 1 && s.MinFailures <= 1000 &&
		s.RecentRequests >= 5 && s.RecentRequests <= 100 && s.RecoveredRun >= 1 && s.RecoveredRun <= s.RecentRequests &&
		s.MarginBelowPoints >= 0 && s.MarginBelowPoints <= 50 && s.MarginNearPoints >= 0 && s.MarginNearPoints <= 50 &&
		s.CustomerErrors >= 1 && s.CustomerErrors <= 100000
}
