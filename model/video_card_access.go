package model

import (
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/pkg/billingexpr"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
)

// VideoCardsOpenTo reports whether the user takes part in the video card pool:
// a tester, or anyone once the pool is open to all except the customers listed
// to keep wallet billing and margin-priced partners, whose prices are agreed.
func VideoCardsOpenTo(userId int) bool {
	setting := operation_setting.GetVideoCardSetting()
	if setting.IsTester(userId) {
		return true
	}
	if !setting.OpenToEveryone() || userId <= 0 || setting.KeepsWallet(userId) {
		return false
	}
	user, err := GetUserCache(userId)
	if err != nil {
		common.SysError(common.LogText("failed to read the group of user %d for video cards: %s", userId, err.Error()))
		return false
	}
	_, partner := operation_setting.GetPartnerPricing(user.Group)
	return !partner
}

// HiddenCardModels tells which models the user, or a visitor for ID 0, may
// neither see nor call: those sold for cards alone while the user cannot pay
// with cards, which includes the customers who keep wallet billing, and for
// everyone a model named for video cards that the pool does not list yet.
// Administrators see them, as they see everything on sale.
func HiddenCardModels(userId int) func(modelName string) bool {
	setting := operation_setting.GetVideoCardSetting()
	paysWithCards := sync.OnceValue(func() bool {
		if userId <= 0 {
			return setting.OpenToEveryone()
		}
		return VideoCardsOpenTo(userId)
	})
	administrator := sync.OnceValue(func() bool {
		if userId <= 0 {
			return false
		}
		user, err := GetUserCache(userId)
		if err != nil {
			common.SysError(common.LogText("failed to read the role of user %d for video cards: %s", userId, err.Error()))
			return false
		}
		return user.Role >= common.RoleAdminUser
	})
	return func(modelName string) bool {
		kept := setting.Unreleased(modelName) || setting.SoldForCardsAlone(modelName) && !paysWithCards()
		return kept && !administrator()
	}
}

// VideoCardOffer marks a listed model that is sold for video cards alone, with
// the resolutions the pool offers in the model's own spelling; empty when it
// has no choice of resolution or the pool offers none.
type VideoCardOffer struct {
	Resolutions []string `json:"resolutions"`
}

// SoldForVideoCards marks the models a user of the video card pool gets for
// cards alone: those in the pool. A model priced per video that the pool leaves
// out is a standard one, paid from the wallet at its listed price. A pool model
// shows no price, and is left out when the pool offers none of its resolutions,
// unless withPrices keeps the list whole for administrators. The entries are
// changed in place, so pass copies of the cached ones.
func SoldForVideoCards(pricings []Pricing, withPrices bool) []Pricing {
	setting := operation_setting.GetVideoCardSetting()
	listed := make([]Pricing, 0, len(pricings))
	for _, pricing := range pricings {
		poolModel, inPool := setting.Pool[pricing.ModelName]
		if !inPool {
			listed = append(listed, pricing)
			continue
		}
		offer := &VideoCardOffer{Resolutions: []string{}}
		enum := pricing.BillingUsageSchema["resolution"].Enum
		for _, resolution := range enum {
			if _, offered := setting.CardsFor(pricing.ModelName, strings.ToLower(resolution)); offered {
				offer.Resolutions = append(offer.Resolutions, resolution)
			}
		}
		offered := len(offer.Resolutions) > 0 || (len(enum) == 0 && poolModel.Cards > 0)
		if !offered && !withPrices {
			continue
		}
		pricing.VideoCard = offer
		if !withPrices {
			pricing.ModelPrice, pricing.ModelRatio, pricing.CompletionRatio = 0, 0, 0
			pricing.BillingMode, pricing.BillingExpr, pricing.BillingPluginVariants = "", "", nil
			pricing.OfficialPriceExpr, pricing.OfficialPrice = "", nil
		}
		listed = append(listed, pricing)
	}
	return listed
}

// SetApartCardModels marks the card models that are not on sale yet as offering
// nothing. Administrators receive them for the management pages; the mark keeps
// them out of the model plaza and the creation page, where they would pass for
// standard models with a price. The entries are changed in place, so pass copies
// of the cached ones.
func SetApartCardModels(pricings []Pricing) {
	setting := operation_setting.GetVideoCardSetting()
	for i := range pricings {
		if pricings[i].VideoCard == nil && setting.NotOnSale(pricings[i].ModelName) {
			pricings[i].VideoCard = &VideoCardOffer{Resolutions: []string{}}
		}
	}
}

