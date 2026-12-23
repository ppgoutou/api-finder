package controller

import (
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/gin-gonic/gin"
)

const (
	maxVideoCardTesters    = 500
	maxVideoCardPoolModels = 200
	maxVideoCardPacks      = 12
	maxVideoCardValidDays  = 3650
	maxVideoCardPackCNY    = 100000
	maxVideoCardNoteLength = 200
)

type videoCardPoolItem struct {
	Model           string         `json:"model"`
	Cards           int            `json:"cards"`
	ResolutionCards map[string]int `json:"resolution_cards,omitempty"`
}

type videoCardPackItem struct {
	Cards       int     `json:"cards"`
	PriceCNY    float64 `json:"price_cny"`
	Quota       int     `json:"quota"`
	Recommended bool    `json:"recommended,omitempty"`
}

func videoCardPoolItems(setting *operation_setting.VideoCardSetting) []videoCardPoolItem {
	items := make([]videoCardPoolItem, 0, len(setting.Pool))
	for name, poolModel := range setting.Pool {
		items = append(items, videoCardPoolItem{Model: name, Cards: poolModel.Cards, ResolutionCards: poolModel.ResolutionCards})
	}
	slices.SortFunc(items, func(a, b videoCardPoolItem) int { return strings.Compare(a.Model, b.Model) })
	return items
}

func videoCardPackItems(setting *operation_setting.VideoCardSetting) []videoCardPackItem {
	items := make([]videoCardPackItem, 0, len(setting.Packs))
	for _, listed := range setting.Packs {
		pack, ok := setting.Pack(listed.Cards)
		if !ok {
			continue
		}
		quota, err := model.VideoCardPackQuota(pack)
		if err != nil {
			continue
		}
		items = append(items, videoCardPackItem{Cards: pack.Cards, PriceCNY: pack.PriceCNY, Quota: quota, Recommended: pack.Recommended})
	}
	return items
}

// GetVideoCards returns the signed-in user's video cards, the pool they pay
// for and the packs on offer. A user outside the pool gets open: false alone.
func GetVideoCards(c *gin.Context) {
	userId := c.GetInt("id")
	setting := operation_setting.GetVideoCardSetting()
	if !setting.OpenTo(userId) {
		common.ApiSuccess(c, gin.H{"open": false})
		return
	}
	batches, err := model.GetVideoCardBatches(userId)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	cards, apiCards := 0, 0
	for _, batch := range batches {
		cards += batch.Remaining
		if !batch.WebOnly {
			apiCards += batch.Remaining
		}
	}
	common.ApiSuccess(c, gin.H{
		"open":                true,
		"cards":               cards,
		"api_cards":           apiCards,
		"batches":             batches,
		"pool":                videoCardPoolItems(setting),
		"packs":               videoCardPackItems(setting),
		"purchase_valid_days": setting.ValidDays(false),
	})
}

// GetVideoCardLogs returns a page of the signed-in user's card movements.
func GetVideoCardLogs(c *gin.Context) {
	userId := c.GetInt("id")
	if !operation_setting.GetVideoCardSetting().OpenTo(userId) {
		common.ApiErrorT(c, "Video cards are not available for your account")
		return
	}
	pageInfo := common.GetPageQuery(c)
	logs, total, err := model.GetVideoCardLogs(userId, pageInfo.GetStartIdx(), pageInfo.GetPageSize())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(logs)
	common.ApiSuccess(c, pageInfo)
}

type videoCardExchangeRequest struct {
	Cards int `json:"cards"`
	// Quota is the price the user was shown; a pack repriced since is refused.
	Quota int `json:"quota"`
}

// ExchangeVideoCards pays a pack from the signed-in user's wallet balance.
func ExchangeVideoCards(c *gin.Context) {
	userId := c.GetInt("id")
	setting := operation_setting.GetVideoCardSetting()
	if !setting.OpenTo(userId) {
		common.ApiErrorT(c, "Video cards are not available for your account")
		return
	}
	var request videoCardExchangeRequest
	if err := common.DecodeJson(c.Request.Body, &request); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	pack, ok := setting.Pack(request.Cards)
	if !ok {
		common.ApiErrorT(c, "This video card pack is no longer on offer")
		return
	}
	if quota, err := model.VideoCardPackQuota(pack); err != nil || quota != request.Quota {
		common.ApiErrorT(c, "The price of this video card pack has changed. Refresh the page and try again")
		return
	}
	batch, err := model.ExchangeVideoCards(userId, request.Cards)
	switch {
	case errors.Is(err, model.ErrVideoCardBalanceInsufficient):
		common.ApiErrorT(c, "Your balance is not enough for this video card pack")
	case errors.Is(err, model.ErrVideoCardPackUnavailable):
		common.ApiErrorT(c, "This video card pack is no longer on offer")
	case err != nil:
		common.ApiError(c, err)
	default:
		common.ApiSuccess(c, batch)
	}
}

