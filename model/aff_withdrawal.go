package model

import (
	"errors"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"

	"gorm.io/gorm"
)

const (
	AffWithdrawalStatusPending  = "pending"
	AffWithdrawalStatusPaid     = "paid"
	AffWithdrawalStatusRejected = "rejected"
)

// AffWithdrawalMethods are the payout methods an inviter may choose.
var AffWithdrawalMethods = []string{"alipay", "wechat", "usdt_trc20", "paypal"}

const (
	affWithdrawalAccountMaxLen = 128
	affWithdrawalNameMaxLen    = 64
	affWithdrawalNoteMaxLen    = 255
)

// AffWithdrawal is one cash withdrawal of commission balance (aff_quota).
// The quota leaves aff_quota when it is requested; an administrator pays it
// by hand and marks it paid, or rejects it and the quota goes back.
type AffWithdrawal struct {
	Id          int    `json:"id"`
	UserId      int    `json:"user_id" gorm:"index"`
	Quota       int    `json:"quota"`
	Method      string `json:"method" gorm:"type:varchar(32)"`
	Account     string `json:"account" gorm:"type:varchar(128)"`
	AccountName string `json:"account_name" gorm:"type:varchar(64)"`
	Status      string `json:"status" gorm:"type:varchar(16);index"`
	AdminNote   string `json:"admin_note" gorm:"type:varchar(255)"`
	CreatedAt   int64  `json:"created_at" gorm:"autoCreateTime"`
	ProcessedAt int64  `json:"processed_at" gorm:"default:0"`
}

// AffWithdrawalRequest is what an inviter submits to withdraw cash.
type AffWithdrawalRequest struct {
	Quota       int    `json:"quota"`
	Method      string `json:"method"`
	Account     string `json:"account"`
	AccountName string `json:"account_name"`
}

// CreateAffWithdrawal takes the requested quota out of the user's commission
// balance and records a pending withdrawal for an administrator to pay.
func CreateAffWithdrawal(userId int, req AffWithdrawalRequest) (*AffWithdrawal, error) {
	if !common.AffWithdrawEnabled {
		return nil, common.NewMessage("Cash withdrawal is not open")
	}
	minQuota := max(common.AffWithdrawMinQuota, 1)
	if req.Quota < minQuota {
		return nil, common.NewMessage("Minimum withdrawal is {{min}}", map[string]any{"min": logger.FormatQuota(minQuota)})
	}
	method := strings.TrimSpace(req.Method)
	account := strings.TrimSpace(req.Account)
	accountName := strings.TrimSpace(req.AccountName)
	if !slices.Contains(AffWithdrawalMethods, method) {
		return nil, common.NewMessage("Choose a payout method")
	}
	if account == "" || utf8.RuneCountInString(account) > affWithdrawalAccountMaxLen {
		return nil, common.NewMessage("Enter the payout account, up to {{max}} characters", map[string]any{"max": affWithdrawalAccountMaxLen})
	}
	if utf8.RuneCountInString(accountName) > affWithdrawalNameMaxLen {
		return nil, common.NewMessage("The account holder name can be up to {{max}} characters", map[string]any{"max": affWithdrawalNameMaxLen})
	}

	withdrawal := &AffWithdrawal{
		UserId:      userId,
		Quota:       req.Quota,
		Method:      method,
		Account:     account,
		AccountName: accountName,
		Status:      AffWithdrawalStatusPending,
	}
	err := DB.Transaction(func(tx *gorm.DB) error {
		var user User
		if err := lockForUpdate(tx).Select("id", "aff_quota").First(&user, userId).Error; err != nil {
			return err
		}
		if user.AffQuota < req.Quota {
			return common.NewMessage("Commission balance is insufficient")
		}
		if err := tx.Model(&User{}).Where("id = ?", userId).
			Update("aff_quota", gorm.Expr("aff_quota - ?", req.Quota)).Error; err != nil {
			return err
		}
		return tx.Create(withdrawal).Error
	})
	if err != nil {
		return nil, err
	}
	RecordLog(userId, LogTypeSystem, common.NewMessage("Cash withdrawal of {{quota}} requested", map[string]any{"quota": logger.FormatQuota(req.Quota)}))
	return withdrawal, nil
}

// ProcessAffWithdrawal closes a pending withdrawal as paid, or rejects it and
// returns its quota to the commission balance.
func ProcessAffWithdrawal(id int, paid bool, note string) (*AffWithdrawal, error) {
	note = strings.TrimSpace(note)
	if utf8.RuneCountInString(note) > affWithdrawalNoteMaxLen {
		return nil, common.NewMessage("The note can be up to {{max}} characters", map[string]any{"max": affWithdrawalNoteMaxLen})
	}
	var withdrawal AffWithdrawal
	err := DB.Transaction(func(tx *gorm.DB) error {
		if err := lockForUpdate(tx).First(&withdrawal, id).Error; err != nil {
			return err
		}
		if withdrawal.Status != AffWithdrawalStatusPending {
			return common.NewMessage("This withdrawal has already been processed")
		}
		withdrawal.Status = AffWithdrawalStatusRejected
		if paid {
			withdrawal.Status = AffWithdrawalStatusPaid
		} else if err := tx.Unscoped().Model(&User{}).Where("id = ?", withdrawal.UserId).
			Update("aff_quota", gorm.Expr("aff_quota + ?", withdrawal.Quota)).Error; err != nil {
			return err
		}
		withdrawal.AdminNote = note
		withdrawal.ProcessedAt = common.GetTimestamp()
		return tx.Model(&AffWithdrawal{}).Where("id = ?", withdrawal.Id).Updates(map[string]any{
			"status":       withdrawal.Status,
			"admin_note":   withdrawal.AdminNote,
			"processed_at": withdrawal.ProcessedAt,
		}).Error
	})
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, common.NewMessage("Withdrawal not found")
	}
	if err != nil {
		return nil, err
	}
	message := common.NewMessage("Cash withdrawal of {{quota}} was paid", map[string]any{"quota": logger.FormatQuota(withdrawal.Quota)})
	if !paid {
		message = common.NewMessage("Cash withdrawal of {{quota}} was declined and returned to your commission balance", map[string]any{"quota": logger.FormatQuota(withdrawal.Quota)})
	}
	RecordLog(withdrawal.UserId, LogTypeSystem, message)
	return &withdrawal, nil
}

// ListAffWithdrawals lists withdrawals newest first, for one user when
// userId > 0 and in one status when status is set.
func ListAffWithdrawals(userId int, status string, pageInfo *common.PageInfo) ([]*AffWithdrawal, int64, error) {
	var withdrawals []*AffWithdrawal
	var total int64
	query := DB.Model(&AffWithdrawal{})
	if userId > 0 {
		query = query.Where("user_id = ?", userId)
	}
	if status != "" {
		query = query.Where("status = ?", status)
	}
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	err := query.Order("id desc").
		Limit(pageInfo.GetPageSize()).
		Offset(pageInfo.GetStartIdx()).
		Find(&withdrawals).Error
	return withdrawals, total, err
}

// SumPendingAffWithdrawals totals the quota of userId's unpaid withdrawals.
func SumPendingAffWithdrawals(userId int) (int, error) {
	var total int
	err := DB.Model(&AffWithdrawal{}).
		Where("user_id = ? AND status = ?", userId, AffWithdrawalStatusPending).
		Select("coalesce(sum(quota), 0)").
		Scan(&total).Error
	return total, err
}
