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
	oneDayVip  = operation_setting.WelcomeGiftPrize{Kind: operation_setting.WelcomeGiftPrizeVip, VipDays: 1, Percent: 100}
	fiveYuanTC = operation_setting.WelcomeGiftPrize{Kind: operation_setting.WelcomeGiftPrizeCredit, CreditCNY: 5, Percent: 100}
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

	draw, err := DrawWelcomeGift(530, "")
	require.NoError(t, err)
	// 5 yuan at 5 yuan per dollar is one dollar of quota.
	assert.Equal(t, operation_setting.WelcomeGiftPrizeCredit, draw.Kind)
	assert.Equal(t, int(common.QuotaPerUnit), draw.Quota)

	var user User
	require.NoError(t, DB.First(&user, 530).Error)
	assert.Equal(t, int(common.QuotaPerUnit), user.Quota)
	var credits []TestCredit
	require.NoError(t, DB.Where("user_id = ?", 530).Find(&credits).Error)
	require.Len(t, credits, 1)
	assert.Equal(t, draw.CreatedAt+7*24*3600, draw.CreditExpiresAt)
	assert.Equal(t, draw.CreditExpiresAt, credits[0].ExpiresAt)

	_, err = DrawWelcomeGift(530, "")
	assert.ErrorIs(t, err, ErrWelcomeGiftDrawn)
	require.NoError(t, DB.First(&user, 530).Error)
	assert.Equal(t, int(common.QuotaPerUnit), user.Quota)
}

func TestWelcomeGiftVipPrizeMovesUserToVip(t *testing.T) {
	setupWelcomeGiftTest(t, oneDayVip)
	insertWelcomeGiftUser(t, 540, "overseas", welcomeGiftStart+10)

	draw, err := DrawWelcomeGift(540, "")
	require.NoError(t, err)
	assert.Equal(t, 1, draw.VipDays)
	assert.Equal(t, draw.CreatedAt+24*3600, draw.VipEndTime)
	assert.Equal(t, "vip-overseas", membershipGroup(t, 540))
}

func TestWelcomeGiftDrawClosedReturnsUnavailable(t *testing.T) {
	setupWelcomeGiftTest(t, oneDayVip)
	operation_setting.GetWelcomeGiftSetting().EndTime = welcomeGiftStart + 1
	insertWelcomeGiftUser(t, 545, "default", welcomeGiftStart)

	_, err := DrawWelcomeGift(545, "")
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
			_, err := DrawWelcomeGift(userId, "")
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

func TestWelcomeGiftRollPastEveryPrizeWinsNothing(t *testing.T) {
	setupWelcomeGiftTest(t, operation_setting.WelcomeGiftPrize{Kind: operation_setting.WelcomeGiftPrizeCredit, CreditCNY: 5, Percent: 50})
	originalRoll := welcomeGiftRoll
	welcomeGiftRoll = func() float64 { return 75 }
	t.Cleanup(func() { welcomeGiftRoll = originalRoll })
	user := insertWelcomeGiftUser(t, 580, "default", welcomeGiftStart+10)

	draw, err := DrawWelcomeGift(580, "")
	require.NoError(t, err)
	assert.Equal(t, operation_setting.WelcomeGiftPrizeNone, draw.Kind)
	require.NoError(t, DB.First(user, 580).Error)
	assert.Equal(t, 0, user.Quota)
	assert.Equal(t, "default", membershipGroup(t, 580))

	_, err = DrawWelcomeGift(580, "")
	assert.ErrorIs(t, err, ErrWelcomeGiftDrawn)
}

func TestPickWelcomeGiftPrizeFollowsChances(t *testing.T) {
	vip1 := operation_setting.WelcomeGiftPrize{Kind: operation_setting.WelcomeGiftPrizeVip, VipDays: 1, Percent: 30}
	vip7 := operation_setting.WelcomeGiftPrize{Kind: operation_setting.WelcomeGiftPrizeVip, VipDays: 7, Percent: 10}
	credit := operation_setting.WelcomeGiftPrize{Kind: operation_setting.WelcomeGiftPrizeCredit, CreditCNY: 5, Percent: 10}
	cases := []struct {
		name    string
		prizes  []operation_setting.WelcomeGiftPrize
		roll    float64
		won     bool
		vipDays int
	}{
		{name: "first prize", prizes: []operation_setting.WelcomeGiftPrize{vip1, vip7, credit}, roll: 0, won: true, vipDays: 1},
		{name: "end of the first prize", prizes: []operation_setting.WelcomeGiftPrize{vip1, vip7, credit}, roll: 29.9, won: true, vipDays: 1},
		{name: "second prize", prizes: []operation_setting.WelcomeGiftPrize{vip1, vip7, credit}, roll: 30, won: true, vipDays: 7},
		{name: "third prize", prizes: []operation_setting.WelcomeGiftPrize{vip1, vip7, credit}, roll: 45, won: true},
		{name: "past 50 percent wins nothing", prizes: []operation_setting.WelcomeGiftPrize{vip1, vip7, credit}, roll: 50, won: false},
		{name: "chances over 100 are scaled down", prizes: []operation_setting.WelcomeGiftPrize{{Kind: operation_setting.WelcomeGiftPrizeCredit, CreditCNY: 5, Percent: 150}}, roll: 99.9, won: true},
		{name: "a legacy weight counts as percent", prizes: []operation_setting.WelcomeGiftPrize{{Kind: operation_setting.WelcomeGiftPrizeVip, VipDays: 3, Weight: 40}}, roll: 39, won: true, vipDays: 3},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			prize, won := pickWelcomeGiftPrize(tc.prizes, tc.roll)
			assert.Equal(t, tc.won, won)
			assert.Equal(t, tc.vipDays, prize.VipDays)
		})
	}
}

