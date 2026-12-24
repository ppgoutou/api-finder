package model

import (
	"fmt"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func setupVideoCardTest(t *testing.T, setting operation_setting.VideoCardSetting) {
	t.Helper()
	require.NoError(t, DB.AutoMigrate(&VideoCardBatch{}, &VideoCardLog{}, &VideoCardOrder{}))
	original := *operation_setting.GetVideoCardSetting()
	originalRate := operation_setting.USDExchangeRate
	operation_setting.USDExchangeRate = 5
	*operation_setting.GetVideoCardSetting() = setting
	t.Cleanup(func() {
		*operation_setting.GetVideoCardSetting() = original
		operation_setting.USDExchangeRate = originalRate
		DB.Exec("DELETE FROM video_card_batches")
		DB.Exec("DELETE FROM video_card_logs")
		DB.Exec("DELETE FROM users")
		DB.Exec("DELETE FROM logs")
	})
}

func insertVideoCardUser(t *testing.T, id int, quota int) {
	t.Helper()
	require.NoError(t, DB.Create(&User{Id: id, Username: fmt.Sprintf("card_%d", id), AffCode: fmt.Sprintf("card%d", id),
		Status: common.UserStatusEnabled, Group: "default", Quota: quota}).Error)
}

// insertVideoCardBatch adds a batch that expires the given seconds from now.
func insertVideoCardBatch(t *testing.T, userId int, cards int, webOnly bool, expiresIn int64) *VideoCardBatch {
	t.Helper()
	now := common.GetTimestamp()
	batch := &VideoCardBatch{UserId: userId, Source: VideoCardSourceGift, WebOnly: webOnly, Total: cards, Remaining: cards,
		ExpiresAt: now + expiresIn, CreatedAt: now - 10}
	require.NoError(t, DB.Create(batch).Error)
	return batch
}

func videoCardRemaining(t *testing.T, batchId int) int {
	t.Helper()
	var batch VideoCardBatch
	require.NoError(t, DB.First(&batch, batchId).Error)
	return batch.Remaining
}

func TestVideoCardSettingOpenAndCost(t *testing.T) {
	setting := operation_setting.VideoCardSetting{
		Enabled:       true,
		TesterUserIds: []int{7},
		Pool: map[string]operation_setting.VideoCardPoolModel{
			"flat":   {Cards: 2, ResolutionCards: map[string]int{"1080p": 3, "4k": 0}},
			"closed": {Cards: 0, ResolutionCards: map[string]int{"720p": 1}},
		},
	}
	assert.True(t, setting.IsTester(7))
	assert.False(t, setting.IsTester(8), "a user off the tester list stays outside the pool")
	setting.Enabled = false
	assert.False(t, setting.IsTester(7), "the switch closes the pool to testers too")

	cases := []struct {
		model, resolution string
		cards             int
		offered           bool
	}{
		{"flat", "720p", 2, true},
		{"flat", "", 2, true},
		{"flat", "1080p", 3, true},
		{"flat", "4k", 0, false},
		{"closed", "720p", 1, true},
		{"closed", "1080p", 0, false},
		{"unknown", "720p", 0, false},
	}
	for _, tc := range cases {
		cards, offered := setting.CardsFor(tc.model, tc.resolution)
		assert.Equal(t, tc.offered, offered, "%s %s", tc.model, tc.resolution)
		assert.Equal(t, tc.cards, cards, "%s %s", tc.model, tc.resolution)
	}
}

func TestExpressionPerVideo(t *testing.T) {
	for expression, want := range map[string]bool{
		`tier("base", u("videos") * 0.5)`: true,
		`u("resolution") == "720p" ? tier("720p", u("videos") * 0.5) : tier("1080p", u("videos") * 0.9)`: true,
		`tier("base", u("seconds") * 0.05)`:                     false,
		`tier("base", u("videos") * 0.5 + u("seconds") * 0.05)`: false,
		``: false,
	} {
		assert.Equal(t, want, ExpressionPerVideo(expression), expression)
	}
}

func TestVideoCardConsumeOrderAndScope(t *testing.T) {
	setupVideoCardTest(t, operation_setting.VideoCardSetting{})
	insertVideoCardUser(t, 900, 0)
	late := insertVideoCardBatch(t, 900, 5, false, 9000)
	soon := insertVideoCardBatch(t, 900, 2, false, 600)
	webOnly := insertVideoCardBatch(t, 900, 3, true, 300)
	expired := insertVideoCardBatch(t, 900, 4, false, -5)

	webCards, err := CountVideoCards(900, true)
	require.NoError(t, err)
	assert.Equal(t, 10, webCards)
	apiCards, err := CountVideoCards(900, false)
	require.NoError(t, err)
	assert.Equal(t, 7, apiCards, "web-only cards do not pay for API requests")

	// An API request skips the web-only batch and starts with the batch that
	// expires first.
	require.NoError(t, ConsumeVideoCards(VideoCardUse{UserId: 900, Cards: 3, Ref: "task_api", ModelName: "m", Resolution: "720p"}))
	assert.Equal(t, 0, videoCardRemaining(t, soon.Id))
	assert.Equal(t, 4, videoCardRemaining(t, late.Id))
	assert.Equal(t, 3, videoCardRemaining(t, webOnly.Id))

	// A site request spends the web-only cards first when they expire first.
	require.NoError(t, ConsumeVideoCards(VideoCardUse{UserId: 900, Cards: 4, WebRequest: true, Ref: "task_web"}))
	assert.Equal(t, 0, videoCardRemaining(t, webOnly.Id))
	assert.Equal(t, 3, videoCardRemaining(t, late.Id))

	// Too few cards take nothing at all.
	err = ConsumeVideoCards(VideoCardUse{UserId: 900, Cards: 4, WebRequest: true, Ref: "task_short"})
	require.ErrorIs(t, err, ErrVideoCardsInsufficient)
	assert.Equal(t, 3, videoCardRemaining(t, late.Id))
	assert.Equal(t, 4, videoCardRemaining(t, expired.Id), "expired cards are never spent")

	for _, bad := range []VideoCardUse{{UserId: 900, Cards: 0, Ref: "x"}, {UserId: 900, Cards: 1}, {Cards: 1, Ref: "x"}} {
		require.ErrorIs(t, ConsumeVideoCards(bad), ErrVideoCardInvalid)
	}
}

func TestVideoCardRefundReturnsOnce(t *testing.T) {
	setupVideoCardTest(t, operation_setting.VideoCardSetting{})
	insertVideoCardUser(t, 901, 0)
	first := insertVideoCardBatch(t, 901, 1, false, 600)
	second := insertVideoCardBatch(t, 901, 5, false, 9000)
	require.NoError(t, ConsumeVideoCards(VideoCardUse{UserId: 901, Cards: 3, Ref: "task_refund"}))

	refunded, err := RefundVideoCards("task_refund")
	require.NoError(t, err)
	assert.Equal(t, 3, refunded)
	assert.Equal(t, 1, videoCardRemaining(t, first.Id))
	assert.Equal(t, 5, videoCardRemaining(t, second.Id))

	again, err := RefundVideoCards("task_refund")
	require.NoError(t, err)
	assert.Equal(t, 0, again, "a task's cards go back once")
	assert.Equal(t, 5, videoCardRemaining(t, second.Id))

	unknown, err := RefundVideoCards("task_never_paid")
	require.NoError(t, err)
	assert.Equal(t, 0, unknown)
}

func TestVideoCardRefundAfterExpiryKeepsScopeForOneDay(t *testing.T) {
	setupVideoCardTest(t, operation_setting.VideoCardSetting{})
	insertVideoCardUser(t, 902, 0)
	batch := insertVideoCardBatch(t, 902, 2, true, 600)
	require.NoError(t, ConsumeVideoCards(VideoCardUse{UserId: 902, Cards: 2, WebRequest: true, Ref: "task_late"}))
	require.NoError(t, DB.Model(&VideoCardBatch{}).Where("id = ?", batch.Id).Update("expires_at", common.GetTimestamp()-1).Error)

	refunded, err := RefundVideoCards("task_late")
	require.NoError(t, err)
	assert.Equal(t, 2, refunded)
	assert.Equal(t, 0, videoCardRemaining(t, batch.Id), "an expired batch is not refilled")

	batches, err := GetVideoCardBatches(902)
	require.NoError(t, err)
	require.Len(t, batches, 1)
	assert.Equal(t, 2, batches[0].Remaining)
	assert.True(t, batches[0].WebOnly)
	assert.InDelta(t, common.GetTimestamp()+videoCardRefundGraceSeconds, batches[0].ExpiresAt, 5)
}

func TestVideoCardGrantAndDeduct(t *testing.T) {
	setupVideoCardTest(t, operation_setting.VideoCardSetting{PurchaseValidDays: 90, GiftValidDays: 30})
	insertVideoCardUser(t, 903, 0)

	gift, err := GrantVideoCards(903, 5, true, 1, "campaign")
	require.NoError(t, err)
	assert.Equal(t, VideoCardSourceAdmin, gift.Source)
	assert.InDelta(t, common.GetTimestamp()+30*24*3600, gift.ExpiresAt, 5)
	full, err := GrantVideoCards(903, 2, false, 0, "")
	require.NoError(t, err)
	assert.Equal(t, VideoCardSourceGift, full.Source)
	assert.InDelta(t, common.GetTimestamp()+90*24*3600, full.ExpiresAt, 5)

	_, err = GrantVideoCards(903, 0, true, 1, "")
	require.ErrorIs(t, err, ErrVideoCardInvalid)
	_, err = GrantVideoCards(99999, 1, true, 1, "")
	require.Error(t, err, "cards never go to a user that does not exist")

	require.ErrorIs(t, DeductVideoCards(903, nil), ErrVideoCardInvalid)
	require.ErrorIs(t, DeductVideoCards(903, []VideoCardTake{{BatchId: gift.Id, Cards: 0}}), ErrVideoCardInvalid)
	require.ErrorIs(t, DeductVideoCards(903, []VideoCardTake{{BatchId: gift.Id, Cards: 4}, {BatchId: full.Id, Cards: 3}}), ErrVideoCardsInsufficient)
	require.ErrorIs(t, DeductVideoCards(902, []VideoCardTake{{BatchId: gift.Id, Cards: 1}}), ErrVideoCardsInsufficient, "a batch of someone else is not touched")
	assert.Equal(t, 5, videoCardRemaining(t, gift.Id), "a refused request takes nothing")
	require.NoError(t, DeductVideoCards(903, []VideoCardTake{{BatchId: gift.Id, Cards: 4}, {BatchId: full.Id, Cards: 2}}))
	assert.Equal(t, 1, videoCardRemaining(t, gift.Id))
	assert.Equal(t, 0, videoCardRemaining(t, full.Id))

	logs, total, err := GetVideoCardLogs(903, 0, 10)
	require.NoError(t, err)
	assert.EqualValues(t, 4, total)
	assert.Equal(t, VideoCardLogDeduct, logs[0].Kind)
}

// openVideoCardOrder makes the order of a 30-card pack at $20, with 3 extra cards for a first payment and 2 for USDT.
func openVideoCardOrder(t *testing.T, userId int, method string, tradeNo string) {
	t.Helper()
	pack := operation_setting.VideoCardPack{Cards: 30, PriceUSD: 20, NewUserBonus: 3, USDTBonus: 2}
	topUp, order, err := NewVideoCardOrder(userId, pack, method, tradeNo)
	require.NoError(t, err)
	assert.InDelta(t, 20, topUp.Money, 1e-9)
	if method != PaymentMethodUSDT {
		require.NoError(t, CreateVideoCardOrder(topUp, order))
		return
	}
	require.NoError(t, CreateUSDTOrder(topUp, &USDTOrder{TradeNo: tradeNo, UserId: userId, ExpectedAmount: "20.000000",
		ReceivedTotal: "0", DiscountRate: "1", ExpiresAt: common.GetTimestamp() + 1800, SyncStatus: USDTOrderSyncOpen}, order))
}

func setupVideoCardOrderTest(t *testing.T) {
	t.Helper()
	setupVideoCardTest(t, operation_setting.VideoCardSetting{PurchaseValidDays: 90})
	require.NoError(t, DB.AutoMigrate(&USDTOrder{}, &USDTReceipt{}, &Redemption{}))
	bonus := operation_setting.GetNewUserTopupBonusSetting()
	original := *bonus
	*bonus = operation_setting.NewUserTopupBonusSetting{Enabled: true, WindowHours: 24, Percent: 10}
	t.Cleanup(func() {
		*bonus = original
		for _, table := range []string{"video_card_orders", "top_ups", "usdt_orders", "usdt_receipts", "new_user_topup_bonuses"} {
			DB.Exec("DELETE FROM " + table)
		}
	})
}

func videoCardUserQuota(t *testing.T, userId int) int {
	t.Helper()
	var user User
	require.NoError(t, DB.First(&user, userId).Error)
	return user.Quota
}

func TestVideoCardPurchaseWithStripe(t *testing.T) {
	setupVideoCardOrderTest(t)
	insertVideoCardUser(t, 910, 50)

	// Two orders opened before either is paid: only the first payment is a
	// first payment.
	openVideoCardOrder(t, 910, PaymentMethodStripe, "card-first")
	openVideoCardOrder(t, 910, PaymentMethodStripe, "card-second")
	require.NoError(t, Recharge("card-first", "cus_1", "127.0.0.1"))
	require.Error(t, Recharge("card-first", "cus_1", "127.0.0.1"), "a repeated callback hands nothing over")
	require.NoError(t, Recharge("card-second", "cus_1", "127.0.0.1"))

	batches, err := GetVideoCardBatches(910)
	require.NoError(t, err)
	require.Len(t, batches, 2)
	assert.Equal(t, 33, batches[0].Remaining)
	assert.Equal(t, 3, batches[0].Bonus)
	assert.Equal(t, 30, batches[1].Remaining)
	assert.Equal(t, usdQuota(20), batches[0].PaidQuota)
	assert.Equal(t, VideoCardSourcePurchase, batches[0].Source)
	assert.False(t, batches[0].WebOnly, "bought cards pay for API requests too")
	assert.InDelta(t, common.GetTimestamp()+90*24*3600, batches[0].ExpiresAt, 5)

	assert.Equal(t, 50, videoCardUserQuota(t, 910), "a pack neither takes nor adds balance")
	total, _, err := PaidTopUpQuota(910)
	require.NoError(t, err)
	assert.Zero(t, total, "a pack is no VIP progress")
	BackfillTopUpMembership()
	total, _, err = PaidTopUpQuota(910)
	require.NoError(t, err)
	assert.Zero(t, total, "nor does a restart turn it into some")
	offer, err := NewUserTopupBonusOfferFor(910)
	require.NoError(t, err)
	assert.Nil(t, offer, "the new-user offer is used up")
	packs, paid, err := PaidVideoCardHistory(910)
	require.NoError(t, err)
	assert.EqualValues(t, 2, packs)
	assert.EqualValues(t, usdQuota(40), paid)
}

func TestVideoCardNewUserCardsNeedAFirstPaymentInTime(t *testing.T) {
	setupVideoCardOrderTest(t)
	now := common.GetTimestamp()
	insertVideoCardUser(t, 911, 0)
	insertVideoCardUser(t, 912, 0)
	require.NoError(t, DB.Model(&User{}).Where("id = ?", 911).Update("created_at", now-25*3600).Error)
	require.NoError(t, DB.Create(&TopUp{UserId: 912, Amount: 10, Money: 10, TradeNo: "earlier-topup", PaymentProvider: PaymentProviderStripe, Status: common.TopUpStatusSuccess}).Error)
	for _, userId := range []int{911, 912} {
		tradeNo := fmt.Sprintf("card-late-%d", userId)
		openVideoCardOrder(t, userId, PaymentMethodStripe, tradeNo)
		require.NoError(t, Recharge(tradeNo, "", "127.0.0.1"))
		cards, err := CountVideoCards(userId, true)
		require.NoError(t, err)
		assert.Equal(t, 30, cards, "user %d", userId)
	}
}

func TestVideoCardPurchaseReversal(t *testing.T) {
	setupVideoCardOrderTest(t)
	insertVideoCardUser(t, 913, 0)
	openVideoCardOrder(t, 913, PaymentMethodStripe, "card-disputed")
	require.NoError(t, Recharge("card-disputed", "", "127.0.0.1"))
	require.NoError(t, ConsumeVideoCards(VideoCardUse{UserId: 913, Cards: 11, Ref: "task_kept"}))
	require.NoError(t, ConsumeVideoCards(VideoCardUse{UserId: 913, Cards: 2, Ref: "task_failed"}))
	_, err := RefundVideoCards("task_failed")
	require.NoError(t, err)
	// Cards an administrator already took back are not charged for again.
	batches, err := GetVideoCardBatches(913)
	require.NoError(t, err)
	require.Len(t, batches, 1)
	require.NoError(t, DeductVideoCards(913, []VideoCardTake{{BatchId: batches[0].Id, Cards: 5}}))

	_, err = ReverseStripeTopUp("card-disputed", common.TopUpStatusDisputed, "127.0.0.1")
	require.NoError(t, err)
	cards, err := CountVideoCards(913, true)
	require.NoError(t, err)
	assert.Zero(t, cards)
	// 11 of the 33 cards were used: a third of the price.
	third := int(VideoCardBatch{PaidQuota: usdQuota(20), Total: 33}.paidFor(11))
	assert.Equal(t, -third, videoCardUserQuota(t, 913))
	done, err := ReverseStripeTopUp("card-disputed", common.TopUpStatusRefunded, "127.0.0.1")
	require.NoError(t, err)
	assert.True(t, done, "a refund after the dispute takes nothing more")

	_, err = RestoreDisputedStripeTopUp("card-disputed", "127.0.0.1")
	require.NoError(t, err)
	assert.Zero(t, videoCardUserQuota(t, 913))
	cards, err = CountVideoCards(913, true)
	require.NoError(t, err)
	assert.Equal(t, 17, cards)
}

func TestVideoCardPurchaseWithUSDT(t *testing.T) {
	cases := []struct {
		name string
		// steps are the transfers the gateway reports, one settlement each.
		steps     [][]string
		ended     bool
		wantCards int
		wantQuota int
		order     string
	}{
		{name: "the exact price brings the pack and both extras", steps: [][]string{{"20"}, {"20"}}, wantCards: 35, order: VideoCardOrderGranted},
		{name: "a short payment waits", steps: [][]string{{"19"}}, order: VideoCardOrderPending},
		{name: "a second transfer completes it", steps: [][]string{{"19"}, {"19", "1"}}, wantCards: 35, order: VideoCardOrderGranted},
		{name: "what is paid above the price is balance", steps: [][]string{{"25"}}, wantCards: 35, wantQuota: usdQuota(5), order: VideoCardOrderGranted},
		{name: "a later transfer is balance", steps: [][]string{{"20"}, {"20", "3"}}, wantCards: 35, wantQuota: usdQuota(3), order: VideoCardOrderGranted},
		// It became a top-up, so it earns the 10% of a first top-up.
		{name: "an order that ends short is a top-up", steps: [][]string{{"19"}, {"19"}}, ended: true, wantQuota: usdQuota(20.9), order: VideoCardOrderWallet},
		{name: "an unpaid order just expires", steps: [][]string{{}}, ended: true, order: VideoCardOrderPending},
	}
	for i, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			setupVideoCardOrderTest(t)
			userId, tradeNo := 920+i, fmt.Sprintf("card-usdt-%d", i)
			insertVideoCardUser(t, userId, 0)
			openVideoCardOrder(t, userId, PaymentMethodUSDT, tradeNo)
			for step, amounts := range tc.steps {
				snapshot := usdtSnapshot(tradeNo, userId, amounts...)
				if tc.ended && step == len(tc.steps)-1 {
					snapshot.Status = USDTIntentStatusExpired
				}
				require.NoError(t, SettleUSDTIntent(snapshot, "127.0.0.1"))
			}
			cards, err := CountVideoCards(userId, true)
			require.NoError(t, err)
			assert.Equal(t, tc.wantCards, cards)
			assert.Equal(t, tc.wantQuota, videoCardUserQuota(t, userId))
			order, err := GetVideoCardOrder(tradeNo)
			require.NoError(t, err)
			assert.Equal(t, tc.order, order.Status)
		})
	}
}

