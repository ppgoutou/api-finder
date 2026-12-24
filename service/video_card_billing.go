package service

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/http"
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/common"
	taskdto "github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/billingexpr"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/bytedance/gopkg/util/gopool"
	"github.com/gin-gonic/gin"
)

const (
	// BillingSourceVideoCard marks a request paid with video cards. It
	// charges no quota: the task's quota stays 0 and its cards are counted in
	// TaskPrivateData.VideoCards.
	BillingSourceVideoCard = "card"
	// VideoCardsInsufficientCode refuses a pool model's request from a user
	// who has too few cards for it.
	VideoCardsInsufficientCode = "video_cards_insufficient"
	// VideoCardNotOfferedCode refuses a request the user could only pay with
	// cards when the pool does not offer it, or not at what it costs now.
	VideoCardNotOfferedCode = "video_card_not_offered"
)

// VideoCardBilling is the billing session of a task paid with video cards.
// The cards are taken before the request is sent and are final once the task
// is accepted; a refusal or a failure gives them back, once.
type VideoCardBilling struct {
	ref      string
	mu       sync.Mutex
	settled  bool
	refunded bool
}

// Settle keeps the cards of an accepted task. actualQuota is what the task
// would cost from the wallet: 0 means it failed at once, so the cards go back.
func (b *VideoCardBilling) Settle(actualQuota int) error {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.settled || b.refunded {
		return nil
	}
	if actualQuota <= 0 {
		if _, err := model.RefundVideoCards(b.ref); err != nil {
			return err
		}
		b.refunded = true
	}
	b.settled = true
	return nil
}

// Refund gives the cards back when the submission did not go through.
func (b *VideoCardBilling) Refund(c *gin.Context) {
	b.mu.Lock()
	if b.settled || b.refunded {
		b.mu.Unlock()
		return
	}
	b.refunded = true
	b.mu.Unlock()

	ref := b.ref
	logger.LogInfo(c, common.LogText("request failed, returning the video cards of %s", ref))
	gopool.Go(func() {
		// Returning a task's cards is idempotent, so it may be retried.
		err := refundWithRetry(func() error {
			_, refundErr := model.RefundVideoCards(ref)
			return refundErr
		})
		if err != nil {
			common.SysLog(common.LogText("error returning the video cards of %s: %s", ref, err.Error()))
		}
	})
}

func (b *VideoCardBilling) NeedsRefund() bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	return !b.settled && !b.refunded
}

// GetPreConsumedQuota is always 0: cards reserve no quota.
func (b *VideoCardBilling) GetPreConsumedQuota() int { return 0 }

// Reserve does nothing: a later price adjustment never changes the cards.
func (b *VideoCardBilling) Reserve(int) error { return nil }

// videoCardUsage reads the resolution and the number of videos a request
// asks for from its usage facts; a request without them is one video.
func videoCardUsage(facts map[string]any) (resolution string, videos int) {
	videos = 1
	if value, ok := facts["resolution"].(string); ok {
		resolution = strings.ToLower(strings.TrimSpace(value))
	}
	switch count := facts["videos"].(type) {
	case float64:
		if count >= 1 && count <= operation_setting.MaxVideoCardsPerVideo && count == math.Trunc(count) {
			videos = int(count)
		}
	case int:
		if count >= 1 && count <= operation_setting.MaxVideoCardsPerVideo {
			videos = count
		}
	}
	return resolution, videos
}

// VideoCardCost returns how many cards the request costs, and whether it is
// paid with cards at all: the user must take part in the card pool and the
// pool must offer the model at this resolution.
func VideoCardCost(info *relaycommon.RelayInfo) (cards int, resolution string, ok bool) {
	if info == nil {
		return 0, "", false
	}
	var facts map[string]any
	if info.TieredBillingSnapshot != nil {
		facts = info.TieredBillingSnapshot.UsageFacts
	}
	resolution, videos := videoCardUsage(facts)
	perVideo, offered := operation_setting.GetVideoCardSetting().CardsFor(info.OriginModelName, resolution)
	if !offered || !model.VideoCardsOpenTo(info.UserId) {
		return 0, resolution, false
	}
	return perVideo * videos, resolution, true
}

