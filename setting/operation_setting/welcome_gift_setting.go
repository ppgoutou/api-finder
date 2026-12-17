package operation_setting

import (
	"strings"

	"github.com/QuantumNous/new-api/setting/config"
)

const (
	WelcomeGiftPrizeVip    = "vip"
	WelcomeGiftPrizeCredit = "credit"
	// WelcomeGiftPrizeNone is a draw that won nothing: the chance left over
	// when the prizes add up to less than 100%.
	WelcomeGiftPrizeNone = "none"
)

// WelcomeGiftPrize is one prize of the welcome-gift draw. A VIP prize moves
// the user to their VIP group for VipDays; a credit prize adds CreditCNY yuan
// of test credit. Percent is the prize's chance out of 100; 0 takes it out.
type WelcomeGiftPrize struct {
	Kind      string  `json:"kind"`
	VipDays   int     `json:"vip_days"`
	CreditCNY float64 `json:"credit_cny"`
	Percent   float64 `json:"percent"`
	// Weight is the field prizes were saved with before chances became
	// percentages; a prize without Percent uses it as its percentage.
	Weight float64 `json:"weight,omitempty"`
}

// Chance returns the prize's chance out of 100.
func (p WelcomeGiftPrize) Chance() float64 {
	if p.Percent > 0 {
		return p.Percent
	}
	return p.Weight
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
	// The credit prizes cost money, so they go only to accounts that are
	// hard to mass-register; everyone else draws among the VIP prizes.
	// CreditEmailDomains lists the email domains, comma-separated, whose
	// accounts may win credit; empty allows every domain. An account signed
	// up through an OAuth provider may win credit whatever its domain.
	CreditEmailDomains string `json:"credit_email_domains"`
	// CreditIPDays keeps credit to one account per IP address in that many
	// days; 0 turns the check off.
	CreditIPDays int `json:"credit_ip_days"`
	// CreditDailyCNY caps the credit handed out in any 24 hours; 0 leaves it
	// uncapped.
	CreditDailyCNY float64 `json:"credit_daily_cny"`
}

// DefaultWelcomeGiftCreditEmailDomains are the mail providers that need a
// phone number or real identity to open an account.
const DefaultWelcomeGiftCreditEmailDomains = "gmail.com,googlemail.com,qq.com,foxmail.com,163.com,126.com,yeah.net,sina.com,outlook.com,hotmail.com,live.com,msn.com,icloud.com,me.com,yahoo.com"

// The default odds favour credit: a VIP prize leaves a new wallet empty, so
// it lets nobody try a model, and the credit covers about two short videos.
var welcomeGiftSetting = WelcomeGiftSetting{
	Prizes: []WelcomeGiftPrize{
		{Kind: WelcomeGiftPrizeVip, VipDays: 1, Percent: 15},
		{Kind: WelcomeGiftPrizeVip, VipDays: 7, Percent: 5},
		{Kind: WelcomeGiftPrizeCredit, CreditCNY: 10, Percent: 80},
	},
	CreditEmailDomains: DefaultWelcomeGiftCreditEmailDomains,
	CreditIPDays:       30,
	CreditDailyCNY:     200,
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

// DrawablePrizes lists the prizes that can be drawn: a positive chance and
// amount, and VIP prizes only when the user can be moved to a VIP group.
func (s *WelcomeGiftSetting) DrawablePrizes(vipAvailable bool) []WelcomeGiftPrize {
	prizes := make([]WelcomeGiftPrize, 0, len(s.Prizes))
	for _, prize := range s.Prizes {
		if prize.Chance() <= 0 {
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

// CreditEmailAllowed reports whether an account with this email may win a
// credit prize by its domain.
func (s *WelcomeGiftSetting) CreditEmailAllowed(email string) bool {
	domains := strings.TrimSpace(s.CreditEmailDomains)
	if domains == "" {
		return true
	}
	_, domain, found := strings.Cut(strings.ToLower(strings.TrimSpace(email)), "@")
	if !found || domain == "" {
		return false
	}
	for allowed := range strings.SplitSeq(domains, ",") {
		if strings.EqualFold(strings.TrimSpace(allowed), domain) {
			return true
		}
	}
	return false
}
