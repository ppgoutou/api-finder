package model

import (
	"errors"
	"math/rand/v2"
	"slices"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

var (
	ErrWelcomeGiftUnavailable = errors.New("welcome gift is not available for this user")
	ErrWelcomeGiftDrawn       = errors.New("welcome gift has already been drawn")
)

// welcomeGiftRoll returns a draw's roll in [0, 100); tests replace it.
var welcomeGiftRoll = func() float64 { return rand.Float64() * 100 }

const (
	welcomeGiftVipActive = "active"
	welcomeGiftVipEnded  = "ended"
)

// WelcomeGiftDraw is a user's one draw of the welcome gift box. The unique
// user index is what keeps it to one draw, even for concurrent requests.
// A VIP prize records the groups it moved the user between and when the VIP
// days end; VipStatus is "active" until the end task has handled them.
type WelcomeGiftDraw struct {
	Id         int     `json:"id"`
	UserId     int     `json:"user_id" gorm:"uniqueIndex"`
	Kind       string  `json:"kind" gorm:"type:varchar(16);not null;default:''"`
	VipDays    int     `json:"vip_days" gorm:"not null;default:0"`
	CreditCNY  float64 `json:"credit_cny" gorm:"type:decimal(10,2);not null;default:0"`
	Quota      int     `json:"quota" gorm:"not null;default:0"`
	BaseGroup  string  `json:"-" gorm:"type:varchar(64);not null;default:''"`
	VipGroup   string  `json:"-" gorm:"type:varchar(64);not null;default:''"`
	VipEndTime int64   `json:"vip_end_time" gorm:"bigint;not null;default:0"`
	VipStatus  string  `json:"-" gorm:"type:varchar(16);not null;default:'';index:idx_welcome_gift_vip,priority:1"`
	// IP is where the draw came from; it keeps credit to one account per
	// address for a while.
	IP        string `json:"-" gorm:"column:ip;type:varchar(64);not null;default:'';index"`
	CreatedAt int64  `json:"created_at" gorm:"bigint"`
	// CreditExpiresAt tells the winner of a credit prize when it expires. It
	// is set on the draw itself only; the test credit record keeps it.
	CreditExpiresAt int64 `json:"credit_expires_at,omitempty" gorm:"-"`
}

// welcomeGiftVipGroup returns the VIP group a user in a standard group can be
// moved to, or "" when they are already VIP or in another group.
func welcomeGiftVipGroup(group string) string {
	pairs := MembershipGroupPairs()
	index := slices.IndexFunc(pairs, func(pair operation_setting.MembershipGroupPair) bool { return pair.Base == group })
	if index < 0 {
		return ""
	}
	return pairs[index].Vip
}

func getWelcomeGiftDraw(tx *gorm.DB, userId int) (*WelcomeGiftDraw, error) {
	var draws []WelcomeGiftDraw
	if err := tx.Where("user_id = ?", userId).Limit(1).Find(&draws).Error; err != nil {
		return nil, err
	}
	if len(draws) == 0 {
		return nil, nil
	}
	return &draws[0], nil
}

// WelcomeGiftStatus returns the user's draw, if they have drawn, and whether
// they may draw now. Users in a partner group never may, nor does an account
// that signed up from an address an earlier account signed up from.
func WelcomeGiftStatus(user *User) (draw *WelcomeGiftDraw, eligible bool, err error) {
	draw, err = getWelcomeGiftDraw(DB, user.Id)
	if err != nil || draw != nil {
		return draw, false, err
	}
	setting := operation_setting.GetWelcomeGiftSetting()
	if !setting.OpenAt(user.CreatedAt, GetDBTimestamp()) || operation_setting.IsPartnerGroup(user.Group) {
		return nil, false, nil
	}
	// A second account from one sign-up address gets no gift at all.
	if err = FillRegisterIPRisk([]*User{user}); err != nil || user.RegisterIPRisk {
		return nil, false, err
	}
	return nil, len(setting.DrawablePrizes(welcomeGiftVipGroup(user.Group) != "")) > 0, nil
}

// pickWelcomeGiftPrize draws by each prize's chance out of 100; roll is in
// [0, 100). A roll past every prize wins nothing. Chances that add up to more
// than 100 are scaled down to 100, so every draw then wins a prize.
func pickWelcomeGiftPrize(prizes []operation_setting.WelcomeGiftPrize, roll float64) (operation_setting.WelcomeGiftPrize, bool) {
	total := 0.0
	for _, prize := range prizes {
		total += prize.Chance()
	}
	pick := roll * max(total, 100) / 100
	for _, prize := range prizes {
		if pick < prize.Chance() {
			return prize, true
		}
		pick -= prize.Chance()
	}
	return operation_setting.WelcomeGiftPrize{}, false
}

// welcomeGiftCreditBlock returns why this draw may not win credit, or "" when
// it may: the email domain is not on the list, the IP already won credit
// recently, or the credit handed out in the last 24 hours reached the cap.
func welcomeGiftCreditBlock(user *User, ip string, now int64) (string, error) {
	setting := operation_setting.GetWelcomeGiftSetting()
	if !setting.CreditEmailAllowed(user.Email) {
		var bindings int64
		if err := DB.Model(&UserOAuthBinding{}).Where("user_id = ?", user.Id).Count(&bindings).Error; err != nil {
			return "", err
		}
		if bindings == 0 {
			return "email", nil
		}
	}
	if setting.CreditIPDays > 0 && ip != "" {
		var sameIP int64
		err := DB.Model(&WelcomeGiftDraw{}).
			Where("ip = ? AND kind = ? AND created_at >= ?", ip, operation_setting.WelcomeGiftPrizeCredit, now-int64(setting.CreditIPDays)*24*3600).
			Count(&sameIP).Error
		if err != nil {
			return "", err
		}
		if sameIP > 0 {
			return "ip", nil
		}
	}
	if setting.CreditDailyCNY > 0 {
		var handedOut float64
		err := DB.Model(&WelcomeGiftDraw{}).
			Where("kind = ? AND created_at >= ?", operation_setting.WelcomeGiftPrizeCredit, now-24*3600).
			Select("COALESCE(SUM(credit_cny), 0)").Scan(&handedOut).Error
		if err != nil {
			return "", err
		}
		if handedOut >= setting.CreditDailyCNY {
			return "daily cap", nil
		}
	}
	return "", nil
}

// DrawWelcomeGift runs a user's one draw and hands out the prize in the same
// transaction that records the draw. A draw that may not win credit draws
// among the VIP prizes alone, so it still wins one when there is one.
func DrawWelcomeGift(userId int, ip string) (*WelcomeGiftDraw, error) {
	user, err := GetUserById(userId, false)
	if err != nil {
		return nil, err
	}
	draw, eligible, err := WelcomeGiftStatus(user)
	if err != nil {
		return nil, err
	}
	if draw != nil {
		return nil, ErrWelcomeGiftDrawn
	}
	if !eligible {
		return nil, ErrWelcomeGiftUnavailable
	}
	vipGroup := welcomeGiftVipGroup(user.Group)
	prizes := operation_setting.GetWelcomeGiftSetting().DrawablePrizes(vipGroup != "")
	now := GetDBTimestamp()
	roll := welcomeGiftRoll()
	block, err := welcomeGiftCreditBlock(user, ip, now)
	if err != nil {
		return nil, err
	}
	if block != "" {
		prizes = slices.DeleteFunc(prizes, func(prize operation_setting.WelcomeGiftPrize) bool {
			return prize.Kind == operation_setting.WelcomeGiftPrizeCredit
		})
		total := 0.0
		for _, prize := range prizes {
			total += prize.Chance()
		}
		// Spread the roll over the VIP prizes only.
		roll = roll * min(total, 100) / 100
		common.SysLog(common.LogText("welcome gift for user %d drew without credit: %s", userId, block))
	}
	prize, won := pickWelcomeGiftPrize(prizes, roll)

	draw = &WelcomeGiftDraw{UserId: userId, Kind: prize.Kind, IP: ip, CreatedAt: now}
	switch {
	case !won:
		draw.Kind = operation_setting.WelcomeGiftPrizeNone
		err = DB.Create(draw).Error
	case prize.Kind == operation_setting.WelcomeGiftPrizeCredit:
		err = drawWelcomeGiftCredit(draw, prize)
	default:
		err = drawWelcomeGiftVip(draw, prize, user.Group, vipGroup)
	}
	if err != nil {
		// The unique user index turns a concurrent second draw into an error.
		if existing, findErr := getWelcomeGiftDraw(DB, userId); findErr == nil && existing != nil {
			return nil, ErrWelcomeGiftDrawn
		}
		return nil, err
	}
	return draw, nil
}

func drawWelcomeGiftCredit(draw *WelcomeGiftDraw, prize operation_setting.WelcomeGiftPrize) error {
	cny := decimal.NewFromFloat(prize.CreditCNY).Round(2)
	quota, err := testCreditQuota(cny)
	if err != nil {
		return err
	}
	draw.CreditCNY = cny.InexactFloat64()
	draw.Quota = quota
	draw.CreditExpiresAt = draw.CreatedAt + testCreditValidSeconds
	_, err = adjustUserQuota(draw.UserId, common.RoleRootUser, "add", quota, func(tx *gorm.DB, user *User) error {
		if err := tx.Create(draw).Error; err != nil {
			return err
		}
		// Recorded as test credit, so the business dashboard counts it as a
		// cost; operator 0 is the system.
		return tx.Create(&TestCredit{UserId: draw.UserId, Quota: quota, UsedQuotaAtGrant: user.UsedQuota, ExpiresAt: draw.CreditExpiresAt}).Error
	})
	if err != nil {
		return err
	}
	RecordLog(draw.UserId, LogTypeSystem, common.NewMessage("Welcome gift: {{amount}} yuan of test credit was added to your wallet", map[string]any{"amount": cny.StringFixed(2)}))
	return nil
}

func drawWelcomeGiftVip(draw *WelcomeGiftDraw, prize operation_setting.WelcomeGiftPrize, baseGroup string, vipGroup string) error {
	draw.VipDays = prize.VipDays
	draw.BaseGroup = baseGroup
	draw.VipGroup = vipGroup
	draw.VipEndTime = draw.CreatedAt + int64(prize.VipDays)*24*3600
	draw.VipStatus = welcomeGiftVipActive
	err := DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(draw).Error; err != nil {
			return err
		}
		change, err := moveMembershipGroupTx(tx, draw.UserId, baseGroup, vipGroup, true)
		if err != nil {
			return err
		}
		if change == nil {
			// The group changed since the draw began; try again from the start.
			return ErrWelcomeGiftUnavailable
		}
		return nil
	})
	if err != nil {
		return err
	}
	if err := RefreshUserGroupCache(draw.UserId); err != nil {
		common.SysError(common.LogText("failed to refresh user group cache after welcome gift: %s", err.Error()))
	}
	RecordLog(draw.UserId, LogTypeSystem, common.NewMessage("Welcome gift: your account is VIP for {{days}} days", map[string]any{"days": prize.VipDays}))
	return nil
}