func TestWelcomeGiftCreditOnlyForHardToMassRegisterAccounts(t *testing.T) {
	setupWelcomeGiftTest(t,
		operation_setting.WelcomeGiftPrize{Kind: operation_setting.WelcomeGiftPrizeVip, VipDays: 1, Percent: 20},
		operation_setting.WelcomeGiftPrize{Kind: operation_setting.WelcomeGiftPrizeCredit, CreditCNY: 5, Percent: 80})
	require.NoError(t, DB.AutoMigrate(&UserOAuthBinding{}))
	t.Cleanup(func() { DB.Exec("DELETE FROM user_oauth_bindings") })
	setting := operation_setting.GetWelcomeGiftSetting()
	setting.CreditEmailDomains = "gmail.com,qq.com"
	setting.CreditIPDays = 30
	setting.CreditDailyCNY = 200
	originalRoll := welcomeGiftRoll
	// 50 lands on the credit prize whenever credit is allowed.
	welcomeGiftRoll = func() float64 { return 50 }
	t.Cleanup(func() { welcomeGiftRoll = originalRoll })
	now := common.GetTimestamp()

	cases := []struct {
		name   string
		email  string
		ip     string
		oauth  bool
		before []WelcomeGiftDraw
		want   string
	}{
		{name: "listed domain wins credit", email: "a@gmail.com", ip: "1.1.1.1", want: operation_setting.WelcomeGiftPrizeCredit},
		{name: "throwaway domain draws VIP instead", email: "a@yopmail.com", ip: "1.1.1.2", want: operation_setting.WelcomeGiftPrizeVip},
		{name: "OAuth account wins credit on any domain", email: "a@company.com", ip: "1.1.1.3", oauth: true, want: operation_setting.WelcomeGiftPrizeCredit},
		{name: "IP that won credit this month draws VIP", email: "b@gmail.com", ip: "2.2.2.2",
			before: []WelcomeGiftDraw{{UserId: 9001, Kind: operation_setting.WelcomeGiftPrizeCredit, CreditCNY: 5, IP: "2.2.2.2", CreatedAt: now - 29*24*3600}},
			want:   operation_setting.WelcomeGiftPrizeVip},
		{name: "IP that won credit long ago wins credit", email: "c@gmail.com", ip: "3.3.3.3",
			before: []WelcomeGiftDraw{{UserId: 9002, Kind: operation_setting.WelcomeGiftPrizeCredit, CreditCNY: 5, IP: "3.3.3.3", CreatedAt: now - 31*24*3600}},
			want:   operation_setting.WelcomeGiftPrizeCredit},
		{name: "daily cap reached draws VIP", email: "d@gmail.com", ip: "4.4.4.4",
			before: []WelcomeGiftDraw{{UserId: 9003, Kind: operation_setting.WelcomeGiftPrizeCredit, CreditCNY: 200, IP: "9.9.9.9", CreatedAt: now - 3600}},
			want:   operation_setting.WelcomeGiftPrizeVip},
	}
	for i, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			DB.Exec("DELETE FROM welcome_gift_draws")
			for _, draw := range tc.before {
				require.NoError(t, DB.Create(&draw).Error)
			}
			userId := 600 + i
			user := insertWelcomeGiftUser(t, userId, "default", welcomeGiftStart+10)
			require.NoError(t, DB.Model(user).Update("email", tc.email).Error)
			if tc.oauth {
				require.NoError(t, DB.Create(&UserOAuthBinding{UserId: userId, ProviderId: 1, ProviderUserId: fmt.Sprint(userId)}).Error)
			}

			draw, err := DrawWelcomeGift(userId, tc.ip)
			require.NoError(t, err)
			assert.Equal(t, tc.want, draw.Kind)
			assert.Equal(t, tc.ip, draw.IP)
		})
	}
}

