package operation_setting

import "github.com/QuantumNous/new-api/setting/config"

const (
	WelcomeGiftPrizeVip    = "vip"
	WelcomeGiftPrizeCredit = "credit"
)

// WelcomeGiftPrize is one prize of the welcome-gift draw. A VIP prize moves
// the user to their VIP group for VipDays; a credit prize adds CreditCNY yuan
// of test credit. Weight is the prize's share of the draw against the other
// prizes; 0 takes it out.
type WelcomeGiftPrize struct {
	Kind      string  `json:"kind"`
	VipDays   int     `json:"vip_days"`
	CreditCNY float64 `json:"credit_cny"`
	Weight    int     `json:"weight"`
}

// WelcomeGiftSetting gives every user who registers from StartTime on one
// draw of the welcome gift box. StartTime 0 gives no one a draw, so turning
// the gift on never hands it to every existing account; EndTime 0 keeps the
// draw open.
type WelcomeGiftSetting struct {
	Enabled   bool               `json:"enabled"`
	StartTime int64              `json:"start_time"`
	EndTime   int64              `json:"end_time"`
	Prizes    []WelcomeGiftPrize `json:"prizes"`
}

var welcomeGiftSetting = WelcomeGiftSetting{
	Prizes: []WelcomeGiftPrize{
		{Kind: WelcomeGiftPrizeVip, VipDays: 1, Weight: 60},
		{Kind: WelcomeGiftPrizeVip, VipDays: 7, Weight: 10},
		{Kind: WelcomeGiftPrizeCredit, CreditCNY: 5, Weight: 30},
	},
}

func init() {
	config.GlobalConfig.Register("welcome_gift_setting", &welcomeGiftSetting)
}

func GetWelcomeGiftSetting() *WelcomeGiftSetting {
	return &welcomeGiftSetting
}

// OpenAt reports whether a user registered at registeredAt may draw at now.
func (s *WelcomeGiftSetting) OpenAt(registeredAt int64, now int64) bool {
	if !s.Enabled || s.StartTime <= 0 || registeredAt < s.StartTime {
		return false
	}
	return s.EndTime <= 0 || now < s.EndTime
}

// DrawablePrizes lists the prizes that can be drawn: a positive weight and
// amount, and VIP prizes only when the user can be moved to a VIP group.
func (s *WelcomeGiftSetting) DrawablePrizes(vipAvailable bool) []WelcomeGiftPrize {
	prizes := make([]WelcomeGiftPrize, 0, len(s.Prizes))
	for _, prize := range s.Prizes {
		if prize.Weight <= 0 {
			continue
		}
		switch prize.Kind {
		case WelcomeGiftPrizeVip:
			if vipAvailable && prize.VipDays > 0 {
				prizes = append(prizes, prize)
			}
		case WelcomeGiftPrizeCredit:
			if prize.CreditCNY > 0 {
				prizes = append(prizes, prize)
			}
		}
	}
	return prizes
}
