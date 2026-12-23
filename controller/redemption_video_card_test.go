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
	cards.Packs = []operation_setting.VideoCardPack{{Cards: 30, PriceCNY: 100}}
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
	previousDB, previousLogDB, previousCards, previousOptions := model.DB, model.LOG_DB, *cards, common.OptionMap
	model.DB, model.LOG_DB, common.OptionMap = db, db, map[string]string{}
	t.Cleanup(func() {
		model.DB, model.LOG_DB, common.OptionMap = previousDB, previousLogDB, previousOptions
		*cards = previousCards
		require.NoError(t, sqlDB.Close())
	})
	save := func(enabled bool, pool, packs string) string {
		recorder := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(recorder)
		c.Request = httptest.NewRequest(http.MethodPut, "/", strings.NewReader(fmt.Sprintf(
			`{"enabled":%t,"open_to_all":true,"tester_user_ids":[],"wallet_user_ids":[9,3,9],"stop_at_loss":true,"pool":%s,"packs":%s,"purchase_valid_days":90,"gift_valid_days":30}`,
			enabled, pool, packs)))
		c.Set("id", 1)
		UpdateVideoCardSettings(c)
		return recorder.Body.String()
	}
	const pool, packs = `[{"model":"flat","cards":0,"resolution_cards":{"720p":1}}]`, `[{"cards":30,"price_cny":100}]`

	for name, body := range map[string]string{
		"switched off":       save(false, pool, packs),
		"no model on offer":  save(true, `[{"model":"flat","cards":0,"resolution_cards":{"720p":0}}]`, packs),
		"no pack on sale":    save(true, pool, `[]`),
		"an empty card pool": save(true, `[]`, packs),
	} {
		assert.Contains(t, body, `"success":false`, name)
	}
	assert.False(t, cards.OpenToAll)

	assert.Contains(t, save(true, pool, packs), `"success":true`)
	assert.True(t, cards.OpenToEveryone())
	assert.True(t, cards.StopAtLoss)
	assert.Equal(t, []int{3, 9}, cards.WalletUserIds)
}
