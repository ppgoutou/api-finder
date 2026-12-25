package controller

import (
	"errors"
	"maps"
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
	"github.com/shopspring/decimal"
)

const (
	maxVideoCardTesters    = 500
	maxVideoCardWalletIds  = 5000
	maxVideoCardPoolModels = 200
	maxVideoCardPacks      = 12
	maxVideoCardValidDays  = 3650
	maxVideoCardPackUSD    = 10000
	maxVideoCardTakes      = 1000
	maxVideoCardNoteLength = 200

	videoCardOpenToAllKey = "video_card_setting.open_to_all"
)

type videoCardPoolItem struct {
	Model           string         `json:"model"`
	Cards           int            `json:"cards"`
	ResolutionCards map[string]int `json:"resolution_cards,omitempty"`
	TestersOnly     bool           `json:"testers_only,omitempty"`
}

// offers reports whether cards pay for any video of the model.
func (item videoCardPoolItem) offers() bool {
	if item.Cards > 0 {
		return true
	}
	for _, cards := range item.ResolutionCards {
		if cards > 0 {
			return true
		}
	}
	return false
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
		items = append(items, videoCardPoolItem{Model: name, Cards: poolModel.Cards, ResolutionCards: poolModel.ResolutionCards, TestersOnly: poolModel.TestersOnly})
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
		item := videoCardPackItem{Cards: pack.Cards, PriceCNY: price.Mul(decimal.NewFromFloat(operation_setting.USDExchangeRate)).Round(2).InexactFloat64(), PriceUSD: price.InexactFloat64(), Quota: quota, Recommended: pack.Recommended}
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
	if !model.VideoCardsOpenTo(userId) {
		common.ApiSuccess(c, gin.H{"open": false, "testing": !setting.OpenToEveryone()})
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
	offer := videoCardOffer(setting, isPartnerUser(c), newUserEndsAt > 0)
	offer["cards"] = cards
	offer["api_cards"] = apiCards
	offer["batches"] = batches
	offer["new_user_ends_at"] = newUserEndsAt
	common.ApiSuccess(c, offer)
}

// GetVideoCardOffer shows a visitor who is not signed in what video cards are:
// the pool they pay for and the packs on offer, once they are open to everyone.
func GetVideoCardOffer(c *gin.Context) {
	setting := operation_setting.GetVideoCardSetting()
	if !setting.OpenToEveryone() {
		common.ApiSuccess(c, gin.H{"open": false, "testing": true})
		return
	}
	common.ApiSuccess(c, videoCardOffer(setting, false, false))
}

// videoCardOffer is the part of the card page that is the same for everyone.
func videoCardOffer(setting *operation_setting.VideoCardSetting, partner bool, newUser bool) gin.H {
	// A model whose cards per video are not set yet is not on offer.
	pool := slices.DeleteFunc(videoCardPoolItems(setting), func(item videoCardPoolItem) bool { return !item.offers() })
	for i := range pool {
		pool[i].TestersOnly = false
	}
	return gin.H{
		"open":                true,
		"testing":             !setting.OpenToEveryone(),
		"pool":                pool,
		"packs":               videoCardPackItems(setting, partner, newUser),
		"pay_methods":         videoCardPayMethods(),
		"purchase_valid_days": setting.ValidDays(false),
		// Where codes are sold, for paying with what the checkout lacks.
		"code_shop_url":   common.TopUpLink,
		"code_shop_items": operation_setting.CodeShopItems(true),
		"code_enabled":    operation_setting.IsPaymentComplianceConfirmed(),
	}
}

// GetVideoCardLogs returns a page of the signed-in user's card movements.
func GetVideoCardLogs(c *gin.Context) {
	userId := c.GetInt("id")
	if !model.VideoCardsOpenTo(userId) {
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
	if !model.VideoCardsOpenTo(userId) {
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
		paths = videoCardReturnPaths["wallet"]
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
	Enabled       bool  `json:"enabled"`
	OpenToAll     bool  `json:"open_to_all"`
	TesterUserIds []int `json:"tester_user_ids"`
	WalletUserIds []int `json:"wallet_user_ids"`
	StopAtLoss    bool  `json:"stop_at_loss"`
	// Pool is saved on its own, from the model list.
	Pool              []videoCardPoolItem               `json:"pool"`
	Packs             []operation_setting.VideoCardPack `json:"packs"`
	PurchaseValidDays int                               `json:"purchase_valid_days"`
	GiftValidDays     int                               `json:"gift_valid_days"`
	// Testers describes TesterUserIds for the settings page; it is not saved.
	Testers []videoCardTester `json:"testers,omitempty"`
	// Models are the per-video models on sale, which the pool is picked from;
	// they are not saved either.
	Models []videoCardPoolCandidate `json:"models,omitempty"`
	// CNYPerUSD is the rate supply costs in yuan are set against pack prices at.
	CNYPerUSD float64 `json:"cny_per_usd,omitempty"`
}

// videoCardPoolCandidate is a model the pool may take in, with what it costs.
type videoCardPoolCandidate struct {
	model.PerVideoModel
	// Costs are per resolution, one entry without a name for a model that has
	// no choice of resolution; a resolution whose cost is unknown is left out.
	Costs            []videoCardSupplyCost `json:"costs"`
	MinMarginPercent float64               `json:"min_margin_percent"`
}

// videoCardSupplyCost is what one video costs in yuan on the cheapest and the
// dearest supply line.
type videoCardSupplyCost struct {
	Resolution string  `json:"resolution"`
	LowCNY     float64 `json:"low_cny"`
	HighCNY    float64 `json:"high_cny"`
}

func videoCardPoolCandidates() []videoCardPoolCandidate {
	candidates := []videoCardPoolCandidate{}
	rate := operation_setting.USDExchangeRate
	for _, offered := range model.PerVideoModels(model.GetPricing()) {
		candidate := videoCardPoolCandidate{PerVideoModel: offered, Costs: []videoCardSupplyCost{},
			MinMarginPercent: model.VideoCardMinMargin(offered.Model) * 100}
		resolutions := offered.Resolutions
		if len(resolutions) == 0 {
			resolutions = []string{""}
		}
		for _, resolution := range resolutions {
			low, high, ok := model.VideoCardSupplyCosts(offered.Model, resolution)
			if !ok || rate <= 0 {
				continue
			}
			candidate.Costs = append(candidate.Costs, videoCardSupplyCost{Resolution: resolution, LowCNY: low * rate, HighCNY: high * rate})
		}
		candidates = append(candidates, candidate)
	}
	return candidates
}

func currentVideoCardSettings() videoCardSettings {
	setting := operation_setting.GetVideoCardSetting()
	settings := videoCardSettings{
		Enabled:           setting.Enabled,
		OpenToAll:         setting.OpenToAll,
		TesterUserIds:     slices.Clone(setting.TesterUserIds),
		WalletUserIds:     slices.Clone(setting.WalletUserIds),
		StopAtLoss:        setting.StopAtLoss,
		Pool:              videoCardPoolItems(setting),
		Packs:             videoCardPacksInUSD(setting.Packs),
		PurchaseValidDays: setting.ValidDays(false),
		GiftValidDays:     setting.ValidDays(true),
		Testers:           make([]videoCardTester, 0, len(setting.TesterUserIds)),
		Models:            videoCardPoolCandidates(),
		CNYPerUSD:         operation_setting.USDExchangeRate,
	}
	if settings.TesterUserIds == nil {
		settings.TesterUserIds = []int{}
	}
	if settings.WalletUserIds == nil {
		settings.WalletUserIds = []int{}
	}
	for _, id := range setting.TesterUserIds {
		tester := videoCardTester{Id: id}
		tester.Username, _ = model.GetUsernameById(id, false)
		tester.Cards, _ = model.CountVideoCards(id, true)
		settings.Testers = append(settings.Testers, tester)
	}
	return settings
}

// videoCardPacksInUSD is the packs by number of cards, each priced in dollars.
func videoCardPacksInUSD(packs []operation_setting.VideoCardPack) []operation_setting.VideoCardPack {
	priced := append([]operation_setting.VideoCardPack{}, packs...)
	for i := range priced {
		priced[i].PriceUSD, priced[i].PriceCNY = priced[i].USD().InexactFloat64(), 0
	}
	slices.SortFunc(priced, func(a, b operation_setting.VideoCardPack) int { return a.Cards - b.Cards })
	return priced
}

func validVideoCardCount(cards int) bool {
	return cards >= 0 && cards <= operation_setting.MaxVideoCardsPerVideo
}

func (s videoCardSettings) valid() bool {
	if len(s.TesterUserIds) > maxVideoCardTesters || len(s.WalletUserIds) > maxVideoCardWalletIds || len(s.Packs) > maxVideoCardPacks ||
		s.PurchaseValidDays < 1 || s.PurchaseValidDays > maxVideoCardValidDays ||
		s.GiftValidDays < 1 || s.GiftValidDays > maxVideoCardValidDays {
		return false
	}
	if slices.ContainsFunc(slices.Concat(s.TesterUserIds, s.WalletUserIds), func(id int) bool { return id <= 0 }) {
		return false
	}
	packs := map[int]bool{}
	for _, pack := range s.Packs {
		if !pack.Valid() || packs[pack.Cards] || pack.USD().GreaterThan(decimal.NewFromInt(maxVideoCardPackUSD)) {
			return false
		}
		packs[pack.Cards] = true
	}
	return true
}

func validVideoCardPool(pool []videoCardPoolItem) bool {
	if len(pool) > maxVideoCardPoolModels {
		return false
	}
	models := map[string]bool{}
	for _, item := range pool {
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
	return true
}

// videoCardPoolOffers reports whether cards pay for any video of the pool.
func videoCardPoolOffers(pool []videoCardPoolItem) bool {
	return slices.ContainsFunc(pool, videoCardPoolItem.offers)
}

// sortedUserIds is the IDs in order, each once.
func sortedUserIds(ids []int) []int {
	sorted := append([]int{}, ids...)
	slices.Sort(sorted)
	return slices.Compact(sorted)
}

func (s videoCardSettings) options() (map[string]string, error) {
	options := map[string]string{
		"video_card_setting.enabled":             strconv.FormatBool(s.Enabled),
		videoCardOpenToAllKey:                    strconv.FormatBool(s.OpenToAll),
		"video_card_setting.stop_at_loss":        strconv.FormatBool(s.StopAtLoss),
		"video_card_setting.purchase_valid_days": strconv.Itoa(s.PurchaseValidDays),
		"video_card_setting.gift_valid_days":     strconv.Itoa(s.GiftValidDays),
	}
	for key, value := range map[string]any{
		"video_card_setting.tester_user_ids": sortedUserIds(s.TesterUserIds),
		"video_card_setting.wallet_user_ids": sortedUserIds(s.WalletUserIds),
		"video_card_setting.packs":           videoCardPacksInUSD(s.Packs),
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

// UpdateVideoCardSettings saves the video card settings but the pool's models.
func UpdateVideoCardSettings(c *gin.Context) {
	var request videoCardSettings
	if err := common.DecodeJson(c.Request.Body, &request); err != nil || !request.valid() {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid video card settings"))
		return
	}
	// Opening to all takes the pool's per-video prices away, so customers must
	// be able to get cards and to spend them.
	offered := videoCardPoolOffers(videoCardPoolItems(operation_setting.GetVideoCardSetting()))
	if request.OpenToAll && (!request.Enabled || len(request.Packs) == 0 || !offered) {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Before opening video cards to everyone, turn them on, put a model in the pool and add a pack"))
		return
	}
	options, err := request.options()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	// The pool opens last: the customers listed to keep wallet billing and the
	// packs must be in place by then.
	keys := slices.DeleteFunc(slices.Sorted(maps.Keys(options)), func(key string) bool { return key == videoCardOpenToAllKey })
	for _, key := range append(keys, videoCardOpenToAllKey) {
		if err := model.UpdateOption(key, options[key]); err != nil {
			common.ApiError(c, err)
			return
		}
	}
	recordManageAudit(c, "video_card.settings", map[string]any{"enabled": request.Enabled, "open_to_all": request.OpenToAll, "testers": len(request.TesterUserIds)})
	common.ApiSuccess(c, currentVideoCardSettings())
}

type videoCardPoolRequest struct {
	Pool []videoCardPoolItem `json:"pool"`
}

// UpdateVideoCardPool saves which models cards pay for, and how many a video takes.
func UpdateVideoCardPool(c *gin.Context) {
	var request videoCardPoolRequest
	if err := common.DecodeJson(c.Request.Body, &request); err != nil || request.Pool == nil || !validVideoCardPool(request.Pool) {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid video card settings"))
		return
	}
	if operation_setting.GetVideoCardSetting().OpenToAll && !videoCardPoolOffers(request.Pool) {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Video cards are open to everyone, so at least one model must stay on offer for them"))
		return
	}
	pool := make(map[string]operation_setting.VideoCardPoolModel, len(request.Pool))
	for _, item := range request.Pool {
		pool[item.Model] = operation_setting.VideoCardPoolModel{Cards: item.Cards, ResolutionCards: item.ResolutionCards, TestersOnly: item.TestersOnly}
	}
	encoded, err := common.Marshal(pool)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if err := model.UpdateOption("video_card_setting.pool", string(encoded)); err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "video_card.pool", map[string]any{"models": strings.Join(slices.Sorted(maps.Keys(pool)), ", ")})
	common.ApiSuccess(c, currentVideoCardSettings())
}

// videoCardCallerDays is how far back the search for API customers looks.
const videoCardCallerDays = 30

type videoCardAPICaller struct {
	model.ModelAPICaller
	Username string `json:"username"`
}

// GetVideoCardAPICallers lists the customers who lately called the pool's
// models through an API key, to keep them on wallet billing when the pool opens
// to all. Testers and partners are left out: neither needs to be listed.
func GetVideoCardAPICallers(c *gin.Context) {
	setting := operation_setting.GetVideoCardSetting()
	found, err := model.GetModelAPICallers(slices.Collect(maps.Keys(setting.Pool)), common.GetTimestamp()-videoCardCallerDays*24*3600, maxVideoCardWalletIds)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	callers := []videoCardAPICaller{}
	for _, caller := range found {
		if slices.Contains(setting.TesterUserIds, caller.UserId) {
			continue
		}
		user, err := model.GetUserCache(caller.UserId)
		if err != nil {
			// A deleted account calls nothing any more.
			continue
		}
		if _, partner := operation_setting.GetPartnerPricing(user.Group); partner {
			continue
		}
		callers = append(callers, videoCardAPICaller{ModelAPICaller: caller, Username: user.Username})
	}
	common.ApiSuccess(c, gin.H{"days": videoCardCallerDays, "callers": callers})
}

// videoCardCostDays is how far back the cost overview looks.
const videoCardCostDays = 90

type videoCardPackCost struct {
	Cards    int     `json:"cards"`
	PriceUSD float64 `json:"price_usd"`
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
		packs = append(packs, videoCardPackCost{Cards: pack.Cards, PriceUSD: pack.USD().InexactFloat64(), Quota: quota})
	}
	common.ApiSuccess(c, gin.H{"days": videoCardCostDays, "models": models, "packs": packs})
}

type videoCardGrantRequest struct {
	UserId  int    `json:"user_id"`
	Cards   int    `json:"cards"`
	WebOnly bool   `json:"web_only"`
	Note    string `json:"note"`
}

// GrantVideoCards hands a user video cards for free.
func GrantVideoCards(c *gin.Context) {
	var request videoCardGrantRequest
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

type videoCardDeductRequest struct {
	UserId int `json:"user_id"`
	// Takes are the batches the administrator was shown, so that nothing else
	// is taken when the user's cards have changed since.
	Takes []model.VideoCardTake `json:"takes"`
}

// DeductVideoCards takes video cards back from a user.
func DeductVideoCards(c *gin.Context) {
	var request videoCardDeductRequest
	if err := common.DecodeJson(c.Request.Body, &request); err != nil || request.UserId <= 0 || len(request.Takes) == 0 || len(request.Takes) > maxVideoCardTakes ||
		slices.ContainsFunc(request.Takes, func(take model.VideoCardTake) bool {
			return take.BatchId <= 0 || take.Cards < 1 || take.Cards > operation_setting.MaxVideoCardPackCards
		}) {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	cards := 0
	for _, take := range request.Takes {
		cards += take.Cards
	}
	err := model.DeductVideoCards(request.UserId, request.Takes)
	if errors.Is(err, model.ErrVideoCardsInsufficient) {
		common.ApiErrorT(c, "The user's video cards have changed since. Check them again")
		return
	}
	if err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAuditFor(c, request.UserId, "video_card.deduct", map[string]any{"id": request.UserId, "cards": cards})
	common.ApiSuccess(c, nil)
}

// GetUserVideoCards returns one user's name, card batches and latest movements.
func GetUserVideoCards(c *gin.Context) {
	userId, err := strconv.Atoi(c.Param("id"))
	if err != nil || userId <= 0 {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	user, err := model.GetUserById(userId, false)
	if err != nil {
		common.ApiErrorT(c, "User does not exist")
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
	common.ApiSuccess(c, gin.H{"username": user.Username, "batches": batches, "logs": logs})
}
