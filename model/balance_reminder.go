package model

import (
	"github.com/QuantumNous/new-api/common"

	"gorm.io/gorm/clause"
)

// BalanceReminder marks a user as already told that their balance is low. The
// row is removed once the balance is back at the reminder amount, so a user is
// told once each time it runs low.
type BalanceReminder struct {
	UserId     int   `json:"user_id" gorm:"primaryKey;autoIncrement:false"`
	RemindedAt int64 `json:"reminded_at" gorm:"bigint"`
}

// ClaimBalanceReminder reports whether the user is still to be told that their
// balance is low, and marks them as told. Of several requests finishing at
// once only one gets true. Users who never paid are not reminded and stay
// unmarked.
func ClaimBalanceReminder(userId int) (bool, error) {
	var reminded int64
	if err := DB.Model(&BalanceReminder{}).Where("user_id = ?", userId).Count(&reminded).Error; err != nil || reminded > 0 {
		return false, err
	}
	payments, _, err := PaidTopUpHistory(userId)
	if err != nil || payments == 0 {
		return false, err
	}
	result := DB.Clauses(clause.OnConflict{DoNothing: true}).
		Create(&BalanceReminder{UserId: userId, RemindedAt: common.GetTimestamp()})
	return result.RowsAffected == 1, result.Error
}

// ClearBalanceReminder lets the user be reminded again.
func ClearBalanceReminder(userId int) error {
	return DB.Where("user_id = ?", userId).Delete(&BalanceReminder{}).Error
}
