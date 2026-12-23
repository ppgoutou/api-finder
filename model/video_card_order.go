package model

import (
	"errors"
	"fmt"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

const (
	VideoCardOrderPending = "pending"
	VideoCardOrderGranted = "granted"
	// VideoCardOrderWallet is an order whose payment never reached the pack's
	// price; what arrived went to the wallet instead.
	VideoCardOrderWallet = "wallet"
	// VideoCardOrderRevoked is an order whose payment was refunded or disputed.
	VideoCardOrderRevoked = "revoked"
)

// VideoCardOrder is a pack bought with a payment. The TopUp row with the same
// TradeNo is the payment itself; its VideoCards says it bought cards, so it
// credits no balance, VIP progress, top-up bonus or invitation rebate. What
// the pack gives is kept as it was when the order was made.
type VideoCardOrder struct {
	Id        int    `json:"id"`
	TradeNo   string `json:"trade_no" gorm:"type:varchar(64);uniqueIndex"`
	UserId    int    `json:"user_id" gorm:"not null;default:0;index"`
	Cards     int    `json:"cards" gorm:"not null;default:0"`
	PaidQuota int    `json:"-" gorm:"not null;default:0"`
	ValidDays int    `json:"valid_days" gorm:"not null;default:0"`
	// PaymentBonus is the extra cards for the payment method; NewUserBonus is
	// the extra cards if this turns out to be the user's first payment.
	PaymentBonus int    `json:"payment_bonus" gorm:"not null;default:0"`
	NewUserBonus int    `json:"new_user_bonus" gorm:"not null;default:0"`
	GrantedBonus int    `json:"granted_bonus" gorm:"not null;default:0"`
	BatchId      int    `json:"batch_id" gorm:"not null;default:0"`
	Status       string `json:"status" gorm:"type:varchar(16);not null;default:''"`
	// RevokedCards and RevokedQuota are what a reversal took: unused cards,
	// and the wallet quota the used ones stood for.
	RevokedCards int   `json:"-" gorm:"not null;default:0"`
	RevokedQuota int   `json:"-" gorm:"not null;default:0"`
	CreatedAt    int64 `json:"created_at" gorm:"bigint"`
}

// VideoCardPackUSD is what a pack costs at checkout, in whole US cents. One
// USDT counts as one dollar.
func VideoCardPackUSD(pack operation_setting.VideoCardPack) (decimal.Decimal, error) {
	if operation_setting.USDExchangeRate <= 0 {
		return decimal.Zero, ErrVideoCardPackUnavailable
	}
	price := decimal.NewFromFloat(pack.PriceCNY).Round(2).Div(decimal.NewFromFloat(operation_setting.USDExchangeRate)).RoundCeil(2)
	if !price.IsPositive() {
		return decimal.Zero, ErrVideoCardPackUnavailable
	}
	return price, nil
}

// NewVideoCardOrder prepares the order of a pack and the payment that goes
// with it. Partner groups get no extra cards, as they get no top-up bonus.
func NewVideoCardOrder(userId int, pack operation_setting.VideoCardPack, paymentMethod string, tradeNo string) (*TopUp, *VideoCardOrder, error) {
	price, err := VideoCardPackUSD(pack)
	if err != nil {
		return nil, nil, err
	}
	quota, err := VideoCardPackQuota(pack)
	if err != nil {
		return nil, nil, err
	}
	group, err := userGroupTx(DB, userId)
	if err != nil {
		return nil, nil, err
	}
	now := common.GetTimestamp()
	order := &VideoCardOrder{
		TradeNo: tradeNo, UserId: userId, Cards: pack.Cards, PaidQuota: quota, CreatedAt: now, Status: VideoCardOrderPending,
		ValidDays: operation_setting.GetVideoCardSetting().ValidDays(false),
	}
	if !operation_setting.IsPartnerGroup(group) {
		order.NewUserBonus = pack.NewUserBonus
		if paymentMethod == PaymentMethodUSDT {
			order.PaymentBonus = pack.USDTBonus
		}
	}
	// PaymentMethodStripe and PaymentMethodUSDT are their providers' names too.
	topUp := &TopUp{
		UserId: userId, Amount: price.Ceil().IntPart(), Money: price.InexactFloat64(), TradeNo: tradeNo,
		PaymentMethod: paymentMethod, PaymentProvider: paymentMethod, CreateTime: now,
		Status: common.TopUpStatusPending, VideoCards: pack.Cards,
	}
	return topUp, order, nil
}

// CreateVideoCardOrder stores a payment and the pack it buys together.
func CreateVideoCardOrder(topUp *TopUp, order *VideoCardOrder) error {
	return DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(topUp).Error; err != nil {
			return err
		}
		return tx.Create(order).Error
	})
}

