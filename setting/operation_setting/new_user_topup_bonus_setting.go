package operation_setting

import "github.com/QuantumNous/new-api/setting/config"

// NewUserTopupBonusSetting adds Percent extra credit, up to MaxBonusUSD, to a
// user's first paid top-up when the order is made within WindowHours of
// signing up. Redemption codes are not top-ups here.
type NewUserTopupBonusSetting struct {
	Enabled     bool    `json:"enabled"`
	WindowHours int     `json:"window_hours"`
	Percent     float64 `json:"percent"`
	// MaxBonusUSD caps one bonus; 0 leaves it uncapped.
	MaxBonusUSD float64 `json:"max_bonus_usd"`
	// ExclusiveWithAffRebate makes the bonus and the inviter's rebate one or
	// the other: the top-up that gets the bonus earns the inviter nothing.
	ExclusiveWithAffRebate bool `json:"exclusive_with_aff_rebate"`
}

var newUserTopupBonusSetting = NewUserTopupBonusSetting{
	WindowHours: 24,
	Percent:     20,
	MaxBonusUSD: 10,
}

func init() {
	config.GlobalConfig.Register("new_user_topup_bonus_setting", &newUserTopupBonusSetting)
}

func GetNewUserTopupBonusSetting() *NewUserTopupBonusSetting {
	return &newUserTopupBonusSetting
}

// EndsAt returns when the offer ends for a user who signed up at
// registeredAt, or 0 when the bonus is off or set to nothing.
func (s *NewUserTopupBonusSetting) EndsAt(registeredAt int64) int64 {
	if !s.Enabled || s.WindowHours <= 0 || s.Percent <= 0 || registeredAt <= 0 {
		return 0
	}
	return registeredAt + int64(s.WindowHours)*3600
}