func TestVideoCardRedemptionCode(t *testing.T) {
	setupVideoCardOrderTest(t)
	t.Cleanup(func() { DB.Exec("DELETE FROM redemptions") })
	setting := operation_setting.GetVideoCardSetting()
	setting.Enabled = true
	insertVideoCardUser(t, 940, 50)
	key := "c0000000000000000000000000000001"
	code := &Redemption{Name: "cards", Key: key, Status: common.RedemptionCodeStatusEnabled, Quota: usdQuota(20), VideoCards: 30}
	require.NoError(t, code.Insert())

	_, err := Redeem(key, 940, "")
	require.ErrorIs(t, err, ErrRedeemFailed, "the account is outside the card pool")
	require.NoError(t, DB.First(code, code.Id).Error)
	assert.Equal(t, common.RedemptionCodeStatusEnabled, code.Status, "a refused code can still be used")

	setting.TesterUserIds = []int{940}
	redeemed, err := Redeem(key, 940, "")
	require.NoError(t, err)
	assert.Equal(t, Redeemed{Quota: usdQuota(20), VideoCards: 30}, redeemed)
	_, err = Redeem(key, 940, "")
	require.ErrorIs(t, err, ErrRedeemFailed)

	batches, err := GetVideoCardBatches(940)
	require.NoError(t, err)
	require.Len(t, batches, 1)
	assert.Equal(t, 30, batches[0].Remaining)
	assert.Equal(t, usdQuota(20), batches[0].PaidQuota)
	assert.False(t, batches[0].WebOnly)
	assert.InDelta(t, common.GetTimestamp()+90*24*3600, batches[0].ExpiresAt, 5)

	assert.Equal(t, 50, videoCardUserQuota(t, 940), "the price is not credited")
	total, _, err := PaidTopUpQuota(940)
	require.NoError(t, err)
	assert.Zero(t, total, "nor is it VIP progress")
	topUps, _, err := PaidTopUpHistory(940)
	require.NoError(t, err)
	assert.Zero(t, topUps)
	packs, paid, err := PaidVideoCardHistory(940)
	require.NoError(t, err)
	assert.EqualValues(t, 1, packs)
	assert.EqualValues(t, usdQuota(20), paid)
	payments, err := opsLoadPayments(opsScope{})
	require.NoError(t, err)
	assert.Contains(t, payments, opsPayment{UserId: 940, Channel: OpsChannelRedemption, Time: payments[0].Time,
		Quota: int64(usdQuota(20)), Cards: true}, "revenue, but no prepaid balance")
}