// GetVideoCardOrder returns the pack a payment buys, or nil when it buys none.
func GetVideoCardOrder(tradeNo string) (*VideoCardOrder, error) {
	var orders []VideoCardOrder
	if err := DB.Where("trade_no = ?", tradeNo).Limit(1).Find(&orders).Error; err != nil || len(orders) == 0 {
		return nil, err
	}
	return &orders[0], nil
}

// VideoCardNewUserOfferEndsAt returns until when the user gets the new-user
// cards with a pack, or 0 when they cannot. It is the same one offer as the
// top-up bonus: a user's first payment earns it, whatever that payment buys.
func VideoCardNewUserOfferEndsAt(userId int) (int64, error) {
	return newUserCardOfferEndsAt(DB, userId, "")
}

func newUserCardOfferEndsAt(tx *gorm.DB, userId int, tradeNo string) (int64, error) {
	var user User
	if err := tx.Select("id", "created_at", "group").First(&user, userId).Error; err != nil {
		return 0, err
	}
	hours := operation_setting.GetNewUserTopupBonusSetting().WindowHours
	if user.CreatedAt <= 0 || hours <= 0 || operation_setting.IsPartnerGroup(user.Group) {
		return 0, nil
	}
	var bonuses int64
	if err := tx.Model(&NewUserTopupBonus{}).Where("user_id = ?", userId).Count(&bonuses).Error; err != nil || bonuses > 0 {
		return 0, err
	}
	paid, err := hasPaidTopUp(tx, userId, tradeNo)
	if err != nil || paid {
		return 0, err
	}
	return user.CreatedAt + int64(hours)*3600, nil
}

// lockVideoCardOrder reads the pack a payment buys inside a settlement.
func lockVideoCardOrder(tx *gorm.DB, tradeNo string) (*VideoCardOrder, error) {
	order := &VideoCardOrder{}
	if err := lockForUpdate(tx).Where("trade_no = ?", tradeNo).First(order).Error; err != nil {
		return nil, err
	}
	return order, nil
}

// grantVideoCardOrder hands over the cards of a paid order in tx.
func grantVideoCardOrder(tx *gorm.DB, topUp *TopUp, order *VideoCardOrder) error {
	if order.Status != VideoCardOrderPending {
		return ErrTopUpStatusInvalid
	}
	// The user row lock keeps two orders paid at once from both being first.
	var user User
	if err := lockForUpdate(tx).Select("id").First(&user, order.UserId).Error; err != nil {
		return err
	}
	bonus := order.PaymentBonus
	if order.NewUserBonus > 0 {
		endsAt, err := newUserCardOfferEndsAt(tx, order.UserId, topUp.TradeNo)
		if err != nil {
			return err
		}
		if order.CreatedAt <= endsAt {
			bonus += order.NewUserBonus
		}
	}
	now := common.GetTimestamp()
	batch := &VideoCardBatch{
		UserId: order.UserId, Source: VideoCardSourcePurchase, Total: order.Cards + bonus, Bonus: bonus,
		PaidQuota: order.PaidQuota, CreatedAt: now, ExpiresAt: now + int64(order.ValidDays)*24*3600,
	}
	if err := createVideoCardBatch(tx, batch); err != nil {
		return err
	}
	order.Status = VideoCardOrderGranted
	order.GrantedBonus = bonus
	order.BatchId = batch.Id
	return tx.Save(order).Error
}

