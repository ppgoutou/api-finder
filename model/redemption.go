package model

import (
	"errors"
	"strconv"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type Redemption struct {
	Id           int            `json:"id"`
	UserId       int            `json:"user_id"`
	Key          string         `json:"key" gorm:"type:char(32);uniqueIndex"`
	Status       int            `json:"status" gorm:"default:1"`
	Name         string         `json:"name" gorm:"index"`
	Quota        int            `json:"quota" gorm:"default:100"`
	CreatedTime  int64          `json:"created_time" gorm:"bigint"`
	RedeemedTime int64          `json:"redeemed_time" gorm:"bigint"`
	Count        int            `json:"count" gorm:"-:all"` // only for api request
	UsedUserId   int            `json:"used_user_id"`
	UsedUsername string         `json:"used_username" gorm:"-:all"` // only filled in lists
	DeletedAt    gorm.DeletedAt `gorm:"index"`
	ExpiredTime  int64          `json:"expired_time" gorm:"bigint"` // 过期时间，0 表示不过期
	// VideoCards above 0 makes the code hand over that many video cards. Quota
	// is then the pack's price and is never credited to the wallet.
	VideoCards int `json:"video_cards" gorm:"not null;default:0"`
}

// Redeemed is what a redemption code brought: wallet quota, or video cards when
// VideoCards is above 0, and Quota is then only what the cards cost.
type Redeemed struct {
	Quota      int
	VideoCards int
}

// attachRedeemers names the users who redeemed the listed codes. Deleted users
// keep their name, so the row still says who used the code.
func attachRedeemers(redemptions []*Redemption) error {
	ids := make([]int, 0, len(redemptions))
	for _, redemption := range redemptions {
		if redemption.UsedUserId > 0 {
			ids = append(ids, redemption.UsedUserId)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	var users []User
	if err := DB.Unscoped().Select("id", "username").Where("id IN ?", ids).Find(&users).Error; err != nil {
		return err
	}
	names := make(map[int]string, len(users))
	for _, user := range users {
		names[user.Id] = user.Username
	}
	for _, redemption := range redemptions {
		redemption.UsedUsername = names[redemption.UsedUserId]
	}
	return nil
}

func GetAllRedemptions(startIdx int, num int) (redemptions []*Redemption, total int64, err error) {
	// 开始事务
	tx := DB.Begin()
	if tx.Error != nil {
		return nil, 0, tx.Error
	}
	defer func() {
		if r := recover(); r != nil {
			tx.Rollback()
		}
	}()

	// 获取总数
	err = tx.Model(&Redemption{}).Count(&total).Error
	if err != nil {
		tx.Rollback()
		return nil, 0, err
	}

	// 获取分页数据
	err = tx.Order("redeemed_time desc, id desc").Limit(num).Offset(startIdx).Find(&redemptions).Error
	if err != nil {
		tx.Rollback()
		return nil, 0, err
	}

	// 提交事务
	if err = tx.Commit().Error; err != nil {
		return nil, 0, err
	}

	return redemptions, total, attachRedeemers(redemptions)
}

func SearchRedemptions(keyword string, status string, startIdx int, num int) (redemptions []*Redemption, total int64, err error) {
	tx := DB.Begin()
	if tx.Error != nil {
		return nil, 0, tx.Error
	}
	defer func() {
		if r := recover(); r != nil {
			tx.Rollback()
		}
	}()

	query := tx.Model(&Redemption{})

	if keyword != "" {
		// A code, its name, or the user who redeemed it. Codes match from the
		// start so the unique index can be used.
		match := DB.Where("name LIKE ?", keyword+"%").
			Or(clause.Like{Column: clause.Column{Name: "key"}, Value: keyword + "%"}).
			Or("used_user_id IN (?)", DB.Unscoped().Model(&User{}).Select("id").
				Where("username LIKE ? OR email = ?", keyword+"%", keyword))
		if id, err := strconv.Atoi(keyword); err == nil {
			match = match.Or("id = ? OR used_user_id = ?", id, id)
		}
		query = query.Where(match)
	}

	if status != "" {
		now := common.GetTimestamp()
		switch status {
		case "expired":
			query = query.Where(
				"status = ? AND expired_time != 0 AND expired_time < ?",
				common.RedemptionCodeStatusEnabled,
				now,
			)
		case strconv.Itoa(common.RedemptionCodeStatusEnabled):
			query = query.Where(
				"status = ? AND (expired_time = 0 OR expired_time >= ?)",
				common.RedemptionCodeStatusEnabled,
				now,
			)
		case strconv.Itoa(common.RedemptionCodeStatusDisabled):
			query = query.Where("status = ?", common.RedemptionCodeStatusDisabled)
		case strconv.Itoa(common.RedemptionCodeStatusUsed):
			query = query.Where("status = ?", common.RedemptionCodeStatusUsed)
		}
	}

	// Get total count
	err = query.Count(&total).Error
	if err != nil {
		tx.Rollback()
		return nil, 0, err
	}

	// Get paginated data
	err = query.Order("redeemed_time desc, id desc").Limit(num).Offset(startIdx).Find(&redemptions).Error
	if err != nil {
		tx.Rollback()
		return nil, 0, err
	}

	if err = tx.Commit().Error; err != nil {
		return nil, 0, err
	}

	return redemptions, total, attachRedeemers(redemptions)
}

func GetRedemptionById(id int) (*Redemption, error) {
	if id == 0 {
		return nil, common.NewMessage("ID is empty")
	}
	redemption := Redemption{Id: id}
	var err error = nil
	err = DB.First(&redemption, "id = ?", id).Error
	return &redemption, err
}

// Redeem gives userId what a redemption code is for. callerIp is the redeeming
// client's IP, recorded with the top-up audit info.
//
// A video card code gives cards only: no balance, VIP progress or invitation
// rebate, as when a pack is paid for online.
func Redeem(key string, userId int, callerIp string) (redeemed Redeemed, err error) {
	if key == "" {
		return Redeemed{}, errors.New("redemption code not provided")
	}
	if userId == 0 {
		return Redeemed{}, errors.New("invalid user id")
	}
	redemption := &Redemption{}

	keyCol := "`key`"
	if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
		keyCol = `"key"`
	}
	common.RandomSleep()
	var rebate *AffRebate
	var membership *MembershipChange
	err = DB.Transaction(func(tx *gorm.DB) error {
		err := lockForUpdate(tx).Where(keyCol+" = ?", key).First(redemption).Error
		if err != nil {
			return errors.New("invalid redemption code")
		}
		if redemption.Status != common.RedemptionCodeStatusEnabled {
			return errors.New("redemption code already used")
		}
		if redemption.ExpiredTime != 0 && redemption.ExpiredTime < common.GetTimestamp() {
			return errors.New("redemption code expired")
		}
		// Cards of an account outside the card pool would be out of its sight,
		// so the code stays unused.
		if redemption.VideoCards > 0 && !operation_setting.GetVideoCardSetting().OpenTo(userId) {
			return errors.New("video cards are not open to this account")
		}
		// Compare-and-swap on status: only the transaction that flips
		// enabled -> used may credit quota, so a concurrent redeem of the
		// same code loses here even without a row lock (e.g. on SQLite).
		result := tx.Model(&Redemption{}).
			Where("id = ? AND status = ?", redemption.Id, common.RedemptionCodeStatusEnabled).
			Updates(map[string]any{
				"redeemed_time": common.GetTimestamp(),
				"status":        common.RedemptionCodeStatusUsed,
				"used_user_id":  userId,
			})
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return errors.New("redemption code already used")
		}
		if redemption.VideoCards > 0 {
			return grantRedeemedVideoCards(tx, userId, redemption)
		}
		if err := creditTopUpQuota(tx, userId, redemption.Quota, nil); err != nil {
			return err
		}
		if membership, err = upgradeMembershipTx(tx, userId); err != nil {
			return err
		}
		var rebateErr error
		rebate, rebateErr = creditAffRebate(tx, userId, AffRebateSourceRedemption, strconv.Itoa(redemption.Id), redemption.Quota)
		return rebateErr
	})
	if err != nil {
		common.SysError(common.LogText("redemption failed: %s", err.Error()))
		return Redeemed{}, ErrRedeemFailed
	}
	if redemption.VideoCards > 0 {
		RecordTopupLog(userId, common.NewMessage("Got {{cards}} video cards with a redemption code, code ID {{id}}", map[string]any{"cards": redemption.VideoCards, "id": redemption.Id}), callerIp, PaymentMethodRedemption, "")
		notifyPaymentReceived(userId, redemption.Quota)
		return Redeemed{Quota: redemption.Quota, VideoCards: redemption.VideoCards}, nil
	}
	syncCreditUserQuotaCache(userId, redemption.Quota, common.LogText("redemption"))
	RecordTopupLog(userId, common.NewMessage("Topped up {{quota}} with a redemption code, code ID {{id}}", map[string]any{"quota": logger.FormatQuota(redemption.Quota), "id": redemption.Id}), callerIp, PaymentMethodRedemption, "")
	recordAffRebateLog(rebate)
	announceMembershipChange(membership)
	notifyPaymentReceived(userId, redemption.Quota)
	return Redeemed{Quota: redemption.Quota}, nil
}

// grantRedeemedVideoCards hands over the cards of a code. They last as long as
// bought ones, counted from now.
func grantRedeemedVideoCards(tx *gorm.DB, userId int, redemption *Redemption) error {
	now := common.GetTimestamp()
	return createVideoCardBatch(tx, &VideoCardBatch{
		UserId: userId, Source: VideoCardSourcePurchase, Total: redemption.VideoCards, PaidQuota: redemption.Quota, CreatedAt: now,
		ExpiresAt: now + int64(operation_setting.GetVideoCardSetting().ValidDays(false))*24*3600,
	})
}

func (redemption *Redemption) Insert() error {
	if redemption.VideoCards < 0 || redemption.VideoCards > operation_setting.MaxVideoCardPackCards {
		return ErrVideoCardInvalid
	}
	if redemption.Quota <= 0 {
		return errors.New("redemption quota must be positive")
	}
	if err := common.ValidateWalletQuota(redemption.Quota); err != nil {
		return err
	}
	var err error
	err = DB.Create(redemption).Error
	return err
}

func (redemption *Redemption) SelectUpdate() error {
	// This can update zero values
	return DB.Model(redemption).Select("redeemed_time", "status").Updates(redemption).Error
}

// Update Make sure your token's fields is completed, because this will update non-zero values
func (redemption *Redemption) Update() error {
	if redemption.Quota <= 0 {
		return errors.New("redemption quota must be positive")
	}
	if err := common.ValidateWalletQuota(redemption.Quota); err != nil {
		return err
	}
	var err error
	err = DB.Model(redemption).Select("name", "status", "quota", "redeemed_time", "expired_time").Updates(redemption).Error
	return err
}

func (redemption *Redemption) Delete() error {
	var err error
	err = DB.Delete(redemption).Error
	return err
}

func DeleteRedemptionById(id int) (err error) {
	if id == 0 {
		return common.NewMessage("ID is empty")
	}
	redemption := Redemption{Id: id}
	err = DB.Where(redemption).First(&redemption).Error
	if err != nil {
		return err
	}
	return redemption.Delete()
}

func DeleteInvalidRedemptions() (int64, error) {
	now := common.GetTimestamp()
	result := DB.Where("status IN ? OR (status = ? AND expired_time != 0 AND expired_time < ?)", []int{common.RedemptionCodeStatusUsed, common.RedemptionCodeStatusDisabled}, common.RedemptionCodeStatusEnabled, now).Delete(&Redemption{})
	return result.RowsAffected, result.Error
}

// BatchDeleteRedemptions soft-deletes the selected codes in one statement.
func BatchDeleteRedemptions(ids []int) (int64, error) {
	if len(ids) == 0 || len(ids) > 1000 {
		return 0, errors.New("select between 1 and 1000 redemption codes")
	}
	for _, id := range ids {
		if id <= 0 {
			return 0, errors.New("redemption IDs must be positive")
		}
	}
	result := DB.Where("id IN ?", ids).Delete(&Redemption{})
	return result.RowsAffected, result.Error
}