func TestVideoCardCostStatsCoverKeptCardsOnly(t *testing.T) {
	setupVideoCardTest(t, operation_setting.VideoCardSetting{})
	const userID = 7
	insertVideoCardUser(t, userID, 0)
	gifted := insertVideoCardBatch(t, userID, 1, false, 100)
	bought := insertVideoCardBatch(t, userID, 3, false, 200)
	require.NoError(t, DB.Model(bought).Update("paid_quota", 1000).Error)
	use := func(ref, resolution string, cards int) {
		require.NoError(t, ConsumeVideoCards(VideoCardUse{UserId: userID, Cards: cards, Ref: ref, ModelName: "flat", Resolution: resolution}))
	}
	supply := int64(300)

	// One gifted and one bought card pay for the first video.
	use("task_mixed", "720p", 2)
	paid, err := RecordVideoCardSupply("task_mixed", &supply)
	require.NoError(t, err)
	assert.Equal(t, int64(333), paid)
	use("task_unknown", "1080p", 1)
	paid, err = RecordVideoCardSupply("task_unknown", nil)
	require.NoError(t, err)
	assert.Equal(t, int64(333), paid)
	use("task_returned", "720p", 1)
	_, err = RecordVideoCardSupply("task_returned", &supply)
	require.NoError(t, err)
	_, err = RefundVideoCards("task_returned")
	require.NoError(t, err)

	stats, err := GetVideoCardCostStats(0)
	require.NoError(t, err)
	assert.Equal(t, []VideoCardCostStat{
		{ModelName: "flat", Resolution: "1080p", Tasks: 1, Cards: 1, PaidQuota: 333},
		{ModelName: "flat", Resolution: "720p", Tasks: 1, Cards: 2, PaidQuota: 333, CostedCards: 2, SupplyQuota: 300},
	}, stats)

	stats, err = GetVideoCardCostStats(common.GetTimestamp() + 60)
	require.NoError(t, err)
	assert.Empty(t, stats)

	// The owner's own card history says nothing about either amount.
	logs, _, err := GetVideoCardLogs(userID, 0, 10)
	require.NoError(t, err)
	encoded, err := common.Marshal(logs)
	require.NoError(t, err)
	assert.NotContains(t, string(encoded), "quota")

	// Cards returned after their batch expired keep what was paid for them.
	require.NoError(t, DB.Model(&VideoCardBatch{}).Where("id IN ?", []int{gifted.Id, bought.Id}).Update("expires_at", 1).Error)
	_, err = RefundVideoCards("task_unknown")
	require.NoError(t, err)
	var returned VideoCardBatch
	require.NoError(t, DB.Order("id desc").First(&returned).Error)
	assert.Equal(t, 333, returned.PaidQuota)
}

