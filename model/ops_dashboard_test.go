package model

import (
	"encoding/json"
	"strconv"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const (
	opsTestDay   = int64(24 * 60 * 60)
	opsTestStart = 20 * opsTestDay
	opsTestEnd   = 23*opsTestDay - 1
)

var opsTestUnit = int64(common.QuotaPerUnit)

func opsTestQuery(channel string) OpsDashboardQuery {
	return OpsDashboardQuery{
		Start:           opsTestStart,
		End:             opsTestEnd,
		Now:             opsTestEnd,
		Channel:         channel,
		ExcludeInternal: true,
	}
}

// seedOpsDashboard writes one small site: an administrator, three customers
// with activity in the reported period, and one customer who only paid before
// it. seedOpsDashboard clears every table it writes, before and after the test.
func seedOpsDashboard(t *testing.T) {
	t.Helper()
	require.NoError(t, DB.AutoMigrate(&User{}, &TopUp{}, &QuotaData{}, &PerfMetric{}, &Task{}, &Channel{},
		&Redemption{}, &AffRebate{}, &Checkin{}, &USDTReceipt{}, &Log{}, &TestCredit{}))
	wipe := func() {
		for _, table := range []string{"users", "top_ups", "quota_data", "perf_metrics", "tasks", "channels",
			"redemptions", "aff_rebates", "checkins", "usdt_receipts", "logs", "test_credits"} {
			require.NoError(t, DB.Exec("DELETE FROM "+table).Error)
		}
	}
	wipe()
	t.Cleanup(wipe)

	users := []User{
		{Id: 1, Username: "ops_admin", Password: "x", AffCode: "aff1", Role: common.RoleAdminUser, Quota: 1000, UsedQuota: 500, CreatedAt: opsTestStart + 5},
		{Id: 2, Username: "ops_new", Password: "x", AffCode: "aff2", Role: common.RoleCommonUser, Quota: 200, UsedQuota: 300, CreatedAt: opsTestStart + 10, OidcId: "google-sub-2", InviterId: 3},
		{Id: 3, Username: "ops_paid", Password: "x", AffCode: "aff3", Role: common.RoleCommonUser, UsedQuota: 100, CreatedAt: opsTestStart - 10},
		{Id: 4, Username: "ops_owing", Password: "x", AffCode: "aff4", Role: common.RoleCommonUser, Quota: -50, UsedQuota: 50, CreatedAt: opsTestStart - 10},
		{Id: 5, Username: "ops_dormant", Password: "x", AffCode: "aff5", Role: common.RoleCommonUser, Quota: 400, CreatedAt: opsTestStart - 100000},
		// Holds only a sign-up bonus: a balance that nobody prepaid.
		{Id: 6, Username: "ops_bonus", Password: "x", AffCode: "aff6", Role: common.RoleCommonUser, Quota: 300, CreatedAt: 1},
	}
	for i := range users {
		accessToken := "token-" + users[i].Username
		users[i].AccessToken = &accessToken
		require.NoError(t, DB.Omit("AdminPermissions").Create(&users[i]).Error)
	}

	orders := []TopUp{
		{UserId: 1, TradeNo: "o-admin", PaymentProvider: PaymentProviderStripe, PaymentMethod: "stripe", Amount: 9, Money: 9, Status: common.TopUpStatusSuccess, CompleteTime: opsTestStart + 1},
		{UserId: 2, TradeNo: "o-stripe", PaymentProvider: PaymentProviderStripe, PaymentMethod: "stripe", Amount: 68, Money: 10, Status: common.TopUpStatusSuccess, CompleteTime: opsTestStart + 100},
		{UserId: 2, TradeNo: "o-usdt", PaymentProvider: PaymentProviderUSDT, PaymentMethod: "usdt", Amount: 68, Money: 5, Status: common.TopUpStatusSuccess, CompleteTime: opsTestStart + opsTestDay + 5},
		{UserId: 3, TradeNo: "o-epay", PaymentProvider: PaymentProviderEpay, PaymentMethod: "alipay", Amount: 3, Money: 20.4, Status: common.TopUpStatusSuccess, CompleteTime: opsTestStart + 2*opsTestDay},
		{UserId: 3, TradeNo: "o-refund", PaymentProvider: PaymentProviderStripe, PaymentMethod: "stripe", Amount: 20, Money: 2, Status: common.TopUpStatusRefunded, CompleteTime: opsTestStart + 50},
		{UserId: 4, TradeNo: "o-dispute", PaymentProvider: PaymentProviderStripe, PaymentMethod: "stripe", Amount: 1, Money: 1, Status: common.TopUpStatusDisputed, CompleteTime: opsTestStart + 60},
		{UserId: 4, TradeNo: "o-failed", PaymentProvider: PaymentProviderStripe, PaymentMethod: "stripe", Amount: 1, Money: 1, Status: common.TopUpStatusFailed, CreateTime: opsTestStart + 70},
		{UserId: 4, TradeNo: "o-expired", PaymentProvider: PaymentProviderUSDT, PaymentMethod: "usdt", Amount: 1, Money: 1, Status: common.TopUpStatusExpired, CreateTime: opsTestStart + 71},
		{UserId: 4, TradeNo: "o-fresh", PaymentProvider: PaymentProviderStripe, PaymentMethod: "stripe", Amount: 1, Money: 1, Status: common.TopUpStatusPending, CreateTime: opsTestEnd - 100},
		{UserId: 4, TradeNo: "o-overdue", PaymentProvider: PaymentProviderUSDT, PaymentMethod: "usdt", Amount: 1, Money: 1, Status: common.TopUpStatusPending, CreateTime: opsTestEnd - 2*opsTestDay},
		// A subscription purchase is not a wallet top-up.
		{UserId: 2, TradeNo: "o-subscription", PaymentMethod: "stripe", Amount: 0, Money: 99, Status: common.TopUpStatusSuccess, CompleteTime: opsTestStart + 5},
		// A legacy row names its channel through the payment method only.
		{UserId: 5, TradeNo: "o-legacy", PaymentMethod: "stripe", Amount: 5, Money: 7, Status: common.TopUpStatusSuccess, CompleteTime: opsTestStart - opsTestDay},
	}
	require.NoError(t, DB.Create(&orders).Error)

	usage := []QuotaData{
		{UserID: 1, Username: "ops_admin", ModelName: "model-a", ChannelID: 1, CreatedAt: opsTestStart, Count: 5, Quota: 999},
		{UserID: 2, Username: "ops_new", ModelName: "model-a", ChannelID: 1, CreatedAt: opsTestStart + 3600, Count: 2, Quota: 100},
		{UserID: 3, Username: "ops_paid", ModelName: "model-b", ChannelID: 2, CreatedAt: opsTestStart + opsTestDay + 3600, Count: 1, Quota: 40},
		{UserID: 2, Username: "ops_new", ModelName: "model-a", ChannelID: 1, CreatedAt: opsTestStart - 3600, Count: 1, Quota: 7},
	}
	require.NoError(t, DB.Create(&usage).Error)
	require.NoError(t, DB.Create(&PerfMetric{ModelName: "model-a", Group: "default", BucketTs: opsTestStart, RequestCount: 10, SuccessCount: 9, TotalLatencyMs: 1000, TtftSumMs: 300, TtftCount: 3}).Error)

	channels := []Channel{
		{Id: 1, Name: "low", Key: "k1", Status: common.ChannelStatusEnabled, Balance: 10, BalanceUpdatedTime: 1},
		{Id: 2, Name: "healthy", Key: "k2", Status: common.ChannelStatusEnabled, Balance: 500, BalanceUpdatedTime: 1},
		{Id: 3, Name: "disabled", Key: "k3", Status: common.ChannelStatusManuallyDisabled, Balance: 1, BalanceUpdatedTime: 1},
		{Id: 4, Name: "unfetched", Key: "k4", Status: common.ChannelStatusEnabled},
	}
	require.NoError(t, DB.Create(&channels).Error)

	tasks := []Task{
		{UserId: 2, ChannelId: 1, Status: TaskStatusSuccess, CreatedAt: opsTestStart + 1, SubmitTime: opsTestStart + 1, FinishTime: opsTestStart + 301, Properties: Properties{OriginModelName: "video-a"}},
		{UserId: 2, ChannelId: 1, Status: TaskStatusFailure, FailReason: "boom", CreatedAt: opsTestStart + 2},
		{UserId: 3, ChannelId: 1, Status: TaskStatusFailure, FailReason: "boom", CreatedAt: opsTestStart + 3},
		// Still running: its charge is held, not used.
		{UserId: 3, ChannelId: 2, Status: TaskStatusQueued, Quota: 20, CreatedAt: opsTestStart + 4},
		{UserId: 1, ChannelId: 1, Status: TaskStatusFailure, FailReason: "admin", CreatedAt: opsTestStart + 5},
	}
	require.NoError(t, DB.Create(&tasks).Error)

	redemptions := []Redemption{
		{Key: "ops-key-in-period", Status: common.RedemptionCodeStatusUsed, Quota: 1000, UsedUserId: 2, RedeemedTime: opsTestStart + 1},
		{Key: "ops-key-before-period", Status: common.RedemptionCodeStatusUsed, Quota: 500, UsedUserId: 2, RedeemedTime: opsTestStart - 10},
		{Key: "ops-key-unused", Status: common.RedemptionCodeStatusEnabled, Quota: 700},
	}
	require.NoError(t, DB.Create(&redemptions).Error)
	rebates := []AffRebate{
		{InviterId: 3, InviteeId: 2, SourceType: AffRebateSourceTopUp, SourceRef: "o-stripe", RebateQuota: 300, Status: AffRebateStatusSettled, SettledAt: opsTestStart + 2},
		{InviterId: 3, InviteeId: 2, SourceType: AffRebateSourceTopUp, SourceRef: "o-usdt", RebateQuota: 900, Status: AffRebateStatusPending},
	}
	require.NoError(t, DB.Create(&rebates).Error)
	require.NoError(t, DB.Create(&Checkin{UserId: 3, CheckinDate: "1970-01-21", QuotaAwarded: 20, CreatedAt: opsTestStart + 3}).Error)

	testCredits := []TestCredit{
		// Used more than granted: the whole grant counts as spent.
		{UserId: 2, Quota: 100, CreatedAt: opsTestStart + 10},
		// Granted twice and barely used: only what was used counts.
		{UserId: 5, Quota: 40, CreatedAt: opsTestStart - 10},
		{UserId: 5, Quota: 60, CreatedAt: opsTestStart + 20},
		{UserId: 1, Quota: 1000, CreatedAt: opsTestStart + 30},
		// All usage came before the grant: none of the credit is spent yet.
		{UserId: 3, Quota: 50, UsedQuotaAtGrant: 100, CreatedAt: opsTestStart + 40},
		// Part of the usage came after the grant.
		{UserId: 4, Quota: 30, UsedQuotaAtGrant: 40, CreatedAt: opsTestStart + 50},
	}
	require.NoError(t, DB.Create(&testCredits).Error)

	refundLogs := []Log{
		{UserId: 2, Type: LogTypeRefund, ModelName: "model-a", ChannelId: 1, Quota: 30, CreatedAt: opsTestStart + 3700},
		{UserId: 3, Type: LogTypeRefund, ModelName: "model-b", ChannelId: 2, Quota: 10, CreatedAt: opsTestStart + opsTestDay + 3700},
		{UserId: 2, Type: LogTypeRefund, ModelName: "model-a", ChannelId: 1, Quota: 2, CreatedAt: opsTestStart - 100},
		{UserId: 1, Type: LogTypeRefund, ModelName: "model-a", ChannelId: 1, Quota: 500, CreatedAt: opsTestStart + 1},
		// Only refunds reduce usage; a consume log is already in quota_data.
		{UserId: 2, Type: LogTypeConsume, ModelName: "model-a", ChannelId: 1, Quota: 5, CreatedAt: opsTestStart + 3800},
	}
	require.NoError(t, DB.Create(&refundLogs).Error)

	receipts := []USDTReceipt{
		{Network: "tron", TxHash: "unmatched", Status: USDTReceiptStatusUnmatched},
		{Network: "tron", TxHash: "credited", Status: USDTReceiptStatusCredited},
	}
	require.NoError(t, DB.Create(&receipts).Error)
}

func assertOpsDashboardFigures(t *testing.T) {
	t.Helper()
	seedOpsDashboard(t)

	got, err := GetOpsDashboard(opsTestQuery(OpsChannelAll))
	require.NoError(t, err)

	assert.Equal(t, OpsPeriodStats{
		TopupQuota:     18 * opsTestUnit,
		TopupOrders:    3,
		RefundQuota:    2 * opsTestUnit,
		RefundOrders:   1,
		DisputedOrders: 1,
		ClosedOrders:   2,
		NewUsers:       1,
		Payers:         2,
		// ops_new first paid with a redemption code before the period.
		NewPayers:         1,
		ActiveUsers:       2,
		UsedQuota:         80,
		OtherCreditQuota:  320,
		TestCreditQuota:   240,
		RegisteredPayers:  1,
		RepeatPayers:      1,
		Redemptions:       1,
		RedemptionQuota:   1000,
		TaskSuccess:       1,
		TaskFailure:       2,
		TaskAvgSeconds:    300,
		TaskMedianSeconds: 300,
	}, got.Current)
	assert.Equal(t, OpsPeriodStats{
		TopupQuota:  7 * opsTestUnit,
		TopupOrders: 1,
		// A redemption code is a payment: ops_new redeemed one in this period.
		Payers:           2,
		NewPayers:        2,
		NewUsers:         3,
		ActiveUsers:      1,
		UsedQuota:        5,
		TestCreditQuota:  40,
		RegisteredPayers: 2,
		Redemptions:      1,
		RedemptionQuota:  500,
	}, got.Previous)

	assert.Equal(t, OpsWallet{
		TopupQuota:          25 * opsTestUnit,
		AllChannelsQuota:    25 * opsTestUnit,
		UsedQuota:           430,
		PendingTaskQuota:    20,
		BalanceQuota:        900,
		PrepaidUnspentQuota: 600,
		NegativeUsers:       1,
		NegativeQuota:       -50,
		OtherCredit:         OpsOtherCredit{RedemptionQuota: 1500, RebateQuota: 300, CheckinQuota: 20},
		RecentUsedQuota:     105,
		RecentUsedSeconds:   opsRunwayWindowSeconds,
		TestCredit:          OpsTestCredit{GrantedQuota: 280, UsedQuota: 110, Users: 4, UsedUpUsers: 1, PaidAfterUsers: 2},
	}, got.Wallet)
	assert.Equal(t, OpsUsers{Registered: 5, TotalPayers: 3, RepeatPayer: 1, Dormant: 1}, got.Users)
	assert.Equal(t, OpsPending{Pending: 1, Overdue: 1}, got.Pending)
	assert.Equal(t, OpsAlerts{OverdueOrders: 1, USDTExceptions: 1, DisputedOrders: 1, LowBalanceChannels: 1}, got.Alerts)
	assert.Equal(t, OpsLive{TasksQueued: 1}, got.Live)

	assert.Equal(t, []OpsChannelStats{
		{Channel: PaymentProviderStripe, TotalQuota: 17 * opsTestUnit, TopupQuota: 10 * opsTestUnit, TopupOrders: 1, Pending: 1, ClosedOrders: 1, FailedOrders: 1, RefundOrders: 1, DisputedOrders: 1},
		{Channel: PaymentProviderUSDT, TotalQuota: 5 * opsTestUnit, TopupQuota: 5 * opsTestUnit, TopupOrders: 1, Pending: 1, Overdue: 1, ClosedOrders: 1, ExpiredOrders: 1},
		{Channel: PaymentProviderEpay, TotalQuota: 3 * opsTestUnit, TopupQuota: 3 * opsTestUnit, TopupOrders: 1},
		{Channel: OpsChannelRedemption, TotalQuota: 1500, TopupQuota: 1000, TopupOrders: 1},
	}, got.Channels)

	assert.Equal(t, []OpsTrendDay{
		{Date: "1970-01-21", Topups: map[string]int64{PaymentProviderStripe: 10 * opsTestUnit, OpsChannelRedemption: 1000}, UsedQuota: 70, NewUsers: 1, ActiveUsers: 1, TaskSuccess: 1, TaskFailure: 2},
		{Date: "1970-01-22", Topups: map[string]int64{PaymentProviderUSDT: 5 * opsTestUnit}, UsedQuota: 30, ActiveUsers: 1},
		{Date: "1970-01-23", Topups: map[string]int64{PaymentProviderEpay: 3 * opsTestUnit}, NewPayers: 1},
	}, got.Trend)

	assert.Equal(t, []OpsModelUsage{
		{ModelName: "model-a", Count: 2, Quota: 70},
		{ModelName: "model-b", Count: 1, Quota: 30},
	}, got.Models)
	assert.Equal(t, []OpsModelPerf{
		{ModelName: "model-a", Requests: 10, Successes: 9, AvgLatencyMs: 100, AvgTtftMs: 100},
	}, got.Perf)
	assert.Equal(t, OpsTasks{
		Success: 1,
		Failure: 2,
		Queued:  1,
		Reasons: []OpsFailReason{{Reason: "boom", Count: 2}},
	}, got.Tasks)

	assert.Equal(t, []OpsUpstream{
		{ChannelId: 1, Name: "low", Quota: 70, Count: 2, Balance: 10, BalanceUpdatedTime: 1, TaskSuccess: 1, TaskFailure: 2, RecentDailyQuota: []int64{0, 0, 0, 7, 100, 0, 0}},
		{ChannelId: 2, Name: "healthy", Quota: 30, Count: 1, Balance: 500, BalanceUpdatedTime: 1, RecentDailyQuota: []int64{0, 0, 0, 0, 0, 40, 0}},
		{ChannelId: 4, Name: "unfetched"},
	}, got.Upstream)
	assert.Equal(t, []OpsTopUser{
		{UserId: 2, Username: "ops_new", Quota: 70, Balance: 200, LastUsedAt: opsTestStart + 3600},
		{UserId: 3, Username: "ops_paid", Quota: 30, Balance: 0, LastUsedAt: opsTestStart + opsTestDay + 3600},
	}, got.TopUsers)

	stripe, err := GetOpsDashboard(opsTestQuery(PaymentProviderStripe))
	require.NoError(t, err)
	assert.Equal(t, 10*opsTestUnit, stripe.Current.TopupQuota, "the period follows the channel")
	assert.Equal(t, int64(1), stripe.Current.Payers)
	assert.Equal(t, int64(1), stripe.Current.NewPayers)
	assert.Equal(t, 7*opsTestUnit, stripe.Previous.TopupQuota, "a legacy row counts for its payment method")
	assert.Equal(t, 17*opsTestUnit, stripe.Wallet.TopupQuota)
	assert.Equal(t, int64(240), stripe.Current.TestCreditQuota, "test credit has no order channel")
	assert.Equal(t, 25*opsTestUnit, stripe.Wallet.AllChannelsQuota, "reconciliation always spans every channel")
	assert.Equal(t, OpsPending{Pending: 1}, stripe.Pending)
	assert.Equal(t, int64(80), stripe.Current.UsedQuota, "usage has no order channel")
	assert.Len(t, stripe.Channels, 4, "the channel table is not filtered")
	assert.Zero(t, stripe.Current.RedemptionQuota, "redemption codes are not a Stripe top-up")
	assert.Equal(t, map[string]int64{PaymentProviderStripe: 10 * opsTestUnit}, stripe.Trend[0].Topups, "redemption codes have no payment channel")
	assert.Empty(t, stripe.Trend[1].Topups)

	withInternal := opsTestQuery(OpsChannelAll)
	withInternal.ExcludeInternal = false
	everyone, err := GetOpsDashboard(withInternal)
	require.NoError(t, err)
	assert.Equal(t, 27*opsTestUnit, everyone.Current.TopupQuota)
	assert.Equal(t, int64(579), everyone.Current.UsedQuota)
	assert.Equal(t, int64(6), everyone.Users.Registered)
	assert.Equal(t, int64(930), everyone.Wallet.UsedQuota)
	assert.Equal(t, OpsTestCredit{GrantedQuota: 1280, UsedQuota: 610, Users: 5, UsedUpUsers: 1, PaidAfterUsers: 2}, everyone.Wallet.TestCredit)
	assert.Equal(t, 27*opsTestUnit, everyone.Current.TopupQuota, "test credit never counts as a top-up")
}

func TestGetOpsDashboardFiguresFollowChannelAndInternalScope(t *testing.T) {
	assertOpsDashboardFigures(t)
}

func TestGetOpsDashboardBreaksDownUsersOrdersAndTasks(t *testing.T) {
	seedOpsDashboard(t)

	got, err := GetOpsDashboard(opsTestQuery(OpsChannelAll))
	require.NoError(t, err)

	// Only ops_new registered in the period: Google, invited by ops_paid, two
	// paid orders and two redeemed codes.
	assert.Equal(t, OpsFunnel{Registered: 1, Active: 1, Paid: 1, Repeat: 1}, got.Funnel)
	assert.Equal(t, []OpsSource{
		{Method: OpsSourceGoogle, Invited: true, Users: 1, Payers: 1, Quota: 15*opsTestUnit + 1500},
		{Method: OpsSourceGoogle},
		{Method: OpsSourceDirect, Invited: true},
		{Method: OpsSourceDirect},
	}, got.Sources)
	assert.Equal(t, []OpsInviter{{UserId: 3, Username: "ops_paid", Invited: 1, Payers: 1, Quota: 15*opsTestUnit + 1500}}, got.Inviters)

	// ops_new first paid with a code before the period, so the code, the $10
	// Stripe and the $5 USDT payments in it are repeats; the $3 epay order is
	// the first paid order of ops_paid, whose earlier order was refunded.
	assert.Equal(t, []OpsTopupTier{
		{MaxUSD: 5, FirstOrders: 1, FirstQuota: 3 * opsTestUnit, RepeatOrders: 2, RepeatQuota: 5*opsTestUnit + 1000},
		{MaxUSD: 10, RepeatOrders: 1, RepeatQuota: 10 * opsTestUnit},
		{MaxUSD: 20}, {MaxUSD: 50}, {MaxUSD: 100}, {},
	}, got.TopupTiers)
	assert.Equal(t, []OpsModelDuration{{ModelName: "video-a", Tasks: 1, P50Seconds: 300, P90Seconds: 300}}, got.ModelDurations)

	codes, err := GetOpsDashboard(opsTestQuery(OpsChannelRedemption))
	require.NoError(t, err)
	assert.Equal(t, int64(1000), codes.Current.RedemptionQuota)
	assert.Zero(t, codes.Current.TopupQuota, "redemption codes have no orders")
	assert.Equal(t, map[string]int64{OpsChannelRedemption: 1000}, codes.Trend[0].Topups)
}

func TestGetOpsDashboardReadsSupplierChargesFromTaskSnapshots(t *testing.T) {
	seedOpsDashboard(t)
	rate := operation_setting.USDExchangeRate
	operation_setting.USDExchangeRate = 7
	t.Cleanup(func() { operation_setting.USDExchangeRate = rate })

	task := func(platform string, status TaskStatus, quota int, data string) Task {
		return Task{UserId: 3, ChannelId: 2, Platform: constant.TaskPlatform(platform), Status: status, Quota: quota, CreatedAt: opsTestStart + 100, Data: json.RawMessage(data)}
	}
	tasks := []Task{
		task("fenglang", TaskStatusSuccess, 1000, `{"success":true,"task":{"charge":{"amount":70,"at":1}}}`),
		task("fenglang", TaskStatusSuccess, 1000, `{"success":true,"task":{"charge":35}}`),
		// No charge in the snapshot: priced at the channel's own ratio.
		task("fenglang", TaskStatusSuccess, 2000, `{"success":true,"task":{"status":"completed"}}`),
		// The supplier refunds failed tasks, and other platforms have logs of their own.
		task("fenglang", TaskStatusFailure, 1000, `{"success":true,"task":{"charge":{"amount":99}}}`),
		task("suno", TaskStatusSuccess, 1000, `{"success":true,"task":{"charge":{"amount":99}}}`),
	}
	require.NoError(t, DB.Create(&tasks).Error)

	got, err := GetOpsDashboard(opsTestQuery(OpsChannelAll))
	require.NoError(t, err)

	var healthy OpsUpstream
	for _, row := range got.Upstream {
		if row.ChannelId == 2 {
			healthy = row
		}
	}
	// 10.5 yuan at 7 yuan to the dollar is 750,000 quota for 2,000 charged,
	// so the 2,000 without a charge add the same again.
	assert.Equal(t, int64(1500000), healthy.TaskCostQuota)
	assert.Equal(t, int64(2), healthy.TaskCostCharged)
	assert.Equal(t, int64(1), healthy.TaskCostEstimated)
	for _, row := range got.Upstream {
		if row.ChannelId != 2 {
			assert.Zero(t, row.TaskCostCharged, "channel %d has no snapshot charges", row.ChannelId)
		}
	}
}

func TestGetOpsDashboardAddsUpSupplyPricesFromBillingLogs(t *testing.T) {
	seedOpsDashboard(t)
	margin := func(taskId string, revenue, supply int) string {
		other := `{"admin_info":{"gross_margin":{"revenue_quota":` + strconv.Itoa(revenue) + `,"supply_quota":` + strconv.Itoa(supply) + `}}`
		if taskId != "" {
			other += `,"task_id":"` + taskId + `"`
		}
		return other + `}`
	}
	paidWithCards := func(other string) string {
		return `{"billing_source":"card",` + other[1:]
	}
	at := opsTestStart + 500
	logs := []Log{
		// A relay call on channel 1.
		{UserId: 2, Type: LogTypeConsume, ChannelId: 1, Quota: 100, CreatedAt: at, Other: margin("", 100, 40)},
		// A task logs at submission and again for its whole settled charge.
		{UserId: 2, Type: LogTypeConsume, ChannelId: 1, Quota: 50, CreatedAt: at + 1, Other: margin("task-ok", 50, 20)},
		{UserId: 2, Type: LogTypeConsume, ChannelId: 1, Quota: 30, CreatedAt: at + 2, Other: margin("task-ok", 80, 32)},
		// A failed task is refunded by the supplier.
		{UserId: 2, Type: LogTypeConsume, ChannelId: 1, Quota: 50, CreatedAt: at + 3, Other: margin("task-failed", 50, 20)},
		{UserId: 2, Type: LogTypeRefund, ChannelId: 1, Quota: 50, CreatedAt: at + 6, Other: `{"task_id":"task-failed"}`},
		// An administrator's call is left out with the administrator.
		{UserId: 1, Type: LogTypeConsume, ChannelId: 1, Quota: 999, CreatedAt: at + 4, Other: margin("", 999, 999)},
		// Channel 2 has 30 of revenue, of which a log covers 10.
		{UserId: 3, Type: LogTypeConsume, ChannelId: 2, Quota: 10, CreatedAt: at + 5, Other: margin("", 10, 6)},
		// Videos paid with cards charge no quota: one bought card, one gifted.
		{UserId: 3, Type: LogTypeConsume, ChannelId: 2, CreatedAt: at + 7, Other: paidWithCards(margin("task-card", 9, 5))},
		{UserId: 3, Type: LogTypeConsume, ChannelId: 2, CreatedAt: at + 8, Other: paidWithCards(margin("task-gift", 0, 4))},
		{UserId: 3, Type: LogTypeConsume, ChannelId: 2, CreatedAt: at + 9, Other: paidWithCards(margin("task-card-failed", 9, 5))},
		{UserId: 3, Type: LogTypeConsume, ChannelId: 4, CreatedAt: at + 10, Other: paidWithCards(margin("task-gift-only", 0, 7))},
	}
	require.NoError(t, DB.Create(&logs).Error)
	tasks := []Task{
		// The supplier reported its own charge for these two, which replaces
		// the supply price their logs estimated.
		{TaskID: "task-ok", UserId: 2, ChannelId: 1, Status: TaskStatusSuccess, CreatedAt: at, Quota: 80,
			PrivateData: TaskPrivateData{UpstreamChargeQuota: common.GetPointer(30)}},
		{TaskID: "task-gift-only", UserId: 3, ChannelId: 4, Status: TaskStatusSuccess, CreatedAt: at,
			PrivateData: TaskPrivateData{UpstreamChargeQuota: common.GetPointer(6)}},
		{TaskID: "task-failed", UserId: 2, ChannelId: 1, Status: TaskStatusFailure, CreatedAt: at},
		{TaskID: "task-card-failed", UserId: 3, ChannelId: 2, Status: TaskStatusFailure, CreatedAt: at},
	}
	require.NoError(t, DB.Create(&tasks).Error)

	got, err := GetOpsDashboard(opsTestQuery(OpsChannelAll))
	require.NoError(t, err)

	byId := make(map[int]OpsUpstream)
	for _, row := range got.Upstream {
		byId[row.ChannelId] = row
	}
	assert.Equal(t, int64(40+30), byId[1].SupplyCostQuota)
	assert.Equal(t, int64(100+80), byId[1].SupplyCoveredQuota)
	assert.Zero(t, byId[1].SupplyEstimatedQuota, "the logs cover all of the channel's revenue")
	assert.Equal(t, int64(10+9), byId[2].SupplyCoveredQuota)
	assert.Equal(t, int64(12), byId[2].SupplyEstimatedQuota, "20 uncovered at the channel's 60%, which cards do not move")
	assert.Equal(t, int64(18+5+4), byId[2].SupplyCostQuota)
	assert.Equal(t, int64(30+9), byId[2].Quota, "what the spent cards were bought for is revenue")
	assert.Zero(t, byId[4].SupplyCoveredQuota)
	assert.Equal(t, int64(6), byId[4].SupplyCostQuota, "gifted cards cost the site without any revenue")

	cost, known, err := GetSupplyCost([]int{2, 4}, opsTestStart, opsTestStart+opsTestDay-1)
	require.NoError(t, err)
	assert.True(t, known)
	assert.Equal(t, int64(6+5+4+6), cost, "card videos draw on the supplier balance too")
}

func TestFenglangTaskChargeReadsCreditsAsYuan(t *testing.T) {
	cases := []struct {
		data  string
		yuan  string
		found bool
	}{
		{`{"task":{"charge":{"amount":155.7,"at":1}}}`, "15.57", true},
		{`{"task":{"charge":20}}`, "2", true},
		{`{"task":{"charge":null}}`, "0", false},
		{`{"task":{"charge":{"at":1}}}`, "0", false},
		{`{"task":{"charge":-5}}`, "0", false},
		{`{"task":{}}`, "0", false},
		{`not json`, "0", false},
		{``, "0", false},
	}
	for _, c := range cases {
		yuan, found := fenglangTaskCharge([]byte(c.data))
		assert.Equal(t, c.found, found, c.data)
		assert.Equal(t, c.yuan, yuan.String(), c.data)
	}
}

func TestOpsPercentileUsesNearestRank(t *testing.T) {
	values := []int64{10, 20, 30, 40, 50, 60, 70, 80, 90, 100}
	assert.Equal(t, int64(50), opsPercentile(values, 50))
	assert.Equal(t, int64(90), opsPercentile(values, 90))
	assert.Equal(t, int64(7), opsPercentile([]int64{7}, 90))
}

func TestGetOpsDashboardTrendUsesAdministratorTimeZone(t *testing.T) {
	seedOpsDashboard(t)

	query := opsTestQuery(OpsChannelAll)
	// In UTC+8 the reported instants start 8 hours into 1970-01-21.
	query.TZOffsetMinutes = 8 * 60
	query.Start = opsTestStart - 8*3600
	query.End = opsTestStart + opsTestDay - 8*3600 - 1

	got, err := GetOpsDashboard(query)
	require.NoError(t, err)
	require.Len(t, got.Trend, 1)
	assert.Equal(t, "1970-01-21", got.Trend[0].Date)
	assert.Equal(t, int64(75), got.Trend[0].UsedQuota, "the hour before UTC midnight belongs to the same local day")
}

func TestGetOpsDashboardRefundsOfEarlierUsageStayAtZero(t *testing.T) {
	seedOpsDashboard(t)
	require.NoError(t, DB.Create(&Log{UserId: 3, Type: LogTypeRefund, ModelName: "model-b", ChannelId: 2, Quota: 1000, CreatedAt: opsTestStart + opsTestDay + 3800}).Error)

	got, err := GetOpsDashboard(opsTestQuery(OpsChannelAll))
	require.NoError(t, err)

	assert.Equal(t, int64(0), got.Current.UsedQuota)
	assert.Equal(t, int64(0), got.Trend[1].UsedQuota)
	assert.Equal(t, OpsModelUsage{ModelName: "model-b", Count: 1, Quota: 0}, got.Models[1])
	assert.Equal(t, int64(0), got.Upstream[1].Quota)
	require.Len(t, got.TopUsers, 1, "a user whose usage was fully refunded is not a top user")
	assert.Equal(t, 2, got.TopUsers[0].UserId)
}

func TestGetOpsDashboardAllTimeCoversEverythingWithoutComparison(t *testing.T) {
	seedOpsDashboard(t)

	query := opsTestQuery(OpsChannelAll)
	query.AllTime = true
	got, err := GetOpsDashboard(query)
	require.NoError(t, err)

	assert.Equal(t, 25*opsTestUnit, got.Current.TopupQuota, "every paid order up to the end")
	assert.Equal(t, int64(4), got.Current.TopupOrders)
	assert.Equal(t, got.Users.Registered, got.Current.NewUsers)
	assert.Equal(t, got.Users.TotalPayers, got.Current.RegisteredPayers)
	assert.Equal(t, int64(85), got.Current.UsedQuota, "a running task holds its charge")
	assert.Equal(t, OpsPeriodStats{}, got.Previous, "an all-time period has nothing to compare with")
	require.Len(t, got.Trend, 4, "the trend starts on the day of the first usage, not at the epoch")
	assert.Equal(t, "1970-01-20", got.Trend[0].Date)
	assert.Equal(t, int64(5), got.Trend[0].UsedQuota, "net of the refund that day")
}

func TestGetOpsDashboardChannelRevenueKeepsUpWithLogs(t *testing.T) {
	seedOpsDashboard(t)
	logs := []Log{
		{UserId: 2, Type: LogTypeConsume, ChannelId: 2, Quota: 1000, CreatedAt: opsTestStart + 10},
		{UserId: 3, Type: LogTypeConsume, ChannelId: 2, Quota: 400, CreatedAt: opsTestStart + 20},
		{UserId: 3, Type: LogTypeRefund, ChannelId: 2, Quota: 100, CreatedAt: opsTestStart + 30},
		{UserId: 2, Type: LogTypeConsume, ChannelId: 4, Quota: 60, CreatedAt: opsTestStart + 40},
		// The last hour of the period, partly refunded.
		{UserId: 2, Type: LogTypeConsume, ChannelId: 4, Quota: 9, CreatedAt: opsTestEnd - 200},
		{UserId: 2, Type: LogTypeRefund, ChannelId: 4, Quota: 2, CreatedAt: opsTestEnd - 100},
		// Administrators are left out, and so is usage outside the period.
		{UserId: 1, Type: LogTypeConsume, ChannelId: 2, Quota: 5000, CreatedAt: opsTestStart + 50},
		{UserId: 2, Type: LogTypeConsume, ChannelId: 2, Quota: 5000, CreatedAt: opsTestStart - 50},
	}
	require.NoError(t, DB.Create(&logs).Error)

	got, err := GetOpsDashboard(opsTestQuery(OpsChannelAll))
	require.NoError(t, err)

	revenue := make(map[int]int64)
	lastHour := make(map[int]int64)
	for _, row := range got.Upstream {
		revenue[row.ChannelId] = row.Quota
		lastHour[row.ChannelId] = row.RecentHourQuota
	}
	// Logs run ahead of the batched quota_data on channels 2 and 4
	// (1000 + 400 - 100 - the seeded refund of 10); channel 1 keeps its
	// quota_data figure, which its logs do not fully cover.
	assert.Equal(t, map[int]int64{1: 70, 2: 1290, 4: 67}, revenue)
	assert.Equal(t, map[int]int64{1: 0, 2: 0, 4: 7}, lastHour, "the last hour is read from the logs, net of refunds")
}

func TestOpsCreditedQuotaMirrorsProviderSettlement(t *testing.T) {
	cases := []struct {
		channel string
		amount  int64
		money   float64
		want    int64
	}{
		{PaymentProviderStripe, 68, 10, 10 * opsTestUnit},
		{PaymentProviderUSDT, 68, 5, 5 * opsTestUnit},
		{PaymentProviderCreem, 1234, 9.99, 1234},
		{PaymentProviderEpay, 3, 20.4, 3 * opsTestUnit},
		{PaymentProviderWaffo, 2, 2.5, 2 * opsTestUnit},
	}
	for _, tc := range cases {
		t.Run(tc.channel, func(t *testing.T) {
			assert.Equal(t, tc.want, opsCreditedQuota(tc.channel, tc.amount, tc.money))
		})
	}
}

func TestGetOpsDashboardExcludesEveryPartnerGroup(t *testing.T) {
	seedOpsDashboard(t)
	membership := operation_setting.GetMembershipSetting()
	pricing := operation_setting.GetPartnerPricingSetting()
	previousListed, previousPriced := membership.PartnerGroups, pricing.Groups
	t.Cleanup(func() {
		membership.PartnerGroups, pricing.Groups = previousListed, previousPriced
	})
	require.NoError(t, DB.Model(&User{}).Where("id = ?", 3).Update("group", "bigco").Error)

	everyone, err := GetOpsDashboard(opsTestQuery(OpsChannelAll))
	require.NoError(t, err)

	priced := map[string]operation_setting.PartnerPricing{"bigco": {Margin: 0.2, ChannelGroup: "default"}}
	for _, tc := range []struct {
		name   string
		listed string
		priced map[string]operation_setting.PartnerPricing
	}{
		{name: "listed in the VIP settings", listed: "bigco"},
		{name: "priced under partner prices only", priced: priced},
	} {
		t.Run(tc.name, func(t *testing.T) {
			membership.PartnerGroups, pricing.Groups = tc.listed, tc.priced
			query := opsTestQuery(OpsChannelAll)
			query.ExcludePartners = true
			got, err := GetOpsDashboard(query)
			require.NoError(t, err)
			assert.Equal(t, everyone.Users.Registered-1, got.Users.Registered)
			assert.Equal(t, everyone.Current.TopupQuota-3*opsTestUnit, got.Current.TopupQuota)
			for _, user := range got.TopUsers {
				assert.NotEqual(t, 3, user.UserId)
			}
		})
	}
}
