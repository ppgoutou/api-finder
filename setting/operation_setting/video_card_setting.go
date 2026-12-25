package operation_setting

import (
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/setting/config"
	"github.com/shopspring/decimal"
)

const (
	// MaxVideoCardsPerVideo bounds what one video of a pool model may cost.
	MaxVideoCardsPerVideo = 20
	// MaxVideoCardPackCards bounds the cards in one pack, extra ones included.
	MaxVideoCardPackCards = 10000

	DefaultVideoCardPurchaseValidDays = 90
	DefaultVideoCardGiftValidDays     = 30
)

// VideoCardModelSuffix ends the name of every model made to be sold for video
// cards, such as seedance-2.6-card. Its name alone keeps it off sale until the
// pool lists it, however it was put on a channel.
const VideoCardModelSuffix = "-card"

// VideoCardPoolModel is what one video of a pool model costs in cards. Cards
// is the cost at any resolution ResolutionCards does not list; 0 leaves such
// resolutions out of the pool. TestersOnly keeps the model from everyone but the
// testers for as long as the pool is not open to all.
type VideoCardPoolModel struct {
	Cards           int            `json:"cards"`
	ResolutionCards map[string]int `json:"resolution_cards,omitempty"`
	TestersOnly     bool           `json:"testers_only,omitempty"`
}

// VideoCardPack is one pack a user may buy. NewUserBonus is the extra cards it
// brings as a user's first payment, USDTBonus the extra ones for paying in
// USDT; a first payment in USDT brings both. PriceCNY is the price of a pack
// saved before packs were priced in dollars; PriceUSD replaces it.
type VideoCardPack struct {
	Cards        int     `json:"cards"`
	PriceUSD     float64 `json:"price_usd,omitempty"`
	PriceCNY     float64 `json:"price_cny,omitempty"`
	NewUserBonus int     `json:"new_user_bonus,omitempty"`
	USDTBonus    int     `json:"usdt_bonus,omitempty"`
	Recommended  bool    `json:"recommended,omitempty"`
}

// USD is what the pack costs at checkout, in whole cents; 0 without a price.
func (p VideoCardPack) USD() decimal.Decimal {
	if p.PriceUSD > 0 {
		return decimal.NewFromFloat(p.PriceUSD).Round(2)
	}
	if p.PriceCNY <= 0 || USDExchangeRate <= 0 {
		return decimal.Zero
	}
	return decimal.NewFromFloat(p.PriceCNY).Round(2).Div(decimal.NewFromFloat(USDExchangeRate)).RoundCeil(2)
}

// Valid reports whether the pack can be sold.
func (p VideoCardPack) Valid() bool {
	return p.Cards > 0 && p.USD().IsPositive() && p.NewUserBonus >= 0 && p.USDTBonus >= 0 &&
		p.NewUserBonus <= MaxVideoCardPackCards && p.USDTBonus <= MaxVideoCardPackCards &&
		p.Cards <= MaxVideoCardPackCards && p.Cards+p.NewUserBonus+p.USDTBonus <= MaxVideoCardPackCards
}

// VideoCardSetting runs the video card pool. Until OpenToAll is on the pool is
// in internal testing: only the users in TesterUserIds take part. A user who
// takes part gets the models priced per video for cards alone and sees no price
// for them; everyone else pays those models from the wallet, except the ones
// kept for the testers, which they neither see nor use.
type VideoCardSetting struct {
	Enabled       bool  `json:"enabled"`
	OpenToAll     bool  `json:"open_to_all"`
	TesterUserIds []int `json:"tester_user_ids"`
	// WalletUserIds stay outside a pool open to all: existing API customers
	// whose requests must keep being paid from the wallet at the usual price.
	WalletUserIds []int                         `json:"wallet_user_ids"`
	Pool          map[string]VideoCardPoolModel `json:"pool"`
	Packs         []VideoCardPack               `json:"packs"`
	// PurchaseValidDays is how long bought cards last; GiftValidDays is
	// how long cards handed out for free last.
	PurchaseValidDays int `json:"purchase_valid_days"`
	GiftValidDays     int `json:"gift_valid_days"`
	// StopAtLoss refuses a request whose cards are worth too little for what
	// it costs at the supplier, by the model's minimum margin.
	StopAtLoss bool `json:"stop_at_loss"`
	// LossAlerted are the "model resolution" pairs the admin was already told
	// sell under the minimum margin, so each is told once.
	LossAlerted []string `json:"loss_alerted"`
}

var videoCardSetting = VideoCardSetting{
	TesterUserIds:     []int{},
	WalletUserIds:     []int{},
	LossAlerted:       []string{},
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

// OpenToEveryone reports whether the pool is out of internal testing.
func (s *VideoCardSetting) OpenToEveryone() bool {
	return s.Enabled && s.OpenToAll
}

// IsTester reports whether the user takes part before the pool opens to all.
func (s *VideoCardSetting) IsTester(userId int) bool {
	return s.Enabled && userId > 0 && slices.Contains(s.TesterUserIds, userId)
}

// TestersOnly reports whether the model is kept for the testers for now.
func (s *VideoCardSetting) TestersOnly(modelName string) bool {
	return !s.OpenToEveryone() && s.Pool[modelName].TestersOnly
}

// Unreleased reports whether the model is made for video cards by its name and
// not in the pool yet.
func (s *VideoCardSetting) Unreleased(modelName string) bool {
	if !strings.HasSuffix(modelName, VideoCardModelSuffix) {
		return false
	}
	_, inPool := s.Pool[modelName]
	return !inPool
}

// NotOnSale reports whether the model is kept from everyone but the testers: it
// waits for the pool, or the pool holds it for them for now.
func (s *VideoCardSetting) NotOnSale(modelName string) bool {
	return s.Unreleased(modelName) || s.TestersOnly(modelName)
}

// SoldForCardsAlone reports whether nobody pays for the model from the wallet:
// it is named for video cards, or the pool keeps it for the testers. Its wallet
// price is not what it earns, so margins are worked out on its cards.
func (s *VideoCardSetting) SoldForCardsAlone(modelName string) bool {
	return strings.HasSuffix(modelName, VideoCardModelSuffix) || s.TestersOnly(modelName)
}

// KeepsWallet reports whether the user is listed to stay outside the pool.
func (s *VideoCardSetting) KeepsWallet(userId int) bool {
	return slices.Contains(s.WalletUserIds, userId)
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
	return pack, pack.Valid()
}
