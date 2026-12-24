package model

import (
	"errors"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

var (
	ErrVideoCardInvalid         = errors.New("invalid video card request")
	ErrVideoCardsInsufficient   = errors.New("not enough video cards")
	ErrVideoCardPackUnavailable = errors.New("this video card pack is not on offer")
)

const (
	// VideoCardSourcePurchase is a pack bought with a payment. Batches from
	// the time packs were paid from the wallet have the source "exchange".
	VideoCardSourcePurchase = "purchase"
	VideoCardSourceGift     = "gift"
	VideoCardSourceAdmin    = "admin"

	VideoCardLogGrant   = "grant"
	VideoCardLogConsume = "consume"
	VideoCardLogRefund  = "refund"
	VideoCardLogDeduct  = "deduct"

	// videoCardRefundGraceSeconds is how long cards returned to a batch that
	// has expired in the meantime stay usable.
	videoCardRefundGraceSeconds = 24 * 3600
)

// VideoCardBatch is cards a user got at one time; they expire together.
// WebOnly cards pay for videos made on the site, never for API requests.
// Bonus is how many of Total came on top of a bought pack, and PaidQuota is the
// pack's price in wallet quota, which all of the batch's cards share.
type VideoCardBatch struct {
	Id         int    `json:"id"`
	UserId     int    `json:"user_id" gorm:"not null;default:0;index:idx_video_card_batch_user,priority:1"`
	Source     string `json:"source" gorm:"type:varchar(16);not null;default:''"`
	WebOnly    bool   `json:"web_only"`
	Total      int    `json:"total" gorm:"not null;default:0"`
	Bonus      int    `json:"bonus" gorm:"not null;default:0"`
	Remaining  int    `json:"remaining" gorm:"not null;default:0"`
	PaidQuota  int    `json:"-" gorm:"not null;default:0"`
	ExpiresAt  int64  `json:"expires_at" gorm:"bigint;not null;default:0;index:idx_video_card_batch_user,priority:2"`
	OperatorId int    `json:"-" gorm:"not null;default:0"`
	Note       string `json:"note" gorm:"type:varchar(255);not null;default:''"`
	CreatedAt  int64  `json:"created_at" gorm:"bigint"`
}

// VideoCardLog is one movement of cards in or out of a batch. Ref is the
// public id of the task a consumption paid for; Refunded marks a consumption
// whose cards went back, which is what keeps a refund to once. PaidQuota is
// the part of the batch's price a movement's cards stand for, 0 for free ones.
// SupplyQuota is what the supplier charges for the task, on the task's first
// row alone; it stays null while the cost is not known. Both are kept from the
// owner of the cards.
type VideoCardLog struct {
	Id         int    `json:"id"`
	UserId     int    `json:"user_id" gorm:"not null;default:0;index:idx_video_card_log_user,priority:1"`
	BatchId    int    `json:"batch_id" gorm:"not null;default:0"`
	Kind       string `json:"kind" gorm:"type:varchar(16);not null;default:''"`
	Cards      int    `json:"cards" gorm:"not null;default:0"`
	Ref        string `json:"ref" gorm:"type:varchar(64);not null;default:'';index"`
	ModelName  string `json:"model_name" gorm:"type:varchar(128);not null;default:''"`
	Resolution string `json:"resolution" gorm:"type:varchar(32);not null;default:''"`
	Refunded   bool   `json:"refunded"`
	CreatedAt  int64  `json:"created_at" gorm:"bigint;index:idx_video_card_log_user,priority:2"`

	PaidQuota   int64  `json:"-" gorm:"bigint;not null;default:0"`
	SupplyQuota *int64 `json:"-" gorm:"bigint"`
}

// VideoCardUse describes the request a consumption pays for.
type VideoCardUse struct {
	UserId     int
	Cards      int
	WebRequest bool
	Ref        string
	ModelName  string
	Resolution string
}

func createVideoCardBatch(tx *gorm.DB, batch *VideoCardBatch) error {
	if batch.UserId <= 0 || batch.Total <= 0 || batch.Total > operation_setting.MaxVideoCardPackCards || batch.ExpiresAt <= batch.CreatedAt {
		return ErrVideoCardInvalid
	}
	batch.Remaining = batch.Total
	if err := tx.Create(batch).Error; err != nil {
		return err
	}
	return tx.Create(&VideoCardLog{UserId: batch.UserId, BatchId: batch.Id, Kind: VideoCardLogGrant, Cards: batch.Total, CreatedAt: batch.CreatedAt}).Error
}

// GrantVideoCards hands a user cards for free: a gift lasts the gift period
// and pays only for videos made on the site unless webOnly is false.
func GrantVideoCards(userId int, cards int, webOnly bool, operatorId int, note string) (*VideoCardBatch, error) {
	now := common.GetTimestamp()
	source := VideoCardSourceGift
	if operatorId > 0 {
		source = VideoCardSourceAdmin
	}
	batch := &VideoCardBatch{
		UserId: userId, Source: source, WebOnly: webOnly, Total: cards, OperatorId: operatorId, Note: note, CreatedAt: now,
		ExpiresAt: now + int64(operation_setting.GetVideoCardSetting().ValidDays(webOnly))*24*3600,
	}
	err := DB.Transaction(func(tx *gorm.DB) error {
		var user User
		if err := tx.Select("id").First(&user, userId).Error; err != nil {
			return err
		}
		return createVideoCardBatch(tx, batch)
	})
	if err != nil {
		return nil, err
	}
	return batch, nil
}

// VideoCardPackQuota returns a pack's price as wallet quota.
func VideoCardPackQuota(pack operation_setting.VideoCardPack) (int, error) {
	quota, err := common.WalletQuotaFromDecimalStrict(pack.USD().Mul(decimal.NewFromFloat(common.QuotaPerUnit)))
	if err != nil || quota <= 0 {
		return 0, ErrVideoCardPackUnavailable
	}
	return quota, nil
}

// paidFor is the part of the batch's price that some of its cards stand for.
func (b VideoCardBatch) paidFor(cards int) int64 {
	if b.Total <= 0 {
		return 0
	}
	return decimal.NewFromInt(int64(b.PaidQuota)).Mul(decimal.NewFromInt(int64(cards))).
		Div(decimal.NewFromInt(int64(b.Total))).Round(0).IntPart()
}

// takeFromVideoCardBatch removes cards from one batch and records the movement.
func takeFromVideoCardBatch(tx *gorm.DB, batch VideoCardBatch, log VideoCardLog) error {
	result := tx.Model(&VideoCardBatch{}).Where("id = ? AND remaining >= ?", batch.Id, log.Cards).
		Update("remaining", gorm.Expr("remaining - ?", log.Cards))
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected != 1 {
		// Another request took these cards first.
		return ErrVideoCardsInsufficient
	}
	log.UserId, log.BatchId, log.PaidQuota = batch.UserId, batch.Id, batch.paidFor(log.Cards)
	return tx.Create(&log).Error
}

// spendVideoCards removes a request's cards from the user's live batches, the
// one that expires first before the others.
func spendVideoCards(tx *gorm.DB, use VideoCardUse, now int64) error {
	query := lockForUpdate(tx).Where("user_id = ? AND remaining > 0 AND expires_at > ?", use.UserId, now)
	if !use.WebRequest {
		query = query.Where("web_only = ?", false)
	}
	var batches []VideoCardBatch
	if err := query.Order("expires_at asc, web_only desc, id asc").Find(&batches).Error; err != nil {
		return err
	}
	left := use.Cards
	for _, batch := range batches {
		if left == 0 {
			break
		}
		take := min(left, batch.Remaining)
		if err := takeFromVideoCardBatch(tx, batch, VideoCardLog{Kind: VideoCardLogConsume, Cards: take, Ref: use.Ref,
			ModelName: use.ModelName, Resolution: use.Resolution, CreatedAt: now}); err != nil {
			return err
		}
		left -= take
	}
	if left > 0 {
		return ErrVideoCardsInsufficient
	}
	return nil
}

// ConsumeVideoCards pays for one task with the user's cards, all of them or
// none. Ref must be the task's public id: RefundVideoCards finds them by it.
func ConsumeVideoCards(use VideoCardUse) error {
	if use.UserId <= 0 || use.Cards <= 0 || use.Ref == "" {
		return ErrVideoCardInvalid
	}
	now := common.GetTimestamp()
	return DB.Transaction(func(tx *gorm.DB) error {
		return spendVideoCards(tx, use, now)
	})
}

// VideoCardTake is how many cards to take back from one of a user's batches.
type VideoCardTake struct {
	BatchId int `json:"batch_id"`
	Cards   int `json:"cards"`
}

// DeductVideoCards takes cards back from the named batches of a user, all of
// them or none: a batch that no longer holds that many refuses the whole.
func DeductVideoCards(userId int, takes []VideoCardTake) error {
	if userId <= 0 || len(takes) == 0 {
		return ErrVideoCardInvalid
	}
	ids := make([]int, 0, len(takes))
	for _, take := range takes {
		if take.Cards <= 0 {
			return ErrVideoCardInvalid
		}
		ids = append(ids, take.BatchId)
	}
	now := common.GetTimestamp()
	return DB.Transaction(func(tx *gorm.DB) error {
		// Locked in the order spending locks them, so that neither waits for
		// the other in a circle.
		var batches []VideoCardBatch
		if err := lockForUpdate(tx).Where("user_id = ? AND remaining > 0 AND expires_at > ? AND id IN ?", userId, now, ids).
			Order("expires_at asc, web_only desc, id asc").Find(&batches).Error; err != nil {
			return err
		}
		held := make(map[int]VideoCardBatch, len(batches))
		for _, batch := range batches {
			held[batch.Id] = batch
		}
		for _, take := range takes {
			batch, ok := held[take.BatchId]
			if !ok {
				return ErrVideoCardsInsufficient
			}
			if err := takeFromVideoCardBatch(tx, batch, VideoCardLog{Kind: VideoCardLogDeduct, Cards: take.Cards, CreatedAt: now}); err != nil {
				return err
			}
		}
		return nil
	})
}

// RefundVideoCards gives back the cards a task consumed and returns how many.
// A task's cards go back once: a second call returns 0. Cards of a batch that
// has expired since return as a new batch that lasts one more day.
func RefundVideoCards(ref string) (int, error) {
	if ref == "" {
		return 0, ErrVideoCardInvalid
	}
	now := common.GetTimestamp()
	refunded := 0
	err := DB.Transaction(func(tx *gorm.DB) error {
		refunded = 0
		var uses []VideoCardLog
		if err := lockForUpdate(tx).Where("ref = ? AND kind = ? AND refunded = ?", ref, VideoCardLogConsume, false).Find(&uses).Error; err != nil {
			return err
		}
		for _, use := range uses {
			claimed := tx.Model(&VideoCardLog{}).Where("id = ? AND refunded = ?", use.Id, false).Update("refunded", true)
			if claimed.Error != nil {
				return claimed.Error
			}
			if claimed.RowsAffected != 1 {
				continue
			}
			var batch VideoCardBatch
			if err := lockForUpdate(tx).First(&batch, use.BatchId).Error; err != nil {
				return err
			}
			if batch.ExpiresAt > now {
				if err := tx.Model(&VideoCardBatch{}).Where("id = ?", batch.Id).Update("remaining", gorm.Expr("remaining + ?", use.Cards)).Error; err != nil {
					return err
				}
			} else {
				batch = VideoCardBatch{UserId: batch.UserId, Source: batch.Source, WebOnly: batch.WebOnly, Total: use.Cards,
					PaidQuota: int(use.PaidQuota), Remaining: use.Cards, ExpiresAt: now + videoCardRefundGraceSeconds, CreatedAt: now}
				if err := tx.Create(&batch).Error; err != nil {
					return err
				}
			}
			log := &VideoCardLog{UserId: use.UserId, BatchId: batch.Id, Kind: VideoCardLogRefund, Cards: use.Cards, Ref: ref,
				ModelName: use.ModelName, Resolution: use.Resolution, CreatedAt: now, PaidQuota: use.PaidQuota}
			if err := tx.Create(log).Error; err != nil {
				return err
			}
			refunded += use.Cards
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return refunded, nil
}

// GetVideoCardBatches returns the user's batches that still hold usable
// cards, the one that expires first at the top.
func GetVideoCardBatches(userId int) ([]VideoCardBatch, error) {
	var batches []VideoCardBatch
	err := DB.Where("user_id = ? AND remaining > 0 AND expires_at > ?", userId, common.GetTimestamp()).
		Order("expires_at asc, id asc").Find(&batches).Error
	return batches, err
}

// CountVideoCards returns how many cards the user can spend now: on a site
// request every live card, on an API request those that are not web-only.
func CountVideoCards(userId int, webRequest bool) (int, error) {
	query := DB.Model(&VideoCardBatch{}).Where("user_id = ? AND remaining > 0 AND expires_at > ?", userId, common.GetTimestamp())
	if !webRequest {
		query = query.Where("web_only = ?", false)
	}
	var total int64
	err := query.Select("COALESCE(SUM(remaining), 0)").Scan(&total).Error
	return int(total), err
}

// GetVideoCardLogs returns a page of the user's card movements, newest first.
func GetVideoCardLogs(userId int, startIdx int, num int) ([]VideoCardLog, int64, error) {
	var total int64
	query := DB.Model(&VideoCardLog{}).Where("user_id = ?", userId)
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	var logs []VideoCardLog
	err := query.Order("id desc").Limit(num).Offset(startIdx).Find(&logs).Error
	return logs, total, err
}

// RecordVideoCardSupply keeps what the supplier charges for the task that ref
// names, nil when it is not known, and returns the price its cards were bought
// for.
func RecordVideoCardSupply(ref string, supply *int64) (paid int64, err error) {
	if ref == "" {
		return 0, ErrVideoCardInvalid
	}
	err = DB.Transaction(func(tx *gorm.DB) error {
		paid = 0
		var uses []VideoCardLog
		if err := lockForUpdate(tx).Where("ref = ? AND kind = ?", ref, VideoCardLogConsume).Order("id asc").Find(&uses).Error; err != nil {
			return err
		}
		for i, use := range uses {
			paid += use.PaidQuota
			if supply == nil {
				continue
			}
			share := int64(0)
			if i == 0 {
				share = *supply
			}
			if err := tx.Model(&VideoCardLog{}).Where("id = ?", use.Id).Update("supply_quota", share).Error; err != nil {
				return err
			}
		}
		return nil
	})
	return paid, err
}

// VideoCardCostStat is what one model cost at one resolution for the videos
// cards paid for. CostedCards are the cards of the tasks whose supply cost is
// known, the ones SupplyQuota covers.
type VideoCardCostStat struct {
	ModelName   string `json:"model_name"`
	Resolution  string `json:"resolution"`
	Tasks       int64  `json:"tasks"`
	Cards       int64  `json:"cards"`
	PaidQuota   int64  `json:"paid_quota"`
	CostedCards int64  `json:"costed_cards"`
	SupplyQuota int64  `json:"supply_quota"`
}

// GetVideoCardCostStats adds up the card payments made since a time, by model
// and resolution. Tasks whose cards went back cost nothing and are left out.
func GetVideoCardCostStats(since int64) ([]VideoCardCostStat, error) {
	stats := []VideoCardCostStat{}
	err := DB.Model(&VideoCardLog{}).
		Select("model_name, resolution, COUNT(DISTINCT ref) AS tasks, COALESCE(SUM(cards), 0) AS cards, "+
			"COALESCE(SUM(paid_quota), 0) AS paid_quota, "+
			"COALESCE(SUM(CASE WHEN supply_quota IS NOT NULL THEN cards ELSE 0 END), 0) AS costed_cards, "+
			"COALESCE(SUM(supply_quota), 0) AS supply_quota").
		Where("kind = ? AND refunded = ? AND created_at >= ?", VideoCardLogConsume, false, since).
		Group("model_name, resolution").
		Order("model_name, resolution").
		Scan(&stats).Error
	return stats, err
}