// PayWithVideoCards takes the cards of a request that costs cards. It leaves
// info.Billing nil for a request paid from the wallet: any model outside the pool,
// and every model for a user who does not take part in it. A model of the pool is
// never sold to the others for balance, so a resolution it does not offer is
// refused, and so is a model kept for the testers.
func PayWithVideoCards(c *gin.Context, info *relaycommon.RelayInfo) *taskdto.TaskError {
	if cards, resolution, ok := VideoCardCost(info); ok {
		if operation_setting.GetVideoCardSetting().StopAtLoss {
			if margin, known := videoCardMargin(info, cards); known && margin < model.VideoCardMinMargin(info.OriginModelName) {
				logger.LogWarn(c, common.LogText("video cards refused %s at %q on channel %d: margin %.1f%%", info.OriginModelName, resolution, info.ChannelId, margin*100))
				return videoCardNotOffered("the cards of this request are worth less than it costs")
			}
		}
		return PreConsumeVideoCards(c, info, cards, resolution)
	}
	if model.HiddenCardModels(info.UserId)(info.OriginModelName) {
		return videoCardNotOffered("this model is not on offer yet")
	}
	if !model.VideoCardsOpenTo(info.UserId) {
		return nil
	}
	if _, inPool := operation_setting.GetVideoCardSetting().Pool[info.OriginModelName]; inPool {
		return videoCardNotOffered("this model or resolution is not on offer for video cards")
	}
	return nil
}

func videoCardNotOffered(reason string) *taskdto.TaskError {
	taskErr := TaskErrorWrapperLocal(errors.New(reason), VideoCardNotOfferedCode, http.StatusBadRequest)
	taskErr.NoRetry = true
	return taskErr
}

// videoCardMargin is the gross margin of a request on the line about to serve
// it, taking its cards at what they sell for; unknown without a pack on sale or
// without the line's price.
func videoCardMargin(info *relaycommon.RelayInfo, cards int) (float64, bool) {
	value, ok := model.VideoCardValue()
	if !ok || info.ChannelMeta == nil {
		return 0, false
	}
	supply, ok := videoCardSupplyQuota(info)
	if !ok {
		return 0, false
	}
	return 1 - float64(supply)/(value*float64(cards)), true
}

// PreConsumeVideoCards takes the request's cards and makes them its billing
// session. The task's public id is the reference a refund finds them by.
func PreConsumeVideoCards(c *gin.Context, info *relaycommon.RelayInfo, cards int, resolution string) *taskdto.TaskError {
	if info.TaskRelayInfo == nil || info.PublicTaskID == "" {
		return TaskErrorWrapperLocal(errors.New("video card payment needs a task id"), "task_submit_failed", http.StatusInternalServerError)
	}
	err := model.ConsumeVideoCards(model.VideoCardUse{
		UserId: info.UserId, Cards: cards, WebRequest: info.IsPlayground, Ref: info.PublicTaskID,
		ModelName: info.OriginModelName, Resolution: resolution,
	})
	if errors.Is(err, model.ErrVideoCardsInsufficient) {
		held, countErr := model.CountVideoCards(info.UserId, info.IsPlayground)
		if countErr != nil {
			common.SysError(common.LogText("count video cards error: %s", countErr.Error()))
		}
		// The counts are read back from this text for the customer's message.
		taskErr := TaskErrorWrapperLocal(fmt.Errorf("%w: %d needed, %d held", err, cards, held), VideoCardsInsufficientCode, http.StatusForbidden)
		taskErr.NoRetry = true
		return taskErr
	}
	if err != nil {
		common.SysError(common.LogText("consume video cards error: %s", err.Error()))
		return TaskErrorWrapperLocal(errors.New("failed to take the video cards"), "task_submit_failed", http.StatusInternalServerError)
	}
	logger.LogInfo(c, common.LogText("user %d pays %s with %d video cards", info.UserId, info.PublicTaskID, cards))
	info.Billing = &VideoCardBilling{ref: info.PublicTaskID}
	info.BillingSource = BillingSourceVideoCard
	info.VideoCards = cards
	return nil
}

