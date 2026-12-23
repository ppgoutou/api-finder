package model

import (
	"fmt"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func setupUSDTBonusOrder(t *testing.T, userId int, tradeNo string, bonusTiers string) {
	t.Helper()
	require.NoError(t, DB.AutoMigrate(&USDTOrder{}, &USDTReceipt{}, &Redemption{}))
	t.Cleanup(func() {
		DB.Exec("DELETE FROM usdt_orders")
		DB.Exec("DELETE FROM usdt_receipts")
		DB.Exec("DELETE FROM top_ups")
		DB.Exec("DELETE FROM users")
		DB.Exec("DELETE FROM logs")
	})
	require.NoError(t, DB.Create(&User{Id: userId, Username: fmt.Sprintf("usdt_%d", userId), AffCode: fmt.Sprintf("usdt%d", userId), Status: common.UserStatusEnabled, Group: "default"}).Error)
	require.NoError(t, CreateUSDTOrder(&TopUp{
		UserId: userId, Amount: 500, Money: 500, TradeNo: tradeNo,
		PaymentMethod: PaymentMethodUSDT, PaymentProvider: PaymentProviderUSDT,
		Status: common.TopUpStatusPending,
	}, &USDTOrder{
		TradeNo: tradeNo, UserId: userId, ExpectedAmount: "500", ReceivedTotal: "0",
		DiscountRate: "1", BonusTiers: bonusTiers, SyncStatus: USDTOrderSyncOpen,
	}, nil))
}

func usdtSnapshot(tradeNo string, userId int, amounts ...string) *USDTIntentSnapshot {
	snapshot := &USDTIntentSnapshot{IntentId: "pi_test", TradeNo: tradeNo, PayerRef: USDTPayerRef(userId), Status: "received"}
	for i, amount := range amounts {
		snapshot.Receipts = append(snapshot.Receipts, USDTReceipt{
			Network: "tron", TxHash: fmt.Sprintf("%064d", i+1), LogIndex: 0, Amount: amount,
		})
	}
	return snapshot
}

func usdQuota(usd float64) int {
	return int(usd * common.QuotaPerUnit)
}

// The bonus follows the tier that all credited transfers of an order reach
// together, is paid once however often the order settles, and stays out of
// the quota that counts as paid.
func TestSettleUSDTIntentBonus(t *testing.T) {
	const userId, tradeNo = 401, "usdt_bonus_order"
	setupUSDTBonusOrder(t, userId, tradeNo, "100:5,500:8")

	steps := []struct {
		name      string
		amounts   []string
		wantQuota int
		wantBonus int
	}{
		{name: "60 USDT is below the first tier", amounts: []string{"60"}, wantQuota: usdQuota(60), wantBonus: 0},
		{name: "a second transfer lifts the order to 105 USDT and 5%", amounts: []string{"60", "45"}, wantQuota: usdQuota(105 * 1.05), wantBonus: usdQuota(5.25)},
		{name: "the same snapshot again pays nothing more", amounts: []string{"60", "45"}, wantQuota: usdQuota(105 * 1.05), wantBonus: usdQuota(5.25)},
		{name: "reaching 505 USDT tops the bonus up to 8%", amounts: []string{"60", "45", "400"}, wantQuota: usdQuota(505 * 1.08), wantBonus: usdQuota(40.4)},
	}
	for _, step := range steps {
		require.NoError(t, SettleUSDTIntent(usdtSnapshot(tradeNo, userId, step.amounts...), "127.0.0.1"), step.name)
		quota, err := GetUserQuota(userId, true)
		require.NoError(t, err)
		assert.Equal(t, step.wantQuota, quota, step.name)
		var order USDTOrder
		require.NoError(t, DB.Where("trade_no = ?", tradeNo).First(&order).Error)
		assert.Equal(t, step.wantBonus, order.BonusQuota, step.name)
	}

	var topUp TopUp
	require.NoError(t, DB.Where("trade_no = ?", tradeNo).First(&topUp).Error)
	assert.Equal(t, usdQuota(505), topUp.CreditedQuota)
	assert.InDelta(t, 505, topUp.Money, 1e-9)
}

func TestSettleUSDTIntentWithoutBonus(t *testing.T) {
	cases := []struct {
		name    string
		tiers   string
		amounts []string
	}{
		{name: "order made with no promotion", tiers: "", amounts: []string{"600"}},
		{name: "an exchange fee leaves the order short of the tier", tiers: "100:5,500:8", amounts: []string{"99.5"}},
	}
	for i, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			userId, tradeNo := 420+i, fmt.Sprintf("usdt_plain_%d", i)
			setupUSDTBonusOrder(t, userId, tradeNo, tc.tiers)
			require.NoError(t, SettleUSDTIntent(usdtSnapshot(tradeNo, userId, tc.amounts...), "127.0.0.1"))
			var order USDTOrder
			require.NoError(t, DB.Where("trade_no = ?", tradeNo).First(&order).Error)
			assert.Zero(t, order.BonusQuota)
		})
	}
}

func TestParseUSDTBonusTiers(t *testing.T) {
	tiers, err := setting.ParseUSDTBonusTiers(" 500:8 , 100:5 ")
	require.NoError(t, err)
	assert.Equal(t, "100:5,500:8", setting.FormatUSDTBonusTiers(tiers))

	for _, raw := range []string{"100", "0:5", "100:0", "100:51", "100:5,500:5", "100:8,500:5", "100:5,100:8", "x:5"} {
		_, err := setting.ParseUSDTBonusTiers(raw)
		assert.Error(t, err, raw)
	}
}
