package controller

import (
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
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
	Cards        int     `json:"cards"`
	PriceCNY     float64 `json:"price_cny"`
	PriceUSD     float64 `json:"price_usd"`
	Quota        int     `json:"quota"`
	NewUserBonus int     `json:"new_user_bonus,omitempty"`
	USDTBonus    int     `json:"usdt_bonus,omitempty"`
	Recommended  bool    `json:"recommended,omitempty"`
}

func videoCardPoolItems(setting *operation_setting.VideoCardSetting) []videoCardPoolItem {
	items := make([]videoCardPoolItem, 0, len(setting.Pool))
	for name, poolModel := range setting.Pool {
		items = append(items, videoCardPoolItem{Model: name, Cards: poolModel.Cards, ResolutionCards: poolModel.ResolutionCards})
	}
	slices.SortFunc(items, func(a, b videoCardPoolItem) int { return strings.Compare(a.Model, b.Model) })
	return items
}

// videoCardPackItems lists the packs with the extra cards this user would get.
func videoCardPackItems(setting *operation_setting.VideoCardSetting, partner bool, newUser bool) []videoCardPackItem {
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
		price, err := model.VideoCardPackUSD(pack)
		if err != nil {
			continue
		}
		item := videoCardPackItem{Cards: pack.Cards, PriceCNY: pack.PriceCNY, PriceUSD: price.InexactFloat64(), Quota: quota, Recommended: pack.Recommended}
		if !partner {
			item.USDTBonus = pack.USDTBonus
		}
		if newUser {
			item.NewUserBonus = pack.NewUserBonus
		}
		items = append(items, item)
	}
	return items
}

// videoCardPayMethods lists how a pack can be paid for now.
func videoCardPayMethods() []string {
	methods := []string{}
	if isStripeTopUpEnabled() {
		methods = append(methods, model.PaymentMethodStripe)
	}
	if service.CanStartUSDTTopUp() {
		methods = append(methods, model.PaymentMethodUSDT)
	}
	return methods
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
	// A failed lookup only hides the new-user cards; the payment checks again.
	newUserEndsAt, err := model.VideoCardNewUserOfferEndsAt(userId)
	if err != nil || newUserEndsAt <= common.GetTimestamp() {
		newUserEndsAt = 0
	}
	common.ApiSuccess(c, gin.H{
		"open":                true,
		"cards":               cards,
		"api_cards":           apiCards,
		"batches":             batches,
		"pool":                videoCardPoolItems(setting),
		"packs":               videoCardPackItems(setting, isPartnerUser(c), newUserEndsAt > 0),
		"pay_methods":         videoCardPayMethods(),
		"new_user_ends_at":    newUserEndsAt,
		"purchase_valid_days": setting.ValidDays(false),
		// Where codes are sold, for paying with what the checkout lacks.
		"code_shop_url": common.TopUpLink,
		"code_enabled":  operation_setting.IsPaymentComplianceConfirmed(),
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

type videoCardPurchaseRequest struct {
	Cards int `json:"cards"`
	// Quota is the price the user was shown; a pack repriced since is refused.
	Quota         int    `json:"quota"`
	PaymentMethod string `json:"payment_method"`
	// ReturnPage names the console page the payment was started from.
	ReturnPage string `json:"return_page"`
}

// PurchaseVideoCards opens a checkout for a pack. Packs are paid for with
// money only, never from the wallet balance.
func PurchaseVideoCards(c *gin.Context) {
	userId := c.GetInt("id")
	setting := operation_setting.GetVideoCardSetting()
	if !setting.OpenTo(userId) {
		paymentError(c, common.NewMessage("Video cards are not available for your account"))
		return
	}
	var request videoCardPurchaseRequest
	if err := common.DecodeJson(c.Request.Body, &request); err != nil {
		paymentError(c, common.NewMessage("Invalid parameters"))
		return
	}
	pack, ok := setting.Pack(request.Cards)
	if !ok {
		paymentError(c, common.NewMessage("This video card pack is no longer on offer"))
		return
	}
	if quota, err := model.VideoCardPackQuota(pack); err != nil || quota != request.Quota {
		paymentError(c, common.NewMessage("The price of this video card pack has changed. Refresh the page and try again"))
		return
	}
	paths, ok := videoCardReturnPaths[request.ReturnPage]
	if !ok {
		paths = videoCardReturnPaths["video-cards"]
	}
	successURL, cancelURL := paymentReturnPath(paths[0]), paymentReturnPath(paths[1])

	result := &service.USDTPayResult{}
	var err error
	switch {
	case request.PaymentMethod == model.PaymentMethodStripe && isStripeTopUpEnabled():
		result.PayLink, err = startStripeVideoCards(userId, pack, successURL, cancelURL)
	case request.PaymentMethod == model.PaymentMethodUSDT && service.CanStartUSDTTopUp():
		result, err = service.StartUSDTVideoCards(c.Request.Context(), userId, pack, successURL)
	default:
		err = common.NewMessage("Unsupported payment channel")
	}
	if err != nil {
		var message *common.Message
		if errors.As(err, &message) {
			paymentError(c, err)
			return
		}
		logger.LogError(c.Request.Context(), common.LogText("failed to start video card payment user_id=%d cards=%d method=%s error=%q", userId, pack.Cards, request.PaymentMethod, err.Error()))
		paymentError(c, common.NewMessage("Failed to start payment"))
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "success", "data": gin.H{"pay_link": result.PayLink, "reused": result.Reused}})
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
		if !pack.Valid() || packs[pack.Cards] ||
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
