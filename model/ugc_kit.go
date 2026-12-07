package model

import (
	"errors"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

// UgcKitUnlock is one user's progress through the AI UGC video kit, which
// opens after they verify a post from our X account and follow it.
type UgcKitUnlock struct {
	Id     int `json:"id" gorm:"primaryKey;autoIncrement"`
	UserId int `json:"user_id" gorm:"not null;uniqueIndex:idx_ugc_kit_user"`
	// PostUrl is the verified post, canonical x.com link.
	PostUrl         string `json:"post_url" gorm:"type:varchar(255)"`
	ProfileOpenedAt int64  `json:"profile_opened_at" gorm:"bigint"`
	FollowedAt      int64  `json:"followed_at" gorm:"bigint"`
	OpenedAt        int64  `json:"opened_at" gorm:"bigint"`
	// Done is a JSON array of guide step ids the user checked off.
	Done      string `json:"done" gorm:"type:text"`
	CreatedAt int64  `json:"created_at" gorm:"bigint"`
	UpdatedAt int64  `json:"updated_at" gorm:"bigint"`
}

func (UgcKitUnlock) TableName() string {
	return "ugc_kit_unlocks"
}

// GetUgcKitUnlock returns the user's progress, or an empty record for a user
// who has not started.
func GetUgcKitUnlock(userId int) (*UgcKitUnlock, error) {
	unlock := &UgcKitUnlock{}
	err := DB.Where("user_id = ?", userId).First(unlock).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return &UgcKitUnlock{UserId: userId}, nil
	}
	if err != nil {
		return nil, err
	}
	return unlock, nil
}

// Save inserts the record the first time and updates it afterwards.
func (u *UgcKitUnlock) Save() error {
	now := common.GetTimestamp()
	u.UpdatedAt = now
	if u.Id == 0 {
		u.CreatedAt = now
		return DB.Create(u).Error
	}
	return DB.Save(u).Error
}