func TestVideoCardsOpenTo(t *testing.T) {
	setupVideoCardTest(t, operation_setting.VideoCardSetting{Enabled: true, TesterUserIds: []int{941, 944}, WalletUserIds: []int{943, 944}})
	partners := operation_setting.GetPartnerPricingSetting()
	previous := partners.Groups
	partners.Groups = map[string]operation_setting.PartnerPricing{"bigco": {Margin: 0.28, ChannelGroup: "default"}}
	t.Cleanup(func() { partners.Groups = previous })
	for id := 941; id <= 945; id++ {
		insertVideoCardUser(t, id, 0)
	}
	require.NoError(t, DB.Model(&User{}).Where("id = ?", 945).Update("group", "bigco").Error)
	setting := operation_setting.GetVideoCardSetting()

	cases := []struct {
		name            string
		userId          int
		testing, opened bool
	}{
		{"a tester", 941, true, true},
		{"any other user", 942, false, true},
		{"a customer listed to keep wallet billing", 943, false, false},
		{"a tester also on that list", 944, true, true},
		{"a margin-priced partner", 945, false, false},
		{"nobody signed in", 0, false, false},
	}
	for _, tc := range cases {
		setting.Enabled, setting.OpenToAll = true, false
		assert.Equal(t, tc.testing, VideoCardsOpenTo(tc.userId), "%s, in testing", tc.name)
		setting.OpenToAll = true
		assert.Equal(t, tc.opened, VideoCardsOpenTo(tc.userId), "%s, open to all", tc.name)
		setting.Enabled = false
		assert.False(t, VideoCardsOpenTo(tc.userId), "%s, switched off", tc.name)
	}
}

