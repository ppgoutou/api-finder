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

func TestSecondAccountFromOneRegisterIPIsARiskAndGetsNoGift(t *testing.T) {
	setupWelcomeGiftTest(t, oneDayVip)
	first := insertWelcomeGiftUser(t, 741, "default", welcomeGiftStart+10)
	second := insertWelcomeGiftUser(t, 740, "default", welcomeGiftStart+20)
	other := insertWelcomeGiftUser(t, 742, "default", welcomeGiftStart+30)
	unknown := insertWelcomeGiftUser(t, 743, "default", welcomeGiftStart+40)
	for user, ip := range map[*User]string{first: "198.51.100.7", second: "198.51.100.7", other: "8.8.8.8"} {
		require.NoError(t, DB.Model(user).UpdateColumn("register_ip", ip).Error)
		user.RegisterIP = ip
	}
	// The first account of an address stays first after it is deleted.
	require.NoError(t, DB.Delete(first).Error)

	users := []*User{first, second, other, unknown}
	require.NoError(t, FillRegisterIPRisk(users))
	assert.False(t, first.RegisterIPRisk, "the earliest sign-up of an address is not a risk, whatever its id")
	assert.True(t, second.RegisterIPRisk)
	assert.False(t, other.RegisterIPRisk)
	assert.False(t, unknown.RegisterIPRisk, "an account with no recorded address is not a risk")

	_, eligible, err := WelcomeGiftStatus(other)
	require.NoError(t, err)
	assert.True(t, eligible)
	_, eligible, err = WelcomeGiftStatus(second)
	require.NoError(t, err)
	assert.False(t, eligible)
	_, err = DrawWelcomeGift(second.Id, "198.51.100.7")
	require.ErrorIs(t, err, ErrWelcomeGiftUnavailable)
	var draws int64
	require.NoError(t, DB.Model(&WelcomeGiftDraw{}).Where("user_id = ?", second.Id).Count(&draws).Error)
	assert.Zero(t, draws)

	found, total, err := SearchUsers("198.51.100.7", "", nil, nil, 0, 10)
	require.NoError(t, err)
	assert.EqualValues(t, 2, total)
	for _, user := range found {
		assert.Equal(t, user.Id == second.Id, user.RegisterIPRisk)
	}
}

func TestBackfillRegisterIPsUsesTheFirstSignInWithinADay(t *testing.T) {
	setupWelcomeGiftTest(t)
	require.NoError(t, LOG_DB.AutoMigrate(&AuditLog{}))
	t.Cleanup(func() {
		LOG_DB.Exec("DELETE FROM audit_logs")
		DB.Where(&Option{Key: registerIPBackfilledKey}).Delete(&Option{})
	})
	signIn := func(event string, userId int, at int64, ip string) {
		require.NoError(t, LOG_DB.Create(&AuditLog{EventId: event, UserId: userId, CreatedAt: at, Category: AuditCategoryLogin, Ip: ip}).Error)
	}
	prompt := insertWelcomeGiftUser(t, 750, "default", welcomeGiftStart)
	signIn("backfill-1", prompt.Id, welcomeGiftStart+5, "172.69.1.1") // a Cloudflare edge
	signIn("backfill-2", prompt.Id, welcomeGiftStart+60, "2001:db8:1:2:3:4:5:6")
	signIn("backfill-3", prompt.Id, welcomeGiftStart+90, "9.9.9.9")
	late := insertWelcomeGiftUser(t, 751, "default", welcomeGiftStart)
	signIn("backfill-4", late.Id, welcomeGiftStart+25*3600, "9.9.9.9")
	known := insertWelcomeGiftUser(t, 752, "default", welcomeGiftStart)
	require.NoError(t, DB.Model(known).UpdateColumn("register_ip", "1.1.1.1").Error)
	signIn("backfill-5", known.Id, welcomeGiftStart+5, "9.9.9.9")

	BackfillRegisterIPs()

	registerIP := func(id int) string {
		var user User
		require.NoError(t, DB.First(&user, id).Error)
		return user.RegisterIP
	}
	assert.Equal(t, "2001:db8:1:2::/64", registerIP(prompt.Id))
	assert.Empty(t, registerIP(late.Id), "a sign-in a day after sign-up says nothing about the sign-up address")
	assert.Equal(t, "1.1.1.1", registerIP(known.Id))

	// It runs once: a later start fills nothing more.
	signIn("backfill-6", late.Id, welcomeGiftStart+10, "9.9.9.9")
	BackfillRegisterIPs()
	assert.Empty(t, registerIP(late.Id))
}