// announceVideoCardOrder records a purchase and sends the payment notices.
func announceVideoCardOrder(topUp *TopUp, order *VideoCardOrder, callerIp string, source string) {
	key := "Bought {{cards}} video cards, payment amount: {{amount}}"
	if order.GrantedBonus > 0 {
		key = "Bought {{cards}} video cards, {{bonus}} extra cards added, payment amount: {{amount}}"
	}
	RecordTopupLog(topUp.UserId, common.NewMessage(key, map[string]any{
		"cards": order.Cards, "bonus": order.GrantedBonus, "amount": fmt.Sprintf("$%.2f", topUp.Money),
	}), callerIp, topUp.PaymentMethod, source)
	notifyTopUpCompleted(topUp.UserId, topUp.TradeNo, order.PaidQuota)
}

// reverseVideoCardOrder takes back what a refunded or disputed payment bought:
// the unused cards, and from the wallet the price of the ones already spent.
// Like the reversal of a top-up it may leave the balance below zero.
func reverseVideoCardOrder(tx *gorm.DB, order *VideoCardOrder) error {
	if order.Status != VideoCardOrderGranted {
		return ErrTopUpStatusInvalid
	}
	var batch VideoCardBatch
	if err := lockForUpdate(tx).First(&batch, order.BatchId).Error; err != nil {
		return err
	}
	// Cards that expired or that an administrator took back were not spent.
	var used int64
	err := tx.Model(&VideoCardLog{}).Where("batch_id = ? AND kind = ? AND refunded = ?", batch.Id, VideoCardLogConsume, false).
		Select("COALESCE(SUM(cards), 0)").Scan(&used).Error
	if err != nil {
		return err
	}
	order.Status = VideoCardOrderRevoked
	order.RevokedCards = batch.Remaining
	order.RevokedQuota = int(batch.paidFor(int(used)))
	if order.RevokedCards > 0 {
		result := tx.Model(&VideoCardBatch{}).Where("id = ? AND remaining = ?", batch.Id, batch.Remaining).Update("remaining", 0)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != 1 {
			return ErrVideoCardsInsufficient
		}
		if err := tx.Create(&VideoCardLog{UserId: order.UserId, BatchId: batch.Id, Kind: VideoCardLogDeduct,
			Cards: order.RevokedCards, CreatedAt: common.GetTimestamp()}).Error; err != nil {
			return err
		}
	}
	if order.RevokedQuota > 0 {
		result := tx.Model(&User{}).Where("id = ?", order.UserId).Update("quota", gorm.Expr("quota - ?", order.RevokedQuota))
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != 1 {
			return gorm.ErrRecordNotFound
		}
	}
	return tx.Save(order).Error
}

// restoreVideoCardOrder undoes reverseVideoCardOrder after a dispute closed
// without the funds being lost. The cards keep their expiry date.
func restoreVideoCardOrder(tx *gorm.DB, order *VideoCardOrder) error {
	if order.Status != VideoCardOrderRevoked {
		return ErrTopUpStatusInvalid
	}
	if order.RevokedCards > 0 {
		if err := tx.Model(&VideoCardBatch{}).Where("id = ?", order.BatchId).
			Update("remaining", gorm.Expr("remaining + ?", order.RevokedCards)).Error; err != nil {
			return err
		}
		if err := tx.Create(&VideoCardLog{UserId: order.UserId, BatchId: order.BatchId, Kind: VideoCardLogRefund,
			Cards: order.RevokedCards, CreatedAt: common.GetTimestamp()}).Error; err != nil {
			return err
		}
	}
	if order.RevokedQuota > 0 {
		if err := creditTopUpQuota(tx, order.UserId, order.RevokedQuota, nil); err != nil {
			return err
		}
	}
	order.Status = VideoCardOrderGranted
	return tx.Save(order).Error
}

// announceVideoCardReversal records what reverseVideoCardOrder took, or what
// restoreVideoCardOrder gave back, and brings the cached balance in line.
func announceVideoCardReversal(topUp *TopUp, order *VideoCardOrder, callerIp string) {
	key := "Payment refunded or disputed: {{cards}} unused video cards taken back, {{quota}} deducted for the used ones"
	if order.Status == VideoCardOrderGranted {
		key = "Payment dispute closed in your favor: {{cards}} video cards and {{quota}} given back"
		if order.RevokedQuota > 0 {
			syncCreditUserQuotaCache(order.UserId, order.RevokedQuota, common.LogText("stripe dispute restore"))
		}
	} else if order.RevokedQuota > 0 {
		if err := cacheDecrUserQuota(order.UserId, int64(order.RevokedQuota)); err != nil {
			common.SysLog(common.LogText("failed to sync %s debit to user quota cache: %s", common.LogText("stripe top-up reversal"), err.Error()))
		}
	}
	RecordTopupLog(order.UserId, common.NewMessage(key, map[string]any{
		"cards": order.RevokedCards, "quota": logger.FormatQuota(order.RevokedQuota),
	}), callerIp, topUp.PaymentMethod, topUp.PaymentProvider)
}

