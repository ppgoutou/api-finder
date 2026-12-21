package model

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func setupNewUserBonusTest(t *testing.T, setting operation_setting.NewUserTopupBonusSetting) {
	t.Helper()
	truncateTables(t)
	oldQuotaPerUnit := common.QuotaPerUnit
	common.QuotaPerUnit = 500000
	current := operation_setting.GetNewUserTopupBonusSetting()
	old := *current
	*current = setting
	t.Cleanup(func() {
		common.QuotaPerUnit = oldQuotaPerUnit
		*current = old
	})
}

// newUserWithStripeOrder makes a user who signed up signedUpAgo seconds ago
// and a pending Stripe order of money USD made now.
func newUserWithStripeOrder(t *testing.T, id int, signedUpAgo int64, tradeNo string, money float64) {
	t.Helper()
	now := common.GetTimestamp()
	require.NoError(t, DB.Create(&User{Id: id, Username: tradeNo, Status: common.UserStatusEnabled, CreatedAt: now - signedUpAgo}).Error)
	require.NoError(t, DB.Create(&TopUp{UserId: id, Amount: int64(money), Money: money, TradeNo: tradeNo, PaymentMethod: PaymentMethodStripe,
		PaymentProvider: PaymentProviderStripe, CreateTime: now, Status: common.TopUpStatusPending}).Error)
}

func addStripeOrder(t *testing.T, id int, tradeNo string, money float64) {
	t.Helper()
	require.NoError(t, DB.Create(&TopUp{UserId: id, Amount: int64(money), Money: money, TradeNo: tradeNo, PaymentMethod: PaymentMethodStripe,
		PaymentProvider: PaymentProviderStripe, CreateTime: common.GetTimestamp(), Status: common.TopUpStatusPending}).Error)
}

var bonusOn = operation_setting.NewUserTopupBonusSetting{Enabled: true, WindowHours: 24, Percent: 20, MaxBonusUSD: 10}

func TestNewUserTopupBonusOnFirstTopUpInsideWindow(t *testing.T) {
	setupNewUserBonusTest(t, bonusOn)
	newUserWithStripeOrder(t, 701, 3600, "NUB-FIRST", 10)

	offer, err := NewUserTopupBonusOfferFor(701)
	require.NoError(t, err)
	require.NotNil(t, offer)
	assert.Equal(t, float64(20), offer.Percent)

	require.NoError(t, Recharge("NUB-FIRST", "cus_1", "127.0.0.1"))
	// $10 credited plus 20%.
	assert.Equal(t, 6_000_000, getUserQuotaForPaymentGuardTest(t, 701))

	offer, err = NewUserTopupBonusOfferFor(701)
	require.NoError(t, err)
	assert.Nil(t, offer, "the offer ends with the first top-up")

	addStripeOrder(t, 701, "NUB-SECOND", 10)
	require.NoError(t, Recharge("NUB-SECOND", "cus_1", "127.0.0.1"))
	assert.Equal(t, 11_000_000, getUserQuotaForPaymentGuardTest(t, 701), "a second top-up gets no bonus")
}

func TestNewUserTopupBonusGrantsNothing(t *testing.T) {
	testCases := []struct {
		name        string
		setting     operation_setting.NewUserTopupBonusSetting
		signedUpAgo int64
	}{
		{name: "order made after the window", setting: bonusOn, signedUpAgo: 25 * 3600},
		{name: "bonus switched off", setting: operation_setting.NewUserTopupBonusSetting{WindowHours: 24, Percent: 20}, signedUpAgo: 60},
	}
	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			setupNewUserBonusTest(t, tc.setting)
			newUserWithStripeOrder(t, 702, tc.signedUpAgo, "NUB-NONE", 10)

			offer, err := NewUserTopupBonusOfferFor(702)
			require.NoError(t, err)
			assert.Nil(t, offer)
			require.NoError(t, Recharge("NUB-NONE", "cus_2", "127.0.0.1"))
			assert.Equal(t, 5_000_000, getUserQuotaForPaymentGuardTest(t, 702))
		})
	}
}

