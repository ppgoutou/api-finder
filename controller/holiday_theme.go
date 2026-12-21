package controller

import (
	"errors"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
)

const holidayThemeOptionKey = "HolidayTheme"

var errInvalidHolidayTheme = errors.New("invalid holiday theme settings")

// holidayThemeSettings is the HolidayTheme option: a seasonal look the site
// wears from the first day to the last day, both inclusive. An empty theme
// turns it off.
type holidayThemeSettings struct {
	Theme string `json:"theme"`
	Start string `json:"start"`
	End   string `json:"end"`
	// Video replaces the home hero clip while the theme is on; empty keeps
	// the usual clip. An uploaded home-media file or an https link.
	Video string `json:"video"`
}

// validateHolidayTheme checks the HolidayTheme option before it is saved: a
// known theme with real first and last days in order, and a hero video that
// is an uploaded file or an https link.
func validateHolidayTheme(value string) error {
	if strings.TrimSpace(value) == "" {
		return nil
	}
	var settings holidayThemeSettings
	if err := common.UnmarshalJsonStr(value, &settings); err != nil {
		return errInvalidHolidayTheme
	}
	if settings.Theme == "" {
		return nil
	}
	if settings.Theme != "christmas" && settings.Theme != "new_year" {
		return errInvalidHolidayTheme
	}
	if !showcaseMediaAllowed(homeShowcaseItem{Video: settings.Video}) {
		return errInvalidHolidayTheme
	}
	start, err := time.Parse(time.DateOnly, settings.Start)
	if err != nil {
		return errInvalidHolidayTheme
	}
	end, err := time.Parse(time.DateOnly, settings.End)
	if err != nil || end.Before(start) {
		return errInvalidHolidayTheme
	}
	return nil
}
