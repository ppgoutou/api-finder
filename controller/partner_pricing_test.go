package controller

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func putPartnerPricing(t *testing.T, body string) *httptest.ResponseRecorder {
	t.Helper()
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodPut, "/api/models/partner_pricing", strings.NewReader(body))
	c.Set("id", 1)
	c.Set("role", common.RoleRootUser)
	SetPartnerPricing(c)
	return recorder
}

// Each partner price is saved on its own: adding never replaces an existing
// one, an edit made from an outdated copy is refused, and the report counts
// the users each partner price applies to.
func TestPartnerPricingIsSavedPerGroupAgainstThePriceItWasEditedFrom(t *testing.T) {
	gin.SetMode(gin.TestMode)
	db := setupManageUserTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.Option{}))
	previousRatios := ratio_setting.GroupRatio2JSONString()
	previousPartners := operation_setting.GetPartnerPricingSetting().Groups
	previousOptions := common.OptionMap
	common.OptionMap = map[string]string{}
	t.Cleanup(func() {
		common.OptionMap = previousOptions
		require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(previousRatios))
		operation_setting.GetPartnerPricingSetting().Groups = previousPartners
	})
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1,"bigco":1,"smallco":1}`))
	operation_setting.GetPartnerPricingSetting().Groups = map[string]operation_setting.PartnerPricing{}
	for i, group := range []string{"bigco", "bigco", "smallco", "default"} {
		require.NoError(t, db.Create(&model.User{Username: "partner-user-" + string(rune('a'+i)), AffCode: "partner-aff-" + string(rune('a'+i)), Group: group}).Error)
	}

	created := putPartnerPricing(t, `{"group":"bigco","pricing":{"margin":0.28,"channel_group":"default"},"previous":null}`)
	require.Equal(t, http.StatusOK, created.Code, created.Body.String())
	created = putPartnerPricing(t, `{"group":"smallco","pricing":{"margin":0.3,"channel_group":"default"},"previous":null}`)
	require.Equal(t, http.StatusOK, created.Code, created.Body.String())

	again := putPartnerPricing(t, `{"group":"bigco","pricing":{"margin":0.1,"channel_group":"default"},"previous":null}`)
	assert.Equal(t, http.StatusConflict, again.Code)

	edited := putPartnerPricing(t, `{"group":"bigco","pricing":{"margin":0.25,"channel_group":"default","standard_models":["b","a"]},"previous":{"margin":0.28,"channel_group":"default"}}`)
	require.Equal(t, http.StatusOK, edited.Code, edited.Body.String())

	stale := putPartnerPricing(t, `{"group":"bigco","pricing":{"margin":0.5,"channel_group":"default"},"previous":{"margin":0.28,"channel_group":"default"}}`)
	assert.Equal(t, http.StatusConflict, stale.Code)

	// Previous matches regardless of the order of standard-price models.
	removed := putPartnerPricing(t, `{"group":"bigco","pricing":null,"previous":{"margin":0.25,"channel_group":"default","standard_models":["a","b"]}}`)
	require.Equal(t, http.StatusOK, removed.Code, removed.Body.String())

	groups := operation_setting.GetPartnerPricingSetting().Groups
	assert.NotContains(t, groups, "bigco")
	assert.Equal(t, 0.3, groups["smallco"].Margin)

	counts, err := model.CountUsersByGroup([]string{"bigco", "smallco", "nobody"})
	require.NoError(t, err)
	assert.Equal(t, map[string]int64{"bigco": 2, "smallco": 1}, counts)
}
