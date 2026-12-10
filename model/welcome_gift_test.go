package model

import (
	"fmt"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const welcomeGiftStart = int64(1_700_000_000)

func setupWelcomeGiftTest(t *testing.T, prizes ...operation_setting.WelcomeGiftPrize) {
	t.Helper()
	setupMembershipTest(t)
	require.NoError(t, DB.AutoMigrate(&WelcomeGiftDraw{}, &TestCredit{}, &UserSubscription{}))
	original := *operation_setting.GetWelcomeGiftSetting()
	originalRate := operation_setting.USDExchangeRate
	operation_setting.USDExchangeRate = 5
	*operation_setting.GetWelcomeGiftSetting() = operation_setting.WelcomeGiftSetting{
		Enabled: true, StartTime: welcomeGiftStart, Prizes: prizes,
	}
	t.Cleanup(func() {
		*operation_setting.GetWelcomeGiftSetting() = original
		operation_setting.USDExchangeRate = originalRate
		DB.Exec("DELETE FROM welcome_gift_draws")
		DB.Exec("DELETE FROM test_credits")
		DB.Exec("DELETE FROM user_subscriptions")
	})
}

func insertWelcomeGiftUser(t *testing.T, id int, group string, registeredAt int64) *User {
	t.Helper()
	user := &User{Id: id, Username: fmt.Sprintf("gift_%d", id), AffCode: fmt.Sprintf("gift%d", id),
		Status: common.UserStatusEnabled, Group: group, CreatedAt: registeredAt}
	require.NoError(t, DB.Create(user).Error)
	return user
}

var (
	oneDayVip  = operation_setting.WelcomeGiftPrize{Kind: operation_setting.WelcomeGiftPrizeVip, VipDays: 1, Weight: 1}
	fiveYuanTC = operation_setting.WelcomeGiftPrize{Kind: operation_setting.WelcomeGiftPrizeCredit, CreditCNY: 5, Weight: 1}
)

func TestWelcomeGiftEligibility(t *testing.T) {
	setupWelcomeGiftTest(t, oneDayVip)

	cases := []struct {
		name         string
		group        string
		registeredAt int64
		want         bool
	}{
		{name: "registered after the start", group: "default", registeredAt: welcomeGiftStart + 10, want: true},
		{name: "registered before the start", group: "default", registeredAt: welcomeGiftStart - 10, want: false},
		{name: "already VIP with only VIP prizes", group: "vip", registeredAt: welcomeGiftStart + 10, want: false},
	}
	for i, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			user := insertWelcomeGiftUser(t, 500+i, tc.group, tc.registeredAt)
			draw, eligible, err := WelcomeGiftStatus(user)
			require.NoError(t, err)
			assert.Nil(t, draw)
			assert.Equal(t, tc.want, eligible)
		})
	}
}

func TestWelcomeGiftNoStartTimeGivesNoDraw(t *testing.T) {
	setupWelcomeGiftTest(t, oneDayVip)
	operation_setting.GetWelcomeGiftSetting().StartTime = 0
	user := insertWelcomeGiftUser(t, 520, "default", welcomeGiftStart+10)

	_, eligible, err := WelcomeGiftStatus(user)
	require.NoError(t, err)
	assert.False(t, eligible)
}

func TestWelcomeGiftCreditPrizeIsGrantedOnce(t *testing.T) {
	setupWelcomeGiftTest(t, fiveYuanTC)
	insertWelcomeGiftUser(t, 530, "default", welcomeGiftStart+10)

	draw, err := DrawWelcomeGift(530)
	require.NoError(t, err)
	// 5 yuan at 5 yuan per dollar is one dollar of quota.
	assert.Equal(t, operation_setting.WelcomeGiftPrizeCredit, draw.Kind)
	assert.Equal(t, int(common.QuotaPerUnit), draw.Quota)

	var user User
	require.NoError(t, DB.First(&user, 530).Error)
	assert.Equal(t, int(common.QuotaPerUnit), user.Quota)
	var credits int64
	require.NoError(t, DB.Model(&TestCredit{}).Where("user_id = ?", 530).Count(&credits).Error)
	assert.Equal(t, int64(1), credits)

	_, err = DrawWelcomeGift(530)
	assert.ErrorIs(t, err, ErrWelcomeGiftDrawn)
	require.NoError(t, DB.First(&user, 530).Error)
	assert.Equal(t, int(common.QuotaPerUnit), user.Quota)
}