type videoCardTester struct {
	Id       int    `json:"id"`
	Username string `json:"username"`
	Cards    int    `json:"cards"`
}

type videoCardSettings struct {
	Enabled           bool                              `json:"enabled"`
	TesterUserIds     []int                             `json:"tester_user_ids"`
	Pool              []videoCardPoolItem               `json:"pool"`
	Packs             []operation_setting.VideoCardPack `json:"packs"`
	PurchaseValidDays int                               `json:"purchase_valid_days"`
	GiftValidDays     int                               `json:"gift_valid_days"`
	// Testers describes TesterUserIds for the settings page; it is not saved.
	Testers []videoCardTester `json:"testers,omitempty"`
	// Models are the per-video models on sale, which the pool is picked from;
	// they are not saved either.
	Models []model.PerVideoModel `json:"models,omitempty"`
}

func currentVideoCardSettings() videoCardSettings {
	setting := operation_setting.GetVideoCardSetting()
	settings := videoCardSettings{
		Enabled:           setting.Enabled,
		TesterUserIds:     slices.Clone(setting.TesterUserIds),
		Pool:              videoCardPoolItems(setting),
		Packs:             slices.Clone(setting.Packs),
		PurchaseValidDays: setting.ValidDays(false),
		GiftValidDays:     setting.ValidDays(true),
		Testers:           make([]videoCardTester, 0, len(setting.TesterUserIds)),
		Models:            model.PerVideoModels(model.GetPricing()),
	}
	if settings.TesterUserIds == nil {
		settings.TesterUserIds = []int{}
	}
	if settings.Packs == nil {
		settings.Packs = []operation_setting.VideoCardPack{}
	}
	for _, id := range setting.TesterUserIds {
		tester := videoCardTester{Id: id}
		tester.Username, _ = model.GetUsernameById(id, false)
		tester.Cards, _ = model.CountVideoCards(id, true)
		settings.Testers = append(settings.Testers, tester)
	}
	return settings
}

func validVideoCardCount(cards int) bool {
	return cards >= 0 && cards <= operation_setting.MaxVideoCardsPerVideo
}

func (s videoCardSettings) valid() bool {
	if len(s.TesterUserIds) > maxVideoCardTesters || len(s.Pool) > maxVideoCardPoolModels || len(s.Packs) > maxVideoCardPacks ||
		s.PurchaseValidDays < 1 || s.PurchaseValidDays > maxVideoCardValidDays ||
		s.GiftValidDays < 1 || s.GiftValidDays > maxVideoCardValidDays {
		return false
	}
	if slices.ContainsFunc(s.TesterUserIds, func(id int) bool { return id <= 0 }) {
		return false
	}
	models := map[string]bool{}
	for _, item := range s.Pool {
		name := strings.TrimSpace(item.Model)
		if name == "" || name != item.Model || models[name] || !validVideoCardCount(item.Cards) {
			return false
		}
		models[name] = true
		for resolution, cards := range item.ResolutionCards {
			if resolution == "" || resolution != strings.ToLower(strings.TrimSpace(resolution)) || !validVideoCardCount(cards) {
				return false
			}
		}
	}
	packs := map[int]bool{}
	for _, pack := range s.Packs {
		if pack.Cards < 1 || pack.Cards > operation_setting.MaxVideoCardPackCards || packs[pack.Cards] ||
			pack.PriceCNY < 0.01 || pack.PriceCNY > maxVideoCardPackCNY {
			return false
		}
		packs[pack.Cards] = true
	}
	return true
}

func (s videoCardSettings) options() (map[string]string, error) {
	testers := slices.Clone(s.TesterUserIds)
	slices.Sort(testers)
	testers = slices.Compact(testers)
	if testers == nil {
		testers = []int{}
	}
	pool := make(map[string]operation_setting.VideoCardPoolModel, len(s.Pool))
	for _, item := range s.Pool {
		pool[item.Model] = operation_setting.VideoCardPoolModel{Cards: item.Cards, ResolutionCards: item.ResolutionCards}
	}
	packs := slices.Clone(s.Packs)
	if packs == nil {
		packs = []operation_setting.VideoCardPack{}
	}
	slices.SortFunc(packs, func(a, b operation_setting.VideoCardPack) int { return a.Cards - b.Cards })
	options := map[string]string{
		"video_card_setting.enabled":             strconv.FormatBool(s.Enabled),
		"video_card_setting.purchase_valid_days": strconv.Itoa(s.PurchaseValidDays),
		"video_card_setting.gift_valid_days":     strconv.Itoa(s.GiftValidDays),
	}
	for key, value := range map[string]any{
		"video_card_setting.tester_user_ids": testers,
		"video_card_setting.pool":            pool,
		"video_card_setting.packs":           packs,
	} {
		encoded, err := common.Marshal(value)
		if err != nil {
			return nil, err
		}
		options[key] = string(encoded)
	}
	return options, nil
}