func TestSoldForVideoCardsHidesPrices(t *testing.T) {
	setupVideoCardTest(t, operation_setting.VideoCardSetting{Pool: map[string]operation_setting.VideoCardPoolModel{
		"flat": {ResolutionCards: map[string]int{"720p": 1, "4k": 0}},
	}})
	perVideo := func(name string) Pricing {
		return Pricing{ModelName: name, BillingMode: billing_setting.BillingModeTieredExpr, BillingExpr: `u("videos") * 0.6`, OfficialPriceExpr: "1",
			BillingUsageSchema: map[string]jsplugin.UsageFieldSchema{"resolution": {Type: "string", Enum: []string{"720P", "4K"}}}}
	}
	list := []Pricing{
		{ModelName: "per-second", BillingMode: billing_setting.BillingModeTieredExpr, BillingExpr: `u("seconds") * 0.1`},
		perVideo("flat"),
		perVideo("flat-not-in-pool"),
	}

	public := SoldForVideoCards(list, false)
	require.Len(t, public, 3)
	assert.Equal(t, list[2], public[2], "a per-video model outside the pool stays on sale for balance")
	assert.Equal(t, list[0], public[0], "a model priced by the second is untouched")
	assert.Equal(t, &VideoCardOffer{Resolutions: []string{"720P"}}, public[1].VideoCard)
	encoded, err := common.Marshal(public[1])
	require.NoError(t, err)
	assert.NotContains(t, string(encoded), "0.6")
	assert.Empty(t, public[1].OfficialPriceExpr)
	assert.NotEmpty(t, public[1].BillingUsageSchema, "the creation page still reads the model's options")

	admin := SoldForVideoCards(list, true)
	require.Len(t, admin, 3)
	assert.Equal(t, list[1].BillingExpr, admin[1].BillingExpr)
	assert.Nil(t, admin[2].VideoCard)
	assert.Nil(t, list[1].VideoCard, "the cached list is not changed")

	operation_setting.GetVideoCardSetting().Pool["flat"] = operation_setting.VideoCardPoolModel{ResolutionCards: map[string]int{"720p": 0}}
	assert.Len(t, SoldForVideoCards(list, false), 2, "a pool model with nothing on offer is not on sale at all")
	admin = SoldForVideoCards(list, true)
	require.Len(t, admin, 3)
	assert.Equal(t, &VideoCardOffer{Resolutions: []string{}}, admin[1].VideoCard)
}

