package model

import (
	"fmt"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func setupVideoCardTest(t *testing.T, setting operation_setting.VideoCardSetting) {
	t.Helper()
	require.NoError(t, DB.AutoMigrate(&VideoCardBatch{}, &VideoCardLog{}))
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
	assert.True(t, setting.OpenTo(7))
	assert.False(t, setting.OpenTo(8), "a user off the tester list stays outside the pool")
	setting.Enabled = false
	assert.False(t, setting.OpenTo(7), "the switch closes the pool to testers too")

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

	require.ErrorIs(t, DeductVideoCards(903, 8), ErrVideoCardsInsufficient)
	require.NoError(t, DeductVideoCards(903, 6))
	cards, err := CountVideoCards(903, true)
	require.NoError(t, err)
	assert.Equal(t, 1, cards)

	logs, total, err := GetVideoCardLogs(903, 0, 10)
	require.NoError(t, err)
	assert.EqualValues(t, 4, total)
	assert.Equal(t, VideoCardLogDeduct, logs[0].Kind)
}

func TestVideoCardExchangePaysFromWallet(t *testing.T) {
	setupVideoCardTest(t, operation_setting.VideoCardSetting{
		PurchaseValidDays: 90,
		Packs:             []operation_setting.VideoCardPack{{Cards: 30, PriceCNY: 100}, {Cards: 5, PriceCNY: 0}},
	})
	// 100 yuan at 5 yuan a dollar.
	price := int(20 * common.QuotaPerUnit)
	insertVideoCardUser(t, 904, price+7)
	insertVideoCardUser(t, 905, price-1)

	batch, err := ExchangeVideoCards(904, 30)
	require.NoError(t, err)
	assert.Equal(t, 30, batch.Remaining)
	assert.False(t, batch.WebOnly, "exchanged cards pay for API requests too")
	assert.Equal(t, price, batch.PaidQuota)
	assert.InDelta(t, common.GetTimestamp()+90*24*3600, batch.ExpiresAt, 5)
	var user User
	require.NoError(t, DB.First(&user, 904).Error)
	assert.Equal(t, 7, user.Quota)
	var log Log
	require.NoError(t, LOG_DB.Where("user_id = ? AND type = ?", 904, LogTypeSystem).Last(&log).Error)
	assert.Contains(t, log.Other, fmt.Sprintf(`"quota":%d`, price), "the billing record shows what the pack cost")

	_, err = ExchangeVideoCards(905, 30)
	require.ErrorIs(t, err, ErrVideoCardBalanceInsufficient)
	var poorer User
	require.NoError(t, DB.First(&poorer, 905).Error)
	assert.Equal(t, price-1, poorer.Quota, "a refused exchange leaves the wallet alone")
	cards, err := CountVideoCards(905, true)
	require.NoError(t, err)
	assert.Zero(t, cards)

	for _, cardsInPack := range []int{5, 12} {
		_, err = ExchangeVideoCards(904, cardsInPack)
		require.ErrorIs(t, err, ErrVideoCardPackUnavailable, "pack of %d", cardsInPack)
	}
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