func TestWelcomeGiftCardsPrize(t *testing.T) {
	threeCards := operation_setting.WelcomeGiftPrize{Kind: operation_setting.WelcomeGiftPrizeCards, Cards: 3, Percent: 100}
	now := common.GetTimestamp()

	cases := []struct {
		name       string
		poolOpen   bool
		dailyLimit int
		before     []WelcomeGiftDraw
		ip         string
		wantKind   string
		wantErr    error
	}{
		{name: "pool open hands out web-only cards", poolOpen: true, ip: "1.1.1.1", wantKind: operation_setting.WelcomeGiftPrizeCards},
		{name: "pool closed has nothing to draw", poolOpen: false, ip: "1.1.1.2", wantErr: ErrWelcomeGiftUnavailable},
		{name: "prize that fits the daily limit is drawn", poolOpen: true, dailyLimit: 10, ip: "1.1.1.3",
			before:   []WelcomeGiftDraw{{UserId: 9101, Kind: operation_setting.WelcomeGiftPrizeCards, Cards: 7, IP: "9.9.9.1", CreatedAt: now - 3600}},
			wantKind: operation_setting.WelcomeGiftPrizeCards},
		{name: "prize past the daily limit is not drawn", poolOpen: true, dailyLimit: 10, ip: "1.1.1.4",
			before:   []WelcomeGiftDraw{{UserId: 9102, Kind: operation_setting.WelcomeGiftPrizeCards, Cards: 8, IP: "9.9.9.2", CreatedAt: now - 3600}},
			wantKind: operation_setting.WelcomeGiftPrizeNone},
		{name: "cards of more than a day ago do not count", poolOpen: true, dailyLimit: 10, ip: "1.1.1.5",
			before:   []WelcomeGiftDraw{{UserId: 9103, Kind: operation_setting.WelcomeGiftPrizeCards, Cards: 10, IP: "9.9.9.3", CreatedAt: now - 25*3600}},
			wantKind: operation_setting.WelcomeGiftPrizeCards},
		{name: "IP that won credit this month wins no cards", poolOpen: true, ip: "2.2.2.2",
			before:   []WelcomeGiftDraw{{UserId: 9104, Kind: operation_setting.WelcomeGiftPrizeCredit, CreditCNY: 5, IP: "2.2.2.2", CreatedAt: now - 3600}},
			wantKind: operation_setting.WelcomeGiftPrizeNone},
	}
	for i, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			setupWelcomeGiftTest(t, threeCards)
			setupVideoCardTest(t, operation_setting.VideoCardSetting{Enabled: tc.poolOpen, OpenToAll: tc.poolOpen})
			setting := operation_setting.GetWelcomeGiftSetting()
			setting.CardDailyLimit = tc.dailyLimit
			setting.CardValidDays = 14
			setting.CreditIPDays = 30
			for _, draw := range tc.before {
				require.NoError(t, DB.Create(&draw).Error)
			}
			userId := 700 + i
			insertWelcomeGiftUser(t, userId, "default", welcomeGiftStart+10)

			draw, err := DrawWelcomeGift(userId, tc.ip)
			if tc.wantErr != nil {
				require.ErrorIs(t, err, tc.wantErr)
				return
			}
			require.NoError(t, err)
			require.Equal(t, tc.wantKind, draw.Kind)
			batches, err := GetVideoCardBatches(userId)
			require.NoError(t, err)
			if tc.wantKind != operation_setting.WelcomeGiftPrizeCards {
				assert.Empty(t, batches)
				return
			}
			require.Len(t, batches, 1)
			assert.Equal(t, 3, draw.Cards)
			assert.Equal(t, draw.CreatedAt+14*24*3600, draw.CardsExpiresAt)
			assert.Equal(t, 3, batches[0].Remaining)
			assert.True(t, batches[0].WebOnly)
			assert.Equal(t, VideoCardSourceGift, batches[0].Source)
			assert.Equal(t, draw.CardsExpiresAt, batches[0].ExpiresAt)
		})
	}
}

func TestWelcomeGiftCreditLastsTheSetDays(t *testing.T) {
	setupWelcomeGiftTest(t, fiveYuanTC)
	operation_setting.GetWelcomeGiftSetting().CreditValidDays = 3
	insertWelcomeGiftUser(t, 760, "default", welcomeGiftStart+10)

	draw, err := DrawWelcomeGift(760, "")
	require.NoError(t, err)
	assert.Equal(t, draw.CreatedAt+3*24*3600, draw.CreditExpiresAt)
	var credit TestCredit
	require.NoError(t, DB.Where("user_id = ?", 760).First(&credit).Error)
	assert.Equal(t, draw.CreditExpiresAt, credit.ExpiresAt)
}