func TestSetApartCardModels(t *testing.T) {
	setupVideoCardTest(t, operation_setting.VideoCardSetting{Enabled: true, Pool: map[string]operation_setting.VideoCardPoolModel{
		"for-testers-card": {Cards: 1, TestersOnly: true},
		"on-sale":          {Cards: 1},
	}})
	marked := func() map[string]bool {
		list := []Pricing{{ModelName: "for-testers-card", BillingExpr: "1"}, {ModelName: "waiting-card"}, {ModelName: "on-sale"}, {ModelName: "standard"}}
		SetApartCardModels(list)
		assert.Equal(t, "1", list[0].BillingExpr, "the management pages still read the price")
		names := map[string]bool{}
		for _, pricing := range list {
			if pricing.VideoCard != nil {
				assert.Empty(t, pricing.VideoCard.Resolutions)
				names[pricing.ModelName] = true
			}
		}
		return names
	}
	assert.Equal(t, map[string]bool{"for-testers-card": true, "waiting-card": true}, marked())
	operation_setting.GetVideoCardSetting().OpenToAll = true
	assert.Equal(t, map[string]bool{"waiting-card": true}, marked(), "opening to everyone puts the pool on sale")

	sold := SoldForVideoCards([]Pricing{{ModelName: "for-testers-card", BillingUsageSchema: map[string]jsplugin.UsageFieldSchema{"resolution": {Type: "string", Enum: []string{"720p"}}}}}, true)
	operation_setting.GetVideoCardSetting().OpenToAll = false
	SetApartCardModels(sold)
	assert.Equal(t, []string{"720p"}, sold[0].VideoCard.Resolutions, "an administrator who is a tester keeps the offer")
}

