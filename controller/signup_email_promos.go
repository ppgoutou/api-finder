package controller

import (
	"fmt"
	"html"
	"strings"

	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/shopspring/decimal"
)

// signupEmailPromos lists, under the sign-up verification code, the offers a
// new account gets right now. Each one shows only while it is switched on, so
// the mail never promises what the site will not give. Empty when none is on.
func signupEmailPromos(lang string, now int64) string {
	items := make([]string, 0, 3)

	gift := operation_setting.GetWelcomeGiftSetting()
	if gift.OpenAt(now, now) {
		maxDays, maxCredit, maxCards := 0, 0.0, 0
		for _, prize := range gift.DrawablePrizes(true, operation_setting.GetVideoCardSetting().OpenToEveryone()) {
			switch prize.Kind {
			case operation_setting.WelcomeGiftPrizeVip:
				maxDays = max(maxDays, prize.VipDays)
			case operation_setting.WelcomeGiftPrizeCredit:
				maxCredit = max(maxCredit, prize.CreditCNY)
			case operation_setting.WelcomeGiftPrizeCards:
				maxCards = max(maxCards, prize.Cards)
			}
		}
		switch {
		case maxDays > 0 && maxCredit > 0:
			items = append(items, i18n.Translate(lang, i18n.MsgEmailPromoGiftBoth, map[string]any{
				"Days": maxDays, "Credit": formatPromoNumber(maxCredit)}))
		case maxCredit > 0:
			items = append(items, i18n.Translate(lang, i18n.MsgEmailPromoGiftCredit, map[string]any{
				"Credit": formatPromoNumber(maxCredit)}))
		case maxDays > 0:
			items = append(items, i18n.Translate(lang, i18n.MsgEmailPromoGiftVip, map[string]any{
				"Days": maxDays}))
		}
		if maxCards > 0 {
			items = append(items, i18n.Translate(lang, i18n.MsgEmailPromoGiftCards, map[string]any{"Cards": maxCards}))
		}
	}

	bonus := operation_setting.GetNewUserTopupBonusSetting()
	if bonus.EndsAt(now) > 0 {
		params := map[string]any{
			"Hours":   bonus.WindowHours,
			"Percent": formatPromoNumber(bonus.Percent),
		}
		key := i18n.MsgEmailPromoTopupBonus
		if bonus.MaxBonusUSD > 0 {
			key = i18n.MsgEmailPromoTopupBonusCapped
			params["Max"] = formatPromoNumber(bonus.MaxBonusUSD)
		}
		items = append(items, i18n.Translate(lang, key, params))
	}

	if service.CanStartUSDTTopUp() {
		tiers := setting.ActiveUSDTBonusTiers(now)
		parts := make([]string, 0, len(tiers))
		for _, tier := range tiers {
			parts = append(parts, i18n.Translate(lang, i18n.MsgEmailPromoUSDTTier, map[string]any{
				"Min": tier.MinUSDT.String(), "Percent": tier.Percent.String()}))
		}
		if len(parts) > 0 {
			items = append(items, i18n.Translate(lang, i18n.MsgEmailPromoUSDT, map[string]any{
				"Tiers": strings.Join(parts, i18n.Translate(lang, i18n.MsgEmailPromoSeparator))}))
		}
	}

	if len(items) == 0 {
		return ""
	}
	var b strings.Builder
	b.WriteString(`<div style="margin:0 0 20px;padding:18px 0 0;border-top:1px solid #e4e4e7;font-size:14px;line-height:24px;color:#0a0a0a;">`)
	fmt.Fprintf(&b, `<p style="margin:0 0 4px;font-weight:600;">%s</p>`,
		html.EscapeString(i18n.Translate(lang, i18n.MsgEmailPromoTitle)))
	b.WriteString(`<ul style="margin:0;padding-left:20px;line-height:24px;">`)
	for _, item := range items {
		fmt.Fprintf(&b, "<li>%s</li>", html.EscapeString(item))
	}
	b.WriteString("</ul>")
	if address := strings.TrimRight(system_setting.ServerAddress, "/"); address != "" {
		fmt.Fprintf(&b, `<p style="margin:4px 0 0;"><a href="%s" style="color:#1d4ed8;">%s</a></p>`,
			html.EscapeString(address+"/pricing"), html.EscapeString(i18n.Translate(lang, i18n.MsgEmailPromoLink)))
	}
	b.WriteString("</div>")
	return b.String()
}

// formatPromoNumber prints 10 as "10" and 7.5 as "7.5".
func formatPromoNumber(value float64) string {
	return decimal.NewFromFloat(value).Round(2).String()
}
