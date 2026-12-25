package controller

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestVideoCardRedemptionCodesFollowThePack(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(&model.Redemption{}, &model.User{}, &model.Log{}))
	previousDB, previousLogDB := model.DB, model.LOG_DB
	payment, cards := operation_setting.GetPaymentSetting(), operation_setting.GetVideoCardSetting()
	previousPayment, previousCards, previousRate := *payment, *cards, operation_setting.USDExchangeRate
	model.DB, model.LOG_DB = db, db
	payment.ComplianceConfirmed, payment.ComplianceTermsVersion = true, operation_setting.CurrentComplianceTermsVersion
	cards.Packs = []operation_setting.VideoCardPack{{Cards: 30, PriceUSD: 20}}
	operation_setting.USDExchangeRate = 5
	t.Cleanup(func() {
		model.DB, model.LOG_DB = previousDB, previousLogDB
		*payment, *cards, operation_setting.USDExchangeRate = previousPayment, previousCards, previousRate
		require.NoError(t, sqlDB.Close())
	})
	call := func(handler gin.HandlerFunc, body string) string {
		recorder := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(recorder)
		c.Request = httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body))
		c.Request.Header.Set("Content-Type", "application/json")
		c.Set("id", 1)
		handler(c)
		return recorder.Body.String()
	}
	price := int(20 * common.QuotaPerUnit)

	assert.Contains(t, call(GetRedemptionVideoCardPacks, ""), fmt.Sprintf(`{"cards":30,"quota":%d}`, price))
	for name, body := range map[string]string{
		"a pack not on sale":     fmt.Sprintf(`{"name":"a","count":1,"quota":%d,"video_cards":31}`, price),
		"a price since changed":  fmt.Sprintf(`{"name":"a","count":1,"quota":%d,"video_cards":30}`, price-1),
		"a negative card number": fmt.Sprintf(`{"name":"a","count":1,"quota":%d,"video_cards":-30}`, price),
	} {
		assert.Contains(t, call(AddRedemption, body), `"success":false`, name)
	}
	var count int64
	require.NoError(t, db.Model(&model.Redemption{}).Count(&count).Error)
	assert.Zero(t, count)

	assert.Contains(t, call(AddRedemption, fmt.Sprintf(`{"name":"a","count":2,"quota":%d,"video_cards":30}`, price)), `"success":true`)
	var codes []model.Redemption
	require.NoError(t, db.Find(&codes).Error)
	require.Len(t, codes, 2)
	assert.Equal(t, 30, codes[0].VideoCards)
	assert.Equal(t, price, codes[0].Quota)

	// An edit renames the code; what it brings stays.
	assert.Contains(t, call(UpdateRedemption, fmt.Sprintf(`{"id":%d,"name":"b","quota":7,"video_cards":900}`, codes[0].Id)), `"success":true`)
	var edited model.Redemption
	require.NoError(t, db.First(&edited, codes[0].Id).Error)
	assert.Equal(t, "b", edited.Name)
	assert.Equal(t, price, edited.Quota)
	assert.Equal(t, 30, edited.VideoCards)
}

func TestVideoCardsOpenToAllNeedsSomethingToBuyAndSpend(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(&model.Option{}, &model.User{}, &model.Log{}, &model.VideoCardBatch{}))
	cards := operation_setting.GetVideoCardSetting()
	previousDB, previousLogDB, previousCards, previousOptions, previousRate := model.DB, model.LOG_DB, *cards, common.OptionMap, operation_setting.USDExchangeRate
	model.DB, model.LOG_DB, common.OptionMap, operation_setting.USDExchangeRate = db, db, map[string]string{}, 5
	cards.OpenToAll = false
	t.Cleanup(func() {
		model.DB, model.LOG_DB, common.OptionMap = previousDB, previousLogDB, previousOptions
		*cards, operation_setting.USDExchangeRate = previousCards, previousRate
		require.NoError(t, sqlDB.Close())
	})
	put := func(handler gin.HandlerFunc, body string) string {
		recorder := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(recorder)
		c.Request = httptest.NewRequest(http.MethodPut, "/", strings.NewReader(body))
		c.Set("id", 1)
		handler(c)
		return recorder.Body.String()
	}
	save := func(enabled bool, packs string) string {
		return put(UpdateVideoCardSettings, fmt.Sprintf(
			`{"enabled":%t,"open_to_all":true,"tester_user_ids":[],"wallet_user_ids":[9,3,9],"stop_at_loss":true,"packs":%s,"purchase_valid_days":90,"gift_valid_days":30}`,
			enabled, packs))
	}
	savePool := func(pool string) string {
		return put(UpdateVideoCardPool, `{"pool":`+pool+`}`)
	}
	const pool, nothingOffered = `[{"model":"flat","cards":0,"resolution_cards":{"720p":1}}]`, `[{"model":"flat","cards":0,"resolution_cards":{"720p":0}}]`
	const packs = `[{"cards":30,"price_usd":19.99},{"cards":10,"price_cny":50.01}]`

	require.Contains(t, savePool(`[]`), `"success":true`)
	assert.Contains(t, save(true, packs), `"success":false`, "an empty card pool")
	require.Contains(t, savePool(nothingOffered), `"success":true`)
	assert.Contains(t, save(true, packs), `"success":false`, "no model on offer")
	require.Contains(t, savePool(pool), `"success":true`)
	assert.Contains(t, save(false, packs), `"success":false`, "switched off")
	assert.Contains(t, save(true, `[]`), `"success":false`, "no pack on sale")
	assert.Contains(t, save(true, `[{"cards":30}]`), `"success":false`, "a pack without a price")
	assert.False(t, cards.OpenToAll)
	visitorSees := func() string { return put(GetVideoCardOffer, "") }
	assert.JSONEq(t, `{"success":true,"message":"","data":{"open":false,"testing":true}}`, visitorSees(), "nothing of the pool in internal testing")

	assert.Contains(t, save(true, packs), `"success":true`)
	assert.True(t, cards.OpenToEveryone())
	assert.Contains(t, visitorSees(), `"open":true`)
	assert.Contains(t, visitorSees(), `{"model":"flat","cards":0,"resolution_cards":{"720p":1}}`)
	assert.NotContains(t, visitorSees(), `"batches"`, "a visitor holds no cards")
	assert.Equal(t, 1, cards.Pool["flat"].ResolutionCards["720p"], "saving the settings leaves the pool alone")
	assert.Equal(t, []operation_setting.VideoCardPack{{Cards: 10, PriceUSD: 10.01}, {Cards: 30, PriceUSD: 19.99}}, cards.Packs,
		"packs are kept in dollars, one priced in yuan at what it cost at checkout")
	for name, body := range map[string]string{"an empty pool": `[]`, "nothing on offer": nothingOffered, "no pool at all": `null`} {
		assert.Contains(t, savePool(body), `"success":false`, name)
	}
	assert.Equal(t, 1, cards.Pool["flat"].ResolutionCards["720p"], "a pool open to all keeps something on offer")
	assert.True(t, cards.StopAtLoss)
	require.Contains(t, savePool(`[{"model":"flat","cards":1},{"model":"new","cards":0,"testers_only":true}]`), `"success":true`)
	assert.Equal(t, map[string]operation_setting.VideoCardPoolModel{"flat": {Cards: 1}, "new": {TestersOnly: true}}, cards.Pool,
		"a model may join before its cards per video are known")
	assert.Equal(t, []int{3, 9}, cards.WalletUserIds)
}
