package model

import (
	"errors"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

const (
	NewUserTopupBonusGranted  = "granted"
	NewUserTopupBonusReversed = "reversed"
)

// NewUserTopupBonus is the extra credit a user got on their first paid
// top-up made soon after signing up. The unique user index keeps it to one
// per account; TradeNo ties it to the top-up, so a refund of that top-up
// takes the bonus back too.
type NewUserTopupBonus struct {
	Id          int     `json:"id"`
	UserId      int     `json:"user_id" gorm:"uniqueIndex"`
	TradeNo     string  `json:"trade_no" gorm:"type:varchar(255);index"`
	SourceQuota int     `json:"source_quota"`
	BonusQuota  int     `json:"bonus_quota"`
	Percent     float64 `json:"percent"`
	Status      string  `json:"status" gorm:"type:varchar(16)"`
	CreatedAt   int64   `json:"created_at" gorm:"bigint"`
}

func (NewUserTopupBonus) TableName() string {
	return "new_user_topup_bonuses"
}

// NewUserTopupBonusOffer is the bonus a user can still get, for the wallet.
type NewUserTopupBonusOffer struct {
	Percent     float64 `json:"percent"`
	MaxBonusUSD float64 `json:"max_bonus_usd"`
	EndsAt      int64   `json:"ends_at"`
}

// hasPaidTopUp reports whether the user has a paid order other than tradeNo: a
// top-up, or a video card pack, which counts even after a refund.
// Subscriptions bought from the wallet balance are not top-ups.
func hasPaidTopUp(tx *gorm.DB, userId int, tradeNo string) (bool, error) {
	var count int64
	err := tx.Model(&TopUp{}).
		Where("user_id = ? AND trade_no <> ? AND payment_provider <> ?", userId, tradeNo, PaymentProviderBalance).
		Where("status = ? OR (video_cards > 0 AND status IN ?)", common.TopUpStatusSuccess, []string{common.TopUpStatusRefunded, common.TopUpStatusDisputed}).
		Count(&count).Error
	return count > 0, err
}

// NewUserTopupBonusOfferFor returns the bonus the user would get on a top-up
// ordered now, or nil when none is on offer for them.
func NewUserTopupBonusOfferFor(userId int) (*NewUserTopupBonusOffer, error) {
	setting := operation_setting.GetNewUserTopupBonusSetting()
	if !setting.Enabled {
		return nil, nil
	}
	var user User
	if err := DB.Select("id", "created_at", "group").First(&user, userId).Error; err != nil {
		return nil, err
	}
	if operation_setting.IsPartnerGroup(user.Group) {
		return nil, nil
	}
	endsAt := setting.EndsAt(user.CreatedAt)
	if endsAt <= common.GetTimestamp() {
		return nil, nil
	}
	var bonuses int64
	if err := DB.Model(&NewUserTopupBonus{}).Where("user_id = ?", userId).Count(&bonuses).Error; err != nil || bonuses > 0 {
		return nil, err
	}
	paid, err := hasPaidTopUp(DB, userId, "")
	if err != nil || paid {
		return nil, err
	}
	return &NewUserTopupBonusOffer{Percent: setting.Percent, MaxBonusUSD: setting.MaxBonusUSD, EndsAt: endsAt}, nil
}

// grantNewUserTopupBonus adds the new-user bonus for a top-up being credited
// in tx, when the order was made inside the offer window and it is the user's
// first paid top-up and the user is not in a partner group. A wallet at its limit gets no bonus rather than failing
// the top-up. It returns nil when nothing is granted.
func grantNewUserTopupBonus(tx *gorm.DB, topUp *TopUp, creditedQuota int) (*NewUserTopupBonus, error) {
	setting := operation_setting.GetNewUserTopupBonusSetting()
	if !setting.Enabled || creditedQuota <= 0 {
		return nil, nil
	}
	var user User
	if err := tx.Select("id", "created_at", "group").First(&user, topUp.UserId).Error; err != nil {
		return nil, err
	}
	if operation_setting.IsPartnerGroup(user.Group) {
		return nil, nil
	}
	orderedAt := topUp.CreateTime
	if orderedAt <= 0 {
		orderedAt = common.GetTimestamp()
	}
	if orderedAt > setting.EndsAt(user.CreatedAt) {
		return nil, nil
	}
	var bonuses int64
	if err := tx.Model(&NewUserTopupBonus{}).Where("user_id = ?", topUp.UserId).Count(&bonuses).Error; err != nil || bonuses > 0 {
		return nil, err
	}
	paid, err := hasPaidTopUp(tx, topUp.UserId, topUp.TradeNo)
	if err != nil || paid {
		return nil, err
	}

	bonus := decimal.NewFromInt(int64(creditedQuota)).Mul(decimal.NewFromFloat(setting.Percent)).Div(decimal.NewFromInt(100))
	if setting.MaxBonusUSD > 0 {
		bonus = decimal.Min(bonus, decimal.NewFromFloat(setting.MaxBonusUSD).Mul(decimal.NewFromFloat(common.QuotaPerUnit)))
	}
	quota, err := common.WalletQuotaFromDecimalStrict(bonus.Floor())
	if err != nil || quota <= 0 {
		return nil, nil
	}
	if err := creditTopUpQuota(tx, topUp.UserId, quota, nil); err != nil {
		if errors.Is(err, ErrTopUpQuotaLimitExceeded) {
			common.SysError(common.LogText("new user top-up bonus for order %s skipped: wallet limit reached", topUp.TradeNo))
			return nil, nil
		}
		return nil, err
	}
	record := &NewUserTopupBonus{
		UserId:      topUp.UserId,
		TradeNo:     topUp.TradeNo,
		SourceQuota: creditedQuota,
		BonusQuota:  quota,
		Percent:     setting.Percent,
		Status:      NewUserTopupBonusGranted,
		CreatedAt:   common.GetTimestamp(),
	}
	if err := tx.Create(record).Error; err != nil {
		return nil, err
	}
	return record, nil
}

// setNewUserTopupBonusStatus moves the bonus of a top-up from one status to
// the other in tx and returns it, or nil when the top-up has none in that
// status. The caller moves the quota.
func setNewUserTopupBonusStatus(tx *gorm.DB, tradeNo string, from string, to string) (*NewUserTopupBonus, error) {
	var bonuses []NewUserTopupBonus
	if err := tx.Where("trade_no = ? AND status = ?", tradeNo, from).Limit(1).Find(&bonuses).Error; err != nil || len(bonuses) == 0 {
		return nil, err
	}
	bonus := &bonuses[0]
	result := tx.Model(&NewUserTopupBonus{}).Where("id = ? AND status = ?", bonus.Id, from).Update("status", to)
	if result.Error != nil || result.RowsAffected == 0 {
		return nil, result.Error
	}
	bonus.Status = to
	return bonus, nil
}

// reverseNewUserTopupBonus takes back the bonus of a refunded or disputed
// top-up in tx. Like the top-up itself, the deduction is unconditional.
func reverseNewUserTopupBonus(tx *gorm.DB, tradeNo string) (*NewUserTopupBonus, error) {
	bonus, err := setNewUserTopupBonusStatus(tx, tradeNo, NewUserTopupBonusGranted, NewUserTopupBonusReversed)
	if err != nil || bonus == nil {
		return nil, err
	}
	result := tx.Model(&User{}).Where("id = ?", bonus.UserId).Update("quota", gorm.Expr("quota - ?", bonus.BonusQuota))
	if result.Error != nil {
		return nil, result.Error
	}
	return bonus, nil
}

// restoreNewUserTopupBonus gives a reversed bonus back when its top-up is
// restored after a dispute closed in the user's favour.
func restoreNewUserTopupBonus(tx *gorm.DB, tradeNo string) (*NewUserTopupBonus, error) {
	bonus, err := setNewUserTopupBonusStatus(tx, tradeNo, NewUserTopupBonusReversed, NewUserTopupBonusGranted)
	if err != nil || bonus == nil {
		return nil, err
	}
	if err := creditTopUpQuota(tx, bonus.UserId, bonus.BonusQuota, nil); err != nil {
		return nil, err
	}
	return bonus, nil
}

// announceNewUserTopupBonus updates the cached balance and writes the
// wallet log line once the transaction that moved a bonus has committed.
func announceNewUserTopupBonus(bonus *NewUserTopupBonus, callerIp string, paymentMethod string, provider string) {
	if bonus == nil {
		return
	}
	quota := logger.FormatQuota(bonus.BonusQuota)
	if bonus.Status == NewUserTopupBonusReversed {
		if err := cacheDecrUserQuota(bonus.UserId, int64(bonus.BonusQuota)); err != nil {
			common.SysLog(common.LogText("failed to sync %s debit to user quota cache: %s", common.LogText("new user bonus reversal"), err.Error()))
		}
		RecordTopupLog(bonus.UserId, common.NewMessage("New-user top-up bonus taken back with its refunded payment: {{quota}}", map[string]any{"quota": quota}), callerIp, paymentMethod, provider)
		return
	}
	syncCreditUserQuotaCache(bonus.UserId, bonus.BonusQuota, common.LogText("new user top-up bonus"))
	RecordTopupLog(bonus.UserId, common.NewMessage("New-user top-up bonus added: {{quota}} ({{percent}}%)", map[string]any{"quota": quota, "percent": bonus.Percent}), callerIp, paymentMethod, provider)
}

// withholdAffRebateForNewUserBonus drops, in tx, the inviter's rebate on a
// top-up that got the new-user bonus when the two are set to be one or the
// other. It returns the rebate still owed, nil when it was dropped.
func withholdAffRebateForNewUserBonus(tx *gorm.DB, bonus *NewUserTopupBonus, rebate *AffRebate) (*AffRebate, error) {
	if bonus == nil || rebate == nil || !operation_setting.GetNewUserTopupBonusSetting().ExclusiveWithAffRebate {
		return rebate, nil
	}
	if err := tx.Delete(&AffRebate{}, rebate.Id).Error; err != nil {
		return nil, err
	}
	return nil, nil
}