// EndDueWelcomeGiftVip ends the VIP days of welcome gifts whose time is up
// and returns how many it handled. A user goes back to their standard group
// only while they are still in the gift's VIP group and neither their paid
// top-ups nor an active subscription keeps them there.
func EndDueWelcomeGiftVip(limit int) (int, error) {
	now := GetDBTimestamp()
	var draws []WelcomeGiftDraw
	if err := DB.Where("vip_status = ? AND vip_end_time <= ?", welcomeGiftVipActive, now).
		Order("vip_end_time asc, id asc").Limit(limit).Find(&draws).Error; err != nil {
		return 0, err
	}
	setting := operation_setting.GetMembershipSetting()
	for _, draw := range draws {
		var change *MembershipChange
		err := DB.Transaction(func(tx *gorm.DB) error {
			result := tx.Model(&WelcomeGiftDraw{}).Where("id = ? AND vip_status = ?", draw.Id, welcomeGiftVipActive).
				Update("vip_status", welcomeGiftVipEnded)
			if result.Error != nil || result.RowsAffected == 0 {
				return result.Error
			}
			group, err := userGroupTx(tx, draw.UserId)
			if err != nil || group != draw.VipGroup {
				return err
			}
			totals, err := paidTopUpTotals(tx, draw.UserId)
			if err != nil || qualifiesForVip(setting, totals) {
				return err
			}
			var subscriptions int64
			if err := tx.Model(&UserSubscription{}).
				Where("user_id = ? AND status = ? AND end_time > ? AND upgrade_group = ?", draw.UserId, "active", now, group).
				Count(&subscriptions).Error; err != nil || subscriptions > 0 {
				return err
			}
			change, err = moveMembershipGroupTx(tx, draw.UserId, group, draw.BaseGroup, false)
			return err
		})
		if err != nil {
			return 0, err
		}
		if change == nil {
			continue
		}
		if err := RefreshUserGroupCache(draw.UserId); err != nil {
			common.SysError(common.LogText("failed to refresh user group cache after welcome gift: %s", err.Error()))
		}
		RecordLog(draw.UserId, LogTypeSystem, common.NewMessage("Your welcome gift VIP days have ended, your account is back to the standard tier"))
	}
	return len(draws), nil
}
