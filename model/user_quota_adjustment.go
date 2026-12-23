package model

import (
	"errors"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

var (
	ErrInvalidUserQuotaAdjustment = errors.New("invalid user quota adjustment")
	ErrUserQuotaPermission        = errors.New("cannot adjust quota for this user role")
)

// UserQuotaAdjustment is the immutable database snapshot of a committed manual
// adjustment. Pending relay deductions in the quota cache are not part of it.
type UserQuotaAdjustment struct {
	UserID   int
	Username string
	Before   int
	After    int
}

// TestCreditCNY is the fixed yuan amount of one test credit grant.
const TestCreditCNY = 10

// TestCreditValidDays is how long a grant stays in the wallet. What is left
// of it after that is taken back.
const TestCreditValidDays = 7

const testCreditValidSeconds = TestCreditValidDays * 24 * 3600

// TestCredit records one promotional grant. It carries cost but no revenue, so
// the business dashboard reports it apart from top-ups.
type TestCredit struct {
	Id         int `json:"id"`
	UserId     int `json:"user_id" gorm:"index"`
	Quota      int `json:"quota"`
	OperatorId int `json:"operator_id"`
	// UsedQuotaAtGrant is the user's lifetime usage when the credit was granted,
	// so usage from before the grant is not mistaken for spending it.
	UsedQuotaAtGrant int   `json:"used_quota_at_grant"`
	CreatedAt        int64 `json:"created_at" gorm:"bigint;autoCreateTime;index"`
	// ExpiresAt is when the unspent part of the grant leaves the wallet.
	// SettledAt is when that was done, 0 until then, and ReclaimedQuota is
	// what was taken back.
	ExpiresAt      int64 `json:"expires_at" gorm:"bigint;not null;default:0;index:idx_test_credits_due,priority:2"`
	SettledAt      int64 `json:"settled_at" gorm:"bigint;not null;default:0;index:idx_test_credits_due,priority:1"`
	ReclaimedQuota int   `json:"reclaimed_quota" gorm:"not null;default:0"`
}

// unspent returns what is left of the grant. Wallets do not separate test
// credit from paid balance, so a grant counts as spent first: what is left is
// its amount less the user's usage since it was granted, and never more than
// the wallet holds. Each grant counts usage on its own, so grants that overlap
// can only err in the user's favour.
func (credit *TestCredit) unspent(usedQuota, balance int) int {
	spent := min(max(usedQuota-credit.UsedQuotaAtGrant, 0), credit.Quota)
	return min(credit.Quota-spent, max(balance, 0))
}

// testCreditQuota converts a yuan amount of test credit at the
// administrator's rate, the same rate wallet top-ups in yuan are credited at.
func testCreditQuota(cny decimal.Decimal) (int, error) {
	rate := operation_setting.USDExchangeRate
	if rate <= 0 {
		return 0, ErrInvalidUserQuotaAdjustment
	}
	return common.WalletQuotaFromDecimalStrict(
		cny.Div(decimal.NewFromFloat(rate)).
			Mul(decimal.NewFromFloat(common.QuotaPerUnit)),
	)
}

// GrantTestCredit adds the fixed test credit and its record in one transaction,
// so the dashboard never misses a grant that reached a wallet.
func GrantTestCredit(userID, operatorRole, operatorID int) (*UserQuotaAdjustment, error) {
	quota, err := testCreditQuota(decimal.NewFromInt(TestCreditCNY))
	if err != nil {
		return nil, err
	}
	return adjustUserQuota(userID, operatorRole, "add", quota, func(tx *gorm.DB, user *User) error {
		return tx.Create(&TestCredit{
			UserId: userID, Quota: quota, OperatorId: operatorID, UsedQuotaAtGrant: user.UsedQuota,
			ExpiresAt: common.GetTimestamp() + testCreditValidSeconds,
		}).Error
	})
}

// StartTestCreditExpiry gives the grants made before test credit had an
// expiry the full validity from now. It changes nothing once they have one.
func StartTestCreditExpiry() error {
	return DB.Model(&TestCredit{}).Where("expires_at = 0").
		Update("expires_at", common.GetTimestamp()+testCreditValidSeconds).Error
}

// ActiveTestCredit returns what is left of the user's test credit that has
// not expired yet, and when the first of it expires.
func ActiveTestCredit(user *User) (quota int, expiresAt int64, err error) {
	var credits []TestCredit
	err = DB.Where("user_id = ? AND settled_at = 0", user.Id).Order("expires_at asc, id asc").Find(&credits).Error
	if err != nil {
		return 0, 0, err
	}
	// Earlier grants take the balance first, as they will when they expire.
	for _, credit := range credits {
		left := credit.unspent(user.UsedQuota, user.Quota-quota)
		if left == 0 {
			continue
		}
		if expiresAt == 0 {
			expiresAt = credit.ExpiresAt
		}
		quota += left
	}
	return quota, expiresAt, nil
}

// ExpireDueTestCredits takes back what is left of the grants whose time is up
// and returns how many grants it handled.
func ExpireDueTestCredits(limit int) (int, error) {
	now := common.GetTimestamp()
	var credits []TestCredit
	err := DB.Where("settled_at = 0 AND expires_at <= ?", now).
		Order("expires_at asc, id asc").Limit(limit).Find(&credits).Error
	if err != nil {
		return 0, err
	}
	for _, credit := range credits {
		reclaimed := 0
		err := DB.Transaction(func(tx *gorm.DB) error {
			var user User
			err := lockForUpdate(tx).Unscoped().Select("id", "quota", "used_quota").First(&user, credit.UserId).Error
			if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
				return err
			}
			// A user that is gone has nothing to take back.
			left := credit.unspent(user.UsedQuota, user.Quota)
			result := tx.Model(&TestCredit{}).Where("id = ? AND settled_at = 0", credit.Id).
				Updates(map[string]any{"settled_at": now, "reclaimed_quota": left})
			if result.Error != nil || result.RowsAffected == 0 || left == 0 {
				return result.Error
			}
			reclaimed = left
			return tx.Model(&User{}).Unscoped().Where("id = ?", user.Id).
				Update("quota", gorm.Expr("quota - ?", left)).Error
		})
		if err != nil {
			return 0, err
		}
		if reclaimed == 0 {
			continue
		}
		if err := cacheDecrUserQuota(credit.UserId, int64(reclaimed)); err != nil {
			common.SysError(common.LogText("failed to sync expired test credit for user %d: %s", credit.UserId, err))
		}
		amount := decimal.NewFromInt(int64(reclaimed)).
			Div(decimal.NewFromFloat(common.QuotaPerUnit)).
			Mul(decimal.NewFromFloat(operation_setting.USDExchangeRate))
		RecordLog(credit.UserId, LogTypeSystem, common.NewMessage("Test credit expired: {{amount}} yuan of unused test credit was removed from your wallet", map[string]any{"amount": amount.StringFixed(2)}))
	}
	return len(credits), nil
}

