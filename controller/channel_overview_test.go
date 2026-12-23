package controller

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// TestChannelOverview checks which channels are reported as needing the admin,
// that the last balance is shown in the monitor's unit, and that the list and
// the search return exactly those channels for status=attention.
func TestChannelOverview(t *testing.T) {
	for _, dialect := range []struct{ kind, env string }{{"sqlite", ""}, {"mysql", "TEST_MYSQL_DSN"}, {"postgres", "TEST_POSTGRES_DSN"}} {
		t.Run(dialect.kind, func(t *testing.T) {
			if dialect.env != "" && os.Getenv(dialect.env) == "" {
				t.Skipf("%s is not set", dialect.env)
			}
			db := modelManagementDB(t, dialect.kind, os.Getenv(dialect.env))
			require.NoError(t, db.AutoMigrate(&model.SystemTask{}))
			settings := system_setting.GetBalanceAlertSettings()
			previous := *settings
			t.Cleanup(func() { *settings = previous })
			settings.Monitors = []system_setting.BalanceAlertMonitor{
				{ChannelId: 1, Threshold: 20, Divisor: 10, Unit: "CNY"},
				{ChannelId: 2, Threshold: 20, Unit: "CNY"},
				{ChannelId: 4, Threshold: 20, Unit: "CNY"},
				{ChannelId: 5, Threshold: 20, Unit: "CNY"},
			}
			for id, status := range map[int]int{
				1: common.ChannelStatusEnabled,
				2: common.ChannelStatusEnabled,
				3: common.ChannelStatusAutoDisabled,
				4: common.ChannelStatusManuallyDisabled,
				5: common.ChannelStatusEnabled,
			} {
				require.NoError(t, db.Create(&model.Channel{
					Id: id, Name: fmt.Sprintf("line-%d", id), Key: "key", Status: status, Group: "default", Models: fmt.Sprintf("video-model-%d", id),
				}).Error)
			}
			now := time.Now().Unix()
			for index, readings := range []string{
				fmt.Sprintf(`{"channel_id":1,"upstream":900,"time":%d}`, now-1200),
				fmt.Sprintf(`{"channel_id":1,"upstream":140,"time":%d,"runway_hours":3.2},{"channel_id":2,"upstream":342,"time":%d},{"channel_id":4,"upstream":1,"time":%d}`, now-600, now-600, now-600),
			} {
				require.NoError(t, db.Create(&model.SystemTask{
					TaskID: fmt.Sprintf("balance-%d", index), Type: model.SystemTaskTypeBalanceAlert, Status: model.SystemTaskStatusSucceeded,
					Result: `{"readings":[` + readings + `]}`,
				}).Error)
			}

			call := func(handler gin.HandlerFunc, target string, data any) {
				t.Helper()
				recorder := httptest.NewRecorder()
				ctx, _ := gin.CreateTestContext(recorder)
				ctx.Request = httptest.NewRequest(http.MethodGet, target, nil)
				handler(ctx)
				response := struct {
					Success bool `json:"success"`
					Data    any  `json:"data"`
				}{Data: data}
				require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
				require.True(t, response.Success, recorder.Body.String())
			}

			var overview struct {
				Enabled   int                `json:"enabled"`
				Attention []channelAttention `json:"attention"`
				Balances  []channelBalance   `json:"balances"`
			}
			call(GetChannelOverview, "/api/channel/overview", &overview)
			assert.Equal(t, 3, overview.Enabled)
			assert.Equal(t, []channelAttention{
				{Id: 1, Name: "line-1", Status: common.ChannelStatusEnabled, LowBalance: true},
				{Id: 3, Name: "line-3", Status: common.ChannelStatusAutoDisabled},
			}, overview.Attention)
			// Channel 5 is watched but was never read, so it has no balance.
			require.Len(t, overview.Balances, 3)
			hours := 3.2
			assert.Equal(t, channelBalance{ChannelId: 1, Balance: 14, Threshold: 20, Unit: "CNY", Low: true, RunwayHours: &hours, CheckedAt: now - 600}, overview.Balances[0])
			assert.False(t, overview.Balances[1].Low)
			assert.Nil(t, overview.Balances[1].RunwayHours)

			for _, tt := range []struct {
				name    string
				handler gin.HandlerFunc
				target  string
				want    []int
			}{
				{name: "list", handler: GetAllChannels, target: "/?status=attention&id_sort=true", want: []int{3, 1}},
				{name: "search", handler: SearchChannels, target: "/?status=attention&keyword=line&id_sort=true", want: []int{3, 1}},
				{name: "search by model", handler: SearchChannels, target: "/?keyword=video-model-2", want: []int{2}},
			} {
				var page struct {
					Items []model.Channel `json:"items"`
					Total int             `json:"total"`
				}
				call(tt.handler, tt.target, &page)
				ids := []int{}
				for _, channel := range page.Items {
					ids = append(ids, channel.Id)
				}
				assert.Equal(t, tt.want, ids, tt.name)
				assert.Equal(t, len(tt.want), page.Total, tt.name)
			}
		})
	}
}