func TestTestCreditExpiryTakesBackOnlyWhatIsLeft(t *testing.T) {
	setupWelcomeGiftTest(t)
	now := common.GetTimestamp()

	cases := []struct {
		name        string
		balance     int
		used        int
		usedAtGrant int
		expiresAt   int64
		wantBalance int
		wantTaken   int
		wantSettled bool
	}{
		{name: "nothing spent", balance: 100, expiresAt: now - 1, wantBalance: 0, wantTaken: 100, wantSettled: true},
		{name: "partly spent beside a top-up", balance: 170, used: 80, usedAtGrant: 50, expiresAt: now - 1, wantBalance: 100, wantTaken: 70, wantSettled: true},
		{name: "spent in full before a top-up", balance: 500, used: 150, expiresAt: now - 1, wantBalance: 500, wantSettled: true},
		{name: "wallet holds less than what is left", balance: 40, expiresAt: now - 1, wantBalance: 0, wantTaken: 40, wantSettled: true},
		{name: "negative wallet", balance: -20, expiresAt: now - 1, wantBalance: -20, wantSettled: true},
		{name: "not due yet", balance: 100, expiresAt: now + 3600, wantBalance: 100},
	}
	for i, tc := range cases {
		user := insertWelcomeGiftUser(t, 700+i, "default", welcomeGiftStart)
		require.NoError(t, DB.Model(user).Updates(map[string]any{"quota": tc.balance, "used_quota": tc.used}).Error)
		require.NoError(t, DB.Create(&TestCredit{UserId: user.Id, Quota: 100, UsedQuotaAtGrant: tc.usedAtGrant, ExpiresAt: tc.expiresAt}).Error)
	}

	handled, err := ExpireDueTestCredits(100)
	require.NoError(t, err)
	assert.Equal(t, 5, handled)
	// A second run finds nothing left to take.
	handled, err = ExpireDueTestCredits(100)
	require.NoError(t, err)
	assert.Equal(t, 0, handled)

	for i, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			var user User
			require.NoError(t, DB.First(&user, 700+i).Error)
			assert.Equal(t, tc.wantBalance, user.Quota)
			var credit TestCredit
			require.NoError(t, DB.Where("user_id = ?", user.Id).First(&credit).Error)
			assert.Equal(t, tc.wantTaken, credit.ReclaimedQuota)
			assert.Equal(t, tc.wantSettled, credit.SettledAt > 0)
		})
	}
}

func TestTestCreditGrantedBeforeExpiryGetsFullValidity(t *testing.T) {
	setupWelcomeGiftTest(t)
	user := insertWelcomeGiftUser(t, 720, "default", welcomeGiftStart)
	require.NoError(t, DB.Model(user).Updates(map[string]any{"quota": 130, "used_quota": 30}).Error)
	require.NoError(t, DB.Create(&TestCredit{UserId: user.Id, Quota: 100, CreatedAt: welcomeGiftStart}).Error)

	before := common.GetTimestamp()
	require.NoError(t, StartTestCreditExpiry())
	var credit TestCredit
	require.NoError(t, DB.Where("user_id = ?", user.Id).First(&credit).Error)
	assert.GreaterOrEqual(t, credit.ExpiresAt, before+7*24*3600)

	// A later start leaves the date alone.
	moved := credit.ExpiresAt - 5
	require.NoError(t, DB.Model(&TestCredit{}).Where("id = ?", credit.Id).Update("expires_at", moved).Error)
	require.NoError(t, StartTestCreditExpiry())
	var again TestCredit
	require.NoError(t, DB.First(&again, credit.Id).Error)
	assert.Equal(t, moved, again.ExpiresAt)

	handled, err := ExpireDueTestCredits(100)
	require.NoError(t, err)
	assert.Equal(t, 0, handled)

	require.NoError(t, DB.First(user, user.Id).Error)
	quota, expiresAt, err := ActiveTestCredit(user)
	require.NoError(t, err)
	assert.Equal(t, 70, quota)
	assert.Equal(t, again.ExpiresAt, expiresAt)
}