func TestNewUserTopupBonusIsCapped(t *testing.T) {
	setupNewUserBonusTest(t, bonusOn)
	newUserWithStripeOrder(t, 703, 60, "NUB-CAP", 100)

	require.NoError(t, Recharge("NUB-CAP", "cus_3", "127.0.0.1"))
	// $100 plus a bonus capped at $10, not $20.
	assert.Equal(t, 55_000_000, getUserQuotaForPaymentGuardTest(t, 703))
}

func TestNewUserTopupBonusFollowsRefundAndDisputeRestore(t *testing.T) {
	setupNewUserBonusTest(t, bonusOn)
	newUserWithStripeOrder(t, 704, 60, "NUB-REFUND", 10)
	require.NoError(t, Recharge("NUB-REFUND", "cus_4", "127.0.0.1"))
	require.Equal(t, 6_000_000, getUserQuotaForPaymentGuardTest(t, 704))

	_, err := ReverseStripeTopUp("NUB-REFUND", common.TopUpStatusDisputed, "127.0.0.1")
	require.NoError(t, err)
	assert.Equal(t, 0, getUserQuotaForPaymentGuardTest(t, 704), "the dispute takes back the top-up and its bonus")

	_, err = RestoreDisputedStripeTopUp("NUB-REFUND", "127.0.0.1")
	require.NoError(t, err)
	assert.Equal(t, 6_000_000, getUserQuotaForPaymentGuardTest(t, 704), "a dispute won gives both back")
}

func TestNewUserTopupBonusAndAffRebateOneOrTheOther(t *testing.T) {
	payment := operation_setting.GetPaymentSetting()
	oldPayment := *payment
	oldPercent, oldWindow := common.AffRebatePercent, common.AffRebateWindowDays
	t.Cleanup(func() {
		*payment = oldPayment
		common.AffRebatePercent, common.AffRebateWindowDays = oldPercent, oldWindow
	})
	payment.ComplianceConfirmed = true
	payment.ComplianceTermsVersion = operation_setting.CurrentComplianceTermsVersion
	common.AffRebatePercent, common.AffRebateWindowDays = 10, 0

	rebatesFor := func(tradeNo string) int64 {
		var count int64
		require.NoError(t, DB.Model(&AffRebate{}).Where("source_ref = ?", tradeNo).Count(&count).Error)
		return count
	}
	testCases := []struct {
		name            string
		exclusive       bool
		firstHasRebate  int64
		secondHasRebate int64
	}{
		{name: "switch off: bonus and rebate both", exclusive: false, firstHasRebate: 1, secondHasRebate: 1},
		{name: "switch on: bonus top-up earns no rebate", exclusive: true, firstHasRebate: 0, secondHasRebate: 1},
	}
	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			setting := bonusOn
			setting.ExclusiveWithAffRebate = tc.exclusive
			setupNewUserBonusTest(t, setting)
			require.NoError(t, DB.Create(&User{Id: 710, Username: "inviter", AffCode: "inv710", Status: common.UserStatusEnabled}).Error)
			newUserWithStripeOrder(t, 711, 60, "NUB-AFF-1", 10)
			require.NoError(t, DB.Model(&User{}).Where("id = ?", 711).Update("inviter_id", 710).Error)

			require.NoError(t, Recharge("NUB-AFF-1", "cus_5", "127.0.0.1"))
			assert.Equal(t, 6_000_000, getUserQuotaForPaymentGuardTest(t, 711), "the bonus is paid either way")
			assert.Equal(t, tc.firstHasRebate, rebatesFor("NUB-AFF-1"))

			addStripeOrder(t, 711, "NUB-AFF-2", 10)
			require.NoError(t, Recharge("NUB-AFF-2", "cus_5", "127.0.0.1"))
			assert.Equal(t, tc.secondHasRebate, rebatesFor("NUB-AFF-2"), "a top-up without the bonus earns the rebate")
		})
	}
}
