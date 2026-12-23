package operation_setting

import (
	"slices"

	"github.com/QuantumNous/new-api/setting/config"
)

const (
	// MaxVideoCardsPerVideo bounds what one video of a pool model may cost.
	MaxVideoCardsPerVideo = 20
	// MaxVideoCardPackCards bounds the cards in one pack.
	MaxVideoCardPackCards = 10000

	DefaultVideoCardPurchaseValidDays = 90
	DefaultVideoCardGiftValidDays     = 30
)

// VideoCardPoolModel is what one video of a pool model costs in cards. Cards
// is the cost at any resolution ResolutionCards does not list; 0 leaves such
// resolutions out of the pool.
type VideoCardPoolModel struct {
	Cards           int            `json:"cards"`
	ResolutionCards map[string]int `json:"resolution_cards,omitempty"`
}

// VideoCardPack is one pack a user may exchange wallet balance for.
type VideoCardPack struct {
	Cards       int     `json:"cards"`
	PriceCNY    float64 `json:"price_cny"`
	Recommended bool    `json:"recommended,omitempty"`
}

// VideoCardSetting runs the video card pool. The pool is in internal testing:
// only the users in TesterUserIds see cards and pay pool models with them;
// everyone else keeps paying those models from the wallet as before.
type VideoCardSetting struct {
	Enabled       bool                          `json:"enabled"`
	TesterUserIds []int                         `json:"tester_user_ids"`
	Pool          map[string]VideoCardPoolModel `json:"pool"`
	Packs         []VideoCardPack               `json:"packs"`
	// PurchaseValidDays is how long exchanged cards last; GiftValidDays is
	// how long cards handed out for free last.
	PurchaseValidDays int `json:"purchase_valid_days"`
	GiftValidDays     int `json:"gift_valid_days"`
}

var videoCardSetting = VideoCardSetting{
	TesterUserIds:     []int{},
	Pool:              map[string]VideoCardPoolModel{},
	Packs:             []VideoCardPack{},
	PurchaseValidDays: DefaultVideoCardPurchaseValidDays,
	GiftValidDays:     DefaultVideoCardGiftValidDays,
}

func init() {
	config.GlobalConfig.Register("video_card_setting", &videoCardSetting)
}

func GetVideoCardSetting() *VideoCardSetting {
	return &videoCardSetting
}

// OpenTo reports whether the user takes part in the video card pool.
func (s *VideoCardSetting) OpenTo(userId int) bool {
	return s.Enabled && userId > 0 && slices.Contains(s.TesterUserIds, userId)
}

// CardsFor returns how many cards one video of the model costs at the
// resolution, and whether the pool offers it at all.
func (s *VideoCardSetting) CardsFor(modelName string, resolution string) (int, bool) {
	poolModel, ok := s.Pool[modelName]
	if !ok {
		return 0, false
	}
	cards := poolModel.Cards
	if listed, ok := poolModel.ResolutionCards[resolution]; ok {
		cards = listed
	}
	if cards <= 0 || cards > MaxVideoCardsPerVideo {
		return 0, false
	}
	return cards, true
}

// ValidDays returns how many days a batch from the source lasts.
func (s *VideoCardSetting) ValidDays(gift bool) int {
	days := s.PurchaseValidDays
	fallback := DefaultVideoCardPurchaseValidDays
	if gift {
		days = s.GiftValidDays
		fallback = DefaultVideoCardGiftValidDays
	}
	if days <= 0 {
		return fallback
	}
	return days
}

// Pack returns the pack with that many cards, if it is on sale.
func (s *VideoCardSetting) Pack(cards int) (VideoCardPack, bool) {
	index := slices.IndexFunc(s.Packs, func(pack VideoCardPack) bool { return pack.Cards == cards })
	if index < 0 {
		return VideoCardPack{}, false
	}
	pack := s.Packs[index]
	if pack.Cards <= 0 || pack.Cards > MaxVideoCardPackCards || pack.PriceCNY <= 0 {
		return VideoCardPack{}, false
	}
	return pack, true
}
