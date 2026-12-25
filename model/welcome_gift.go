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
	// Cards is how many video cards a cards prize handed out.
	Cards int `json:"cards" gorm:"not null;default:0"`
	// CreditExpiresAt and CardsExpiresAt tell the winner of a credit or cards
	// prize when it expires. They are set on the draw itself only; the test
	// credit record and the card batch keep them.
	CreditExpiresAt int64 `json:"credit_expires_at,omitempty" gorm:"-"`
	CardsExpiresAt  int64 `json:"cards_expires_at,omitempty" gorm:"-"`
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
	return nil, len(setting.DrawablePrizes(welcomeGiftVipGroup(user.Group) != "", VideoCardsOpenTo(user.Id))) > 0, nil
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

// welcomeGiftPrizesFor leaves out the credit and cards prizes this draw may
// not win, and says why when it left any out. Both cost money, so neither
// goes to an email domain off the list or to an IP address that won one of
// them recently. Credit stops once the last 24 hours handed out the cap, and
// a cards prize is left out when it would take the cards of the last 24 hours
// past theirs.
func welcomeGiftPrizesFor(user *User, ip string, now int64, prizes []operation_setting.WelcomeGiftPrize) ([]operation_setting.WelcomeGiftPrize, string, error) {
	setting := operation_setting.GetWelcomeGiftSetting()
	paidKinds := []string{operation_setting.WelcomeGiftPrizeCredit, operation_setting.WelcomeGiftPrizeCards}
	withoutPaid := func(reason string) ([]operation_setting.WelcomeGiftPrize, string, error) {
		kept := slices.DeleteFunc(slices.Clone(prizes), func(prize operation_setting.WelcomeGiftPrize) bool {
			return slices.Contains(paidKinds, prize.Kind)
		})
		if len(kept) == len(prizes) {
			reason = ""
		}
		return kept, reason, nil
	}
	if !setting.CreditEmailAllowed(user.Email) {
		var bindings int64
		if err := DB.Model(&UserOAuthBinding{}).Where("user_id = ?", user.Id).Count(&bindings).Error; err != nil {
			return nil, "", err
		}
		if bindings == 0 {
			return withoutPaid("email")
		}
	}
	if setting.CreditIPDays > 0 && ip != "" {
		var sameIP int64
		err := DB.Model(&WelcomeGiftDraw{}).
			Where("ip = ? AND kind IN ? AND created_at >= ?", ip, paidKinds, now-int64(setting.CreditIPDays)*24*3600).
			Count(&sameIP).Error
		if err != nil {
			return nil, "", err
		}
		if sameIP > 0 {
			return withoutPaid("ip")
		}
	}
	var handedOut struct {
		Credit float64
		Cards  int
	}
	err := DB.Model(&WelcomeGiftDraw{}).
		Where("kind IN ? AND created_at >= ?", paidKinds, now-24*3600).
		Select("COALESCE(SUM(credit_cny), 0) AS credit, COALESCE(SUM(cards), 0) AS cards").Scan(&handedOut).Error
	if err != nil {
		return nil, "", err
	}
	kept := slices.DeleteFunc(slices.Clone(prizes), func(prize operation_setting.WelcomeGiftPrize) bool {
		switch prize.Kind {
		case operation_setting.WelcomeGiftPrizeCredit:
			return setting.CreditDailyCNY > 0 && handedOut.Credit >= setting.CreditDailyCNY
		case operation_setting.WelcomeGiftPrizeCards:
			return setting.CardDailyLimit > 0 && handedOut.Cards+prize.Cards > setting.CardDailyLimit
		}
		return false
	})
	if len(kept) == len(prizes) {
		return kept, "", nil
	}
	return kept, "daily cap", nil
}

// DrawWelcomeGift runs a user's one draw and hands out the prize in the same
// transaction that records the draw. A draw that may not win some of the
// prizes draws among the others alone, so it still wins one when there is one.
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
	now := GetDBTimestamp()
	roll := welcomeGiftRoll()
	prizes, block, err := welcomeGiftPrizesFor(user, ip, now,
		operation_setting.GetWelcomeGiftSetting().DrawablePrizes(vipGroup != "", VideoCardsOpenTo(userId)))
	if err != nil {
		return nil, err
	}
	if block != "" {
		total := 0.0
		for _, prize := range prizes {
			total += prize.Chance()
		}
		// Spread the roll over the prizes that are left.
		roll = roll * min(total, 100) / 100
		common.SysLog(common.LogText("welcome gift for user %d drew without some prizes: %s", userId, block))
	}
	prize, won := pickWelcomeGiftPrize(prizes, roll)

	draw = &WelcomeGiftDraw{UserId: userId, Kind: prize.Kind, IP: ip, CreatedAt: now}
	switch {
	case !won:
		draw.Kind = operation_setting.WelcomeGiftPrizeNone
		err = DB.Create(draw).Error
	case prize.Kind == operation_setting.WelcomeGiftPrizeCredit:
		err = drawWelcomeGiftCredit(draw, prize)
	case prize.Kind == operation_setting.WelcomeGiftPrizeCards:
		err = drawWelcomeGiftCards(draw, prize)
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
	draw.CreditExpiresAt = draw.CreatedAt + operation_setting.GetWelcomeGiftSetting().CreditValidSeconds()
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

// drawWelcomeGiftCards hands out a cards prize as gifted cards, which pay for
// videos made on the site alone.
func drawWelcomeGiftCards(draw *WelcomeGiftDraw, prize operation_setting.WelcomeGiftPrize) error {
	draw.Cards = prize.Cards
	draw.CardsExpiresAt = draw.CreatedAt + operation_setting.GetWelcomeGiftSetting().CardValidSeconds()
	err := DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(draw).Error; err != nil {
			return err
		}
		return createVideoCardBatch(tx, &VideoCardBatch{
			UserId: draw.UserId, Source: VideoCardSourceGift, WebOnly: true, Total: prize.Cards,
			Note: "welcome gift", CreatedAt: draw.CreatedAt, ExpiresAt: draw.CardsExpiresAt,
		})
	})
	if err != nil {
		return err
	}
	RecordLog(draw.UserId, LogTypeSystem, common.NewMessage("Welcome gift: {{cards}} video cards were added to your account", map[string]any{"cards": prize.Cards}))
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