// GetVideoCardSettings returns the video card pool's settings and testers.
func GetVideoCardSettings(c *gin.Context) {
	common.ApiSuccess(c, currentVideoCardSettings())
}

// UpdateVideoCardSettings saves the video card pool's settings.
func UpdateVideoCardSettings(c *gin.Context) {
	var request videoCardSettings
	if err := common.DecodeJson(c.Request.Body, &request); err != nil || !request.valid() {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid video card settings"))
		return
	}
	options, err := request.options()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	for key, value := range options {
		if err := model.UpdateOption(key, value); err != nil {
			common.ApiError(c, err)
			return
		}
	}
	recordManageAudit(c, "video_card.settings", map[string]any{"enabled": request.Enabled, "testers": len(request.TesterUserIds)})
	common.ApiSuccess(c, currentVideoCardSettings())
}

// videoCardCostDays is how far back the cost overview looks.
const videoCardCostDays = 90

type videoCardPackCost struct {
	Cards    int     `json:"cards"`
	PriceCNY float64 `json:"price_cny"`
	Quota    int     `json:"quota"`
}

// GetVideoCardCosts returns what the videos paid with cards cost at the
// supplier, by model and resolution, and what the saved packs sell cards for.
func GetVideoCardCosts(c *gin.Context) {
	models, err := model.GetVideoCardCostStats(common.GetTimestamp() - videoCardCostDays*24*3600)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	packs := []videoCardPackCost{}
	for _, pack := range operation_setting.GetVideoCardSetting().Packs {
		quota, err := model.VideoCardPackQuota(pack)
		if err != nil {
			continue
		}
		packs = append(packs, videoCardPackCost{Cards: pack.Cards, PriceCNY: pack.PriceCNY, Quota: quota})
	}
	common.ApiSuccess(c, gin.H{"days": videoCardCostDays, "models": models, "packs": packs})
}

type videoCardAdjustRequest struct {
	UserId  int    `json:"user_id"`
	Cards   int    `json:"cards"`
	WebOnly bool   `json:"web_only"`
	Note    string `json:"note"`
}

// GrantVideoCards hands a user video cards for free.
func GrantVideoCards(c *gin.Context) {
	var request videoCardAdjustRequest
	if err := common.DecodeJson(c.Request.Body, &request); err != nil || request.UserId <= 0 ||
		request.Cards < 1 || request.Cards > operation_setting.MaxVideoCardPackCards || len(request.Note) > maxVideoCardNoteLength {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	batch, err := model.GrantVideoCards(request.UserId, request.Cards, request.WebOnly, c.GetInt("id"), strings.TrimSpace(request.Note))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAuditFor(c, request.UserId, "video_card.grant", map[string]any{"id": request.UserId, "cards": request.Cards, "web_only": request.WebOnly})
	common.ApiSuccess(c, batch)
}

// DeductVideoCards takes video cards back from a user.
func DeductVideoCards(c *gin.Context) {
	var request videoCardAdjustRequest
	if err := common.DecodeJson(c.Request.Body, &request); err != nil || request.UserId <= 0 || request.Cards < 1 {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	err := model.DeductVideoCards(request.UserId, request.Cards)
	if errors.Is(err, model.ErrVideoCardsInsufficient) {
		common.ApiErrorT(c, "The user does not have that many video cards")
		return
	}
	if err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAuditFor(c, request.UserId, "video_card.deduct", map[string]any{"id": request.UserId, "cards": request.Cards})
	common.ApiSuccess(c, nil)
}

// GetUserVideoCards returns one user's card batches and latest movements.
func GetUserVideoCards(c *gin.Context) {
	userId, err := strconv.Atoi(c.Param("id"))
	if err != nil || userId <= 0 {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	batches, err := model.GetVideoCardBatches(userId)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	logs, _, err := model.GetVideoCardLogs(userId, 0, 50)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"batches": batches, "logs": logs})
}