func TestGetModelAPICallers(t *testing.T) {
	setupVideoCardTest(t, operation_setting.VideoCardSetting{})
	add := func(userId, logType int, modelName string, tokenId int, createdAt int64) {
		require.NoError(t, LOG_DB.Create(&Log{UserId: userId, Type: logType, ModelName: modelName, TokenId: tokenId, CreatedAt: createdAt}).Error)
	}
	add(951, LogTypeConsume, "flat", 3, 1100)
	add(952, LogTypeConsume, "flat", 4, 1100)
	add(952, LogTypeConsume, "flat-2", 4, 1300)
	add(953, LogTypeConsume, "flat", 0, 1100)
	add(954, LogTypeConsume, "flat", 5, 900)
	add(955, LogTypeConsume, "per-second", 6, 1100)
	add(956, LogTypeError, "flat", 7, 1100)

	callers, err := GetModelAPICallers([]string{"flat", "flat-2"}, 1000, 10)
	require.NoError(t, err)
	assert.Equal(t, []ModelAPICaller{{UserId: 952, Requests: 2, LastAt: 1300}, {UserId: 951, Requests: 1, LastAt: 1100}}, callers,
		"only charged requests of these models, with a key, in the period")

	callers, err = GetModelAPICallers(nil, 0, 10)
	require.NoError(t, err)
	assert.Empty(t, callers)
}