func AdjustUserQuota(userID, operatorRole int, mode string, value int) (*UserQuotaAdjustment, error) {
	return adjustUserQuota(userID, operatorRole, mode, value, nil)
}

func adjustUserQuota(userID, operatorRole int, mode string, value int, onAdjusted func(tx *gorm.DB, user *User) error) (*UserQuotaAdjustment, error) {
	if userID <= 0 || (mode != "add" && mode != "subtract" && mode != "override") {
		return nil, ErrInvalidUserQuotaAdjustment
	}
	if mode != "override" && value <= 0 {
		return nil, ErrInvalidUserQuotaAdjustment
	}
	if value > common.MaxWalletQuota || value < -common.MaxWalletQuota {
		return nil, ErrWalletQuotaLimitExceeded
	}

	var adjustment UserQuotaAdjustment
	err := DB.Transaction(func(tx *gorm.DB) error {
		var user User
		if err := lockForUpdate(tx).First(&user, userID).Error; err != nil {
			return err
		}
		if operatorRole != common.RoleRootUser && operatorRole <= user.Role {
			return ErrUserQuotaPermission
		}
		if user.Quota > common.MaxWalletQuota || user.Quota < -common.MaxWalletQuota {
			return ErrWalletQuotaLimitExceeded
		}
		quota := decimal.NewFromInt(int64(value))
		switch mode {
		case "add":
			quota = decimal.NewFromInt(int64(user.Quota)).Add(quota)
		case "subtract":
			quota = decimal.NewFromInt(int64(user.Quota)).Sub(quota)
		}
		after, err := common.WalletQuotaFromDecimalStrict(quota)
		if err != nil {
			return ErrWalletQuotaLimitExceeded
		}
		// An unchanged override is a successful operation, including on MySQL
		// configurations that count only changed rows in RowsAffected.
		if after != user.Quota {
			result := tx.Model(&User{}).Where("id = ?", userID).Update("quota", after)
			if result.Error != nil {
				return result.Error
			}
			if result.RowsAffected != 1 {
				return gorm.ErrRecordNotFound
			}
		}
		adjustment = UserQuotaAdjustment{UserID: user.Id, Username: user.Username, Before: user.Quota, After: after}
		if onAdjusted != nil {
			return onAdjusted(tx, &user)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	// Apply only the committed difference, preserving outstanding reservations.
	// Both balances are bounded above, so their difference fits in int64.
	delta := int64(adjustment.After) - int64(adjustment.Before)
	if delta != 0 {
		if err := cacheIncrUserQuota(userID, delta); err != nil {
			common.SysError(common.LogText("failed to sync manual quota adjustment for user %d: %s", userID, err))
		}
	}
	return &adjustment, nil
}
