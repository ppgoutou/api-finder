package controller

import (
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
)

func withSignupPromos(t *testing.T, giftOn, bonusOn, usdtOn bool) {
	t.Helper()
	if err := i18n.Init(); err != nil {
		t.Fatal(err)
	}
	gift := operation_setting.GetWelcomeGiftSetting()
	bonus := operation_setting.GetNewUserTopupBonusSetting()
	payment := operation_setting.GetPaymentSetting()
	savedGift, savedBonus, savedPayment := *gift, *bonus, *payment
	savedUSDT := []string{setting.USDTGatewayAddress, setting.USDTClientId, setting.USDTApiSecret,
		setting.USDTWebhookSecret, setting.USDTEnvironment, setting.USDTContractAddress, setting.USDTBonusTiers}
	savedEnabled, savedPaused, savedEnds := setting.USDTEnabled, setting.USDTPaused, setting.USDTBonusEndsAt
	savedAddress := system_setting.ServerAddress
	t.Cleanup(func() {
		*gift, *bonus, *payment = savedGift, savedBonus, savedPayment
		setting.USDTGatewayAddress, setting.USDTClientId, setting.USDTApiSecret = savedUSDT[0], savedUSDT[1], savedUSDT[2]
		setting.USDTWebhookSecret, setting.USDTEnvironment, setting.USDTContractAddress = savedUSDT[3], savedUSDT[4], savedUSDT[5]
		setting.USDTBonusTiers = savedUSDT[6]
		setting.USDTEnabled, setting.USDTPaused, setting.USDTBonusEndsAt = savedEnabled, savedPaused, savedEnds
		system_setting.ServerAddress = savedAddress
	})

	gift.Enabled, gift.StartTime, gift.EndTime = giftOn, 1, 0
	gift.Prizes = []operation_setting.WelcomeGiftPrize{
		{Kind: operation_setting.WelcomeGiftPrizeVip, VipDays: 1, Percent: 15},
		{Kind: operation_setting.WelcomeGiftPrizeVip, VipDays: 7, Percent: 5},
		{Kind: operation_setting.WelcomeGiftPrizeCredit, CreditCNY: 10, Percent: 80},
	}
	bonus.Enabled, bonus.WindowHours, bonus.Percent, bonus.MaxBonusUSD = bonusOn, 24, 10, 20

	payment.ComplianceConfirmed = usdtOn
	payment.ComplianceTermsVersion = operation_setting.CurrentComplianceTermsVersion
	setting.USDTEnabled, setting.USDTPaused, setting.USDTBonusEndsAt = usdtOn, false, 0
	setting.USDTGatewayAddress, setting.USDTClientId, setting.USDTApiSecret = "https://gw.test", "id", "secret"
	setting.USDTWebhookSecret, setting.USDTEnvironment, setting.USDTContractAddress = "hook", "sandbox", "contract"
	setting.USDTBonusTiers = "100:5,500:8"
	system_setting.ServerAddress = "https://site.test/"
}

func TestSignupEmailPromosListOffersThatAreOn(t *testing.T) {
	withSignupPromos(t, true, true, true)

	got := signupEmailPromos("zh-CN", 1_800_000_000)

	for _, want := range []string{
		"新用户福利",
		"最高 7 天 VIP，或 ¥10 体验额度",
		"注册后 24 小时内首次充值，额外加赠 10% 额度，最多送 $20。",
		"满 100 USDT 送 5%，满 500 USDT 送 8%",
		`href="https://site.test/pricing"`,
	} {
		if !strings.Contains(got, want) {
			t.Fatalf("mail is missing %q:\n%s", want, got)
		}
	}
}

func TestSignupEmailPromosLeaveOutOffersThatAreOff(t *testing.T) {
	withSignupPromos(t, true, false, false)

	got := signupEmailPromos("en", 1_800_000_000)
	if !strings.Contains(got, "up to 7 days of VIP or ¥10 of credit") {
		t.Fatalf("gift missing:\n%s", got)
	}
	if strings.Contains(got, "first top-up") || strings.Contains(got, "USDT") {
		t.Fatalf("mail shows an offer that is off:\n%s", got)
	}

	withSignupPromos(t, false, false, false)
	if got := signupEmailPromos("en", 1_800_000_000); got != "" {
		t.Fatalf("expected no offer block, got:\n%s", got)
	}
}