func TestWelcomeGiftVipPrizeMovesUserToVip(t *testing.T) {
	setupWelcomeGiftTest(t, oneDayVip)
	insertWelcomeGiftUser(t, 540, "overseas", welcomeGiftStart+10)

	draw, err := DrawWelcomeGift(540)
	require.NoError(t, err)
	assert.Equal(t, 1, draw.VipDays)
	assert.Equal(t, draw.CreatedAt+24*3600, draw.VipEndTime)
	assert.Equal(t, "vip-overseas", membershipGroup(t, 540))
}

func TestWelcomeGiftDrawClosedReturnsUnavailable(t *testing.T) {
	setupWelcomeGiftTest(t, oneDayVip)
	operation_setting.GetWelcomeGiftSetting().EndTime = welcomeGiftStart + 1
	insertWelcomeGiftUser(t, 545, "default", welcomeGiftStart)

	_, err := DrawWelcomeGift(545)
	assert.ErrorIs(t, err, ErrWelcomeGiftUnavailable)
	assert.Equal(t, "default", membershipGroup(t, 545))
}

func TestEndDueWelcomeGiftVip(t *testing.T) {
	cases := []struct {
		name      string
		groupNow  string
		paidUSD   float64
		subscribe bool
		want      string
	}{
		{name: "trial VIP returns to the standard group", groupNow: "vip", want: "default"},
		{name: "paid top-ups keep the user VIP", groupNow: "vip", paidUSD: 500, want: "vip"},
		{name: "an active VIP subscription keeps the user VIP", groupNow: "vip", subscribe: true, want: "vip"},
		{name: "a group set by an administrator is kept", groupNow: "svip", want: "svip"},
	}
	for i, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			setupWelcomeGiftTest(t, oneDayVip)
			userId := 550 + i
			insertWelcomeGiftUser(t, userId, "default", welcomeGiftStart+10)
			_, err := DrawWelcomeGift(userId)
			require.NoError(t, err)
			require.NoError(t, DB.Model(&WelcomeGiftDraw{}).Where("user_id = ?", userId).Update("vip_end_time", 1).Error)
			require.NoError(t, DB.Model(&User{}).Where("id = ?", userId).Update("group", tc.groupNow).Error)
			if tc.paidUSD > 0 {
				tradeNo := fmt.Sprintf("gift-%d", userId)
				insertPendingTopUp(t, tradeNo, userId, PaymentProviderEpay, tc.paidUSD)
				_, err := RechargeEpay(tradeNo, "", "127.0.0.1")
				require.NoError(t, err)
			}
			if tc.subscribe {
				require.NoError(t, DB.Create(&UserSubscription{UserId: userId, PlanId: 1, Status: "active",
					EndTime: GetDBTimestamp() + 3600, UpgradeGroup: "vip"}).Error)
			}

			n, err := EndDueWelcomeGiftVip(10)
			require.NoError(t, err)
			assert.Equal(t, 1, n)
			assert.Equal(t, tc.want, membershipGroup(t, userId))

			n, err = EndDueWelcomeGiftVip(10)
			require.NoError(t, err)
			assert.Equal(t, 0, n)
		})
	}
}

func TestPickWelcomeGiftPrizeFollowsWeights(t *testing.T) {
	prizes := []operation_setting.WelcomeGiftPrize{
		{Kind: operation_setting.WelcomeGiftPrizeVip, VipDays: 1, Weight: 60},
		{Kind: operation_setting.WelcomeGiftPrizeVip, VipDays: 7, Weight: 10},
		{Kind: operation_setting.WelcomeGiftPrizeCredit, CreditCNY: 5, Weight: 30},
	}
	cases := []struct {
		roll    int
		vipDays int
		kind    string
	}{
		{roll: 0, vipDays: 1, kind: operation_setting.WelcomeGiftPrizeVip},
		{roll: 59, vipDays: 1, kind: operation_setting.WelcomeGiftPrizeVip},
		{roll: 60, vipDays: 7, kind: operation_setting.WelcomeGiftPrizeVip},
		{roll: 69, vipDays: 7, kind: operation_setting.WelcomeGiftPrizeVip},
		{roll: 70, kind: operation_setting.WelcomeGiftPrizeCredit},
		{roll: 99, kind: operation_setting.WelcomeGiftPrizeCredit},
	}
	for _, tc := range cases {
		prize := pickWelcomeGiftPrize(prizes, func(total int) int {
			assert.Equal(t, 100, total)
			return tc.roll
		})
		assert.Equal(t, tc.kind, prize.Kind, "roll %d", tc.roll)
		assert.Equal(t, tc.vipDays, prize.VipDays, "roll %d", tc.roll)
	}
}