// VideoCardValue is the least one card brings in, in quota: the pack that sells
// it for the least, with the extra cards of a first payment and of a USDT
// payment both given. What the payment channel takes is not counted. It is the
// one card price every margin of a card model is worked out on: the pool table,
// the diagnosis, the routes, the loss stop and the loss alert. ok is false when
// no pack is on sale.
func VideoCardValue() (quota float64, ok bool) {
	for _, pack := range operation_setting.GetVideoCardSetting().Packs {
		if !pack.Valid() {
			continue
		}
		packQuota, err := VideoCardPackQuota(pack)
		if err != nil {
			continue
		}
		if value := float64(packQuota) / float64(pack.Cards+pack.NewUserBonus+pack.USDTBonus); !ok || value < quota {
			quota, ok = value, true
		}
	}
	return quota, ok
}

// VideoCardSupplyCosts are the lowest and the highest price in USD of one video
// of the model at the resolution, over the supply lines whose price per video is
// known; ok is false when none is.
func VideoCardSupplyCosts(modelName string, resolution string) (low float64, high float64, ok bool) {
	facts := map[string]any{"videos": 1.0}
	if resolution != "" {
		facts["resolution"] = resolution
	}
	add := func(cost float64) {
		if cost <= 0 {
			return
		}
		if !ok {
			low, high, ok = cost, cost, true
			return
		}
		low, high = min(low, cost), max(high, cost)
	}
	exprs := GetModelRouteCostExprs()[modelName]
	for channelID, cost := range RouteRequestLineCosts(modelName, facts) {
		if pricedByVideos(exprs[channelID], facts) {
			add(cost)
		}
	}
	if ok {
		return low, high, true
	}
	supply, known := GetCurrentSupplyPrice(modelName)
	switch {
	case !known:
	case supply.Fixed():
		add(supply.BasePrice)
	case pricedByVideos(supply.BaseExpr, facts):
		if cost, priced := ExpressionRequestCost(supply.BaseExpr, facts); priced {
			add(cost)
		}
	}
	return low, high, ok
}

// ExpressionPerVideo reports whether an expression charges by the number of
// videos alone, whatever their length.
func ExpressionPerVideo(expression string) bool {
	return billingexpr.UsedUsageKeys(expression)["videos"] && pricedByVideos(expression, map[string]any{"videos": 1.0})
}

// pricedByVideos reports whether the facts and the options an expression tests
// are all it reads, so its price does not wait for a quantity such as seconds.
func pricedByVideos(expression string, facts map[string]any) bool {
	options := billingexpr.UsageTextValues(expression)
	for key := range billingexpr.UsedUsageKeys(expression) {
		_, given := facts[key]
		if _, option := options[key]; !given && !option {
			return false
		}
	}
	return true
}

// VideoCardMinMargin is the least gross margin a video of the model may earn on
// the cards it takes: the one its wallet orders are routed by.
func VideoCardMinMargin(modelName string) float64 {
	if floor, routed := ModelRouteMinMargin(modelName); routed {
		return floor
	}
	return system_setting.GetModelRouteSettings().MinMargin()
}

// ModelAPICaller is a user who called some models with an API key.
type ModelAPICaller struct {
	UserId   int   `json:"user_id"`
	Requests int64 `json:"requests"`
	LastAt   int64 `json:"last_at"`
}

// GetModelAPICallers lists who was charged for the models through an API key
// since the time, the most requests first.
func GetModelAPICallers(modelNames []string, since int64, limit int) ([]ModelAPICaller, error) {
	callers := []ModelAPICaller{}
	if len(modelNames) == 0 {
		return callers, nil
	}
	err := LOG_DB.Model(&Log{}).
		Select("user_id, COUNT(*) AS requests, MAX(created_at) AS last_at").
		Where("type = ? AND model_name IN ? AND created_at >= ? AND token_id > 0", LogTypeConsume, modelNames, since).
		Group("user_id").Order("requests DESC, user_id").Limit(limit).
		Scan(&callers).Error
	return callers, err
}