// videoCardSupplyQuota is what the supplier charges for a request paid with
// cards, in quota: its price on the line that served it, else the supply part
// of what the request would have cost from the wallet.
func videoCardSupplyQuota(info *relaycommon.RelayInfo) (int, bool) {
	snap := info.TieredBillingSnapshot
	var facts map[string]any
	if snap != nil {
		facts = snap.UsageFacts
	}
	if cost, perVideo, ok := model.RouteLineRequestCost(info.OriginModelName, info.ChannelId, facts); ok {
		if perVideo {
			_, videos := videoCardUsage(facts)
			cost = info.PriceData.ApplyOtherRatiosToFloat(cost * float64(videos))
		}
		return common.QuotaRound(cost * common.QuotaPerUnit), true
	}
	if snap != nil {
		ratio, ok := tieredSupplyRatio(snap, billingexpr.TokenParams{}, billingexpr.RequestInput{Usage: facts})
		if !ok {
			return 0, false
		}
		return supplyQuotaOfCharge(info.PriceData.Quota, snap.GroupRatio, ratio)
	}
	modelPrice := 0.0
	if info.PriceData.UsePrice {
		modelPrice = info.PriceData.ModelPrice
	}
	ratio, ok := fixedSupplyRatio(info.OriginModelName, modelPrice)
	if !ok {
		return 0, false
	}
	return supplyQuotaOfCharge(info.PriceData.Quota, info.PriceData.GroupRatioInfo.GroupRatio, ratio)
}

// recordVideoCardSupply keeps the supply cost of a task paid with cards, on
// its card movements and, for admins only, on its log. The revenue it stands
// against is what the user paid for the cards, 0 when they were free.
func recordVideoCardSupply(c *gin.Context, info *relaycommon.RelayInfo, task *model.Task, other *model.LogOther) {
	if task.PrivateData.VideoCardsRefunded > 0 {
		return
	}
	supply, known := videoCardSupplyQuota(info)
	var recorded *int64
	if known {
		value := int64(supply)
		recorded = &value
	} else {
		logger.LogWarn(c, common.LogText("no supply cost known for %s on channel %d, paid with video cards", info.OriginModelName, info.ChannelId))
	}
	paid, err := model.RecordVideoCardSupply(task.TaskID, recorded)
	if err != nil {
		logger.LogError(c, common.LogText("failed to record the supply cost of task %s: %s", task.TaskID, err.Error()))
		return
	}
	if known {
		other.SetAdmin(logOtherGrossMarginKey, map[string]any{"revenue_quota": paid, "supply_quota": supply})
	}
}

// taskPaidWithVideoCards reports whether cards, not quota, paid for the task.
func taskPaidWithVideoCards(task *model.Task) bool {
	return task.PrivateData.BillingSource == BillingSourceVideoCard && task.PrivateData.VideoCards > 0
}

// TaskHoldsCharge reports whether a failed task still holds something to give
// back: quota, or video cards that have not been returned.
func TaskHoldsCharge(task *model.Task) bool {
	if taskPaidWithVideoCards(task) {
		return task.PrivateData.VideoCardsRefunded == 0
	}
	return task.Quota != 0
}

// refundTaskVideoCards returns a failed task's cards and records it.
func refundTaskVideoCards(ctx context.Context, task *model.Task, reason string) bool {
	if task.PrivateData.VideoCardsRefunded > 0 {
		return true
	}
	refunded, err := model.RefundVideoCards(task.TaskID)
	if err != nil {
		logger.LogWarn(ctx, common.LogText("failed to return the video cards of task %s: %s", task.TaskID, err.Error()))
		return false
	}
	task.PrivateData.VideoCardsRefunded = task.PrivateData.VideoCards
	if err := task.SaveRefundWatch(); err != nil {
		logger.LogError(ctx, common.LogText("video cards returned but marking task %s failed: %s", task.TaskID, err.Error()))
	}
	if refunded == 0 {
		// Already returned by an earlier attempt that could not mark the task.
		return true
	}
	other := taskBillingOther(task)
	other.SetPublic("task_id", task.TaskID)
	other.SetPublic("reason", reason)
	other.SetPublic(LogOtherVideoCardsKey, refunded)
	if task.SubmitTime > 0 && task.FinishTime > task.SubmitTime {
		other.SetPublic(model.LogOtherTaskElapsedKey, task.FinishTime-task.SubmitTime)
	}
	model.RecordTaskBillingLog(model.RecordTaskBillingLogParams{
		UserId:    task.UserId,
		LogType:   model.LogTypeRefund,
		Content:   []*common.Message{common.NewMessage("Returned {{cards}} video cards", map[string]any{"cards": refunded})},
		ChannelId: task.ChannelId,
		ModelName: taskModelName(task),
		TokenId:   task.PrivateData.TokenId,
		Group:     task.Group,
		Other:     other,
		NodeName:  task.PrivateData.NodeName,
	})
	return true
}

// LogOtherVideoCardsKey is the log field that counts the video cards a
// request used or got back.
const LogOtherVideoCardsKey = "video_cards"
