package controller

import (
	"cmp"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestGetWelcomeGiftOffersAFirstVideoUntilTheUserIsCharged(t *testing.T) {
	db := setupManageUserTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.WelcomeGiftDraw{}))
	gin.SetMode(gin.TestMode)

	status := func(userID int) map[string]any {
		recorder := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(recorder)
		c.Request = httptest.NewRequest(http.MethodGet, "/api/user/welcome-gift", nil)
		c.Set("id", userID)
		GetWelcomeGift(c)
		var body struct {
			Success bool           `json:"success"`
			Data    map[string]any `json:"data"`
		}
		require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &body))
		require.True(t, body.Success)
		return body.Data
	}

	cases := []struct {
		name      string
		drawn     bool
		kind      string
		usedQuota int
		want      bool
	}{
		{name: "drew and never charged", drawn: true, usedQuota: 0, want: true},
		{name: "drew video cards, which do not pay for the sample", drawn: true, kind: "cards", usedQuota: 0, want: false},
		{name: "drew and already charged", drawn: true, usedQuota: 1200, want: false},
		{name: "never drew and never charged", drawn: false, usedQuota: 0, want: true},
		{name: "never drew and already charged", drawn: false, usedQuota: 800, want: false},
	}
	for i, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			id := 9100 + i
			require.NoError(t, db.Create(&model.User{Id: id, Username: fmt.Sprintf("gift_nudge_%d", id),
				AffCode: fmt.Sprintf("giftnudge%d", id), Status: common.UserStatusEnabled, Group: "default",
				UsedQuota: tc.usedQuota}).Error)
			if tc.drawn {
				require.NoError(t, db.Create(&model.WelcomeGiftDraw{UserId: id, Kind: cmp.Or(tc.kind, "credit")}).Error)
			}
			assert.Equal(t, tc.want, status(id)["first_video_pending"])
		})
	}
}