// settleUSDTVideoCardOrder settles the transfers of an order that buys cards.
// They are held until together they reach the pack's price; then the cards are
// handed over and anything above the price goes to the wallet. An order that
// ends short becomes an ordinary top-up: done is false and the caller credits
// the held transfers to the wallet.
func settleUSDTVideoCardOrder(tx *gorm.DB, topUp *TopUp, usdtOrder *USDTOrder, order *VideoCardOrder, receipts []USDTReceipt, ended bool) (granted bool, extraQuota int, done bool, err error) {
	for i := range receipts {
		row := receipts[i]
		var known int64
		if err := tx.Model(&USDTReceipt{}).Where("network = ? AND tx_hash = ? AND log_index = ?", row.Network, row.TxHash, row.LogIndex).
			Count(&known).Error; err != nil {
			return false, 0, false, err
		}
		if known > 0 {
			continue
		}
		row.TradeNo = topUp.TradeNo
		row.UserId = topUp.UserId
		row.Status = USDTReceiptStatusHeld
		if err := tx.Create(&row).Error; err != nil {
			return false, 0, false, err
		}
	}
	var held []USDTReceipt
	if err := tx.Where("trade_no = ? AND status = ?", topUp.TradeNo, USDTReceiptStatusHeld).Order("id asc").Find(&held).Error; err != nil {
		return false, 0, false, err
	}
	received := decimal.Zero
	for _, receipt := range held {
		amount, err := decimal.NewFromString(receipt.Amount)
		if err != nil || !amount.IsPositive() {
			return false, 0, false, fmt.Errorf("invalid usdt receipt amount: %q", receipt.Amount)
		}
		received = received.Add(amount)
	}
	expected, err := decimal.NewFromString(usdtOrder.ExpectedAmount)
	if err != nil || !expected.IsPositive() {
		return false, 0, false, fmt.Errorf("invalid usdt order amount: %q", usdtOrder.ExpectedAmount)
	}
	heldRows := tx.Model(&USDTReceipt{}).Where("trade_no = ? AND status = ?", topUp.TradeNo, USDTReceiptStatusHeld)
	if received.LessThan(expected) {
		if !ended {
			return false, 0, true, nil
		}
		if len(held) == 0 {
			// Nothing arrived: the order just expires.
			return false, 0, false, nil
		}
		order.Status = VideoCardOrderWallet
		if err := tx.Save(order).Error; err != nil {
			return false, 0, false, err
		}
		topUp.VideoCards = 0
		return false, 0, false, heldRows.Update("status", USDTReceiptStatusCreditFailed).Error
	}

	if err := heldRows.Update("status", USDTReceiptStatusCredited).Error; err != nil {
		return false, 0, false, err
	}
	topUp.Status = common.TopUpStatusSuccess
	topUp.CompleteTime = common.GetTimestamp()
	if err := grantVideoCardOrder(tx, topUp, order); err != nil {
		return false, 0, false, err
	}
	topUp.Money = received.InexactFloat64()
	extra := received.Sub(expected)
	extraQuota, err = common.WalletQuotaFromDecimalStrict(extra.Mul(decimal.NewFromFloat(common.QuotaPerUnit)).Floor())
	if err != nil {
		return false, 0, false, err
	}
	if extraQuota > 0 {
		err = creditTopUpQuota(tx, topUp.UserId, extraQuota, nil)
		if errors.Is(err, ErrTopUpQuotaLimitExceeded) {
			common.SysError(common.LogText("usdt overpayment of order %s not credited: wallet limit reached", topUp.TradeNo))
			extraQuota = 0
		} else if err != nil {
			return false, 0, false, err
		}
	}
	return true, extraQuota, true, nil
}
