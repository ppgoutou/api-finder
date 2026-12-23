package controller

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func fenglangReconcileFixture(t *testing.T, tasksJSON string) {
	t.Helper()
	modelManagementDB(t, "sqlite", "")
	service.InitHttpClient()
	require.NoError(t, model.DB.AutoMigrate(&model.Task{}, &model.Log{}))
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "Bearer channel-key", r.Header.Get("Authorization"))
		switch r.URL.Path {
		case "/open/v1/me":
			_, _ = w.Write([]byte(`{"success":true,"user":{"discount":0.9},"key":{"name":"zhuxuan"}}`))
		case "/open/v1/tasks":
			assert.Equal(t, strconv.Itoa(fenglangReconcileListLimit), r.URL.Query().Get("limit"))
			_, _ = w.Write([]byte(tasksJSON))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	t.Cleanup(upstream.Close)
	baseURL := upstream.URL + "/open/v1"
	setting := `{"task_plugin_key":"fenglang"}`
	require.NoError(t, model.DB.Create(&model.Channel{
		Id: 11, Type: constant.ChannelTypeTaskPlugin, Key: "channel-key", Status: common.ChannelStatusEnabled, Name: "fenglang",
		Group: "default", Models: "seedance-2.5-YH", BaseURL: &baseURL, Setting: &setting,
	}).Error)
}

func saveReconciledTask(t *testing.T, upstreamID string, submitted time.Time) {
	t.Helper()
	task := &model.Task{TaskID: model.GenerateTaskID(), ChannelId: 11, Platform: constant.TaskPlatform("fenglang"), Status: model.TaskStatusSuccess, SubmitTime: submitted.Unix()}
	task.PrivateData.UpstreamTaskID = upstreamID
	require.NoError(t, model.DB.Create(task).Error)
}

func TestFenglangReconcileAlertsOrdersWithoutATask(t *testing.T) {
	from := time.Date(2026, 12, 2, 14, 0, 0, 0, time.UTC)
	to := from.Add(time.Hour)
	at := func(minutes int) string {
		return strconv.FormatInt(from.Add(time.Duration(minutes)*time.Minute).UnixMilli(), 10)
	}
	fenglangReconcileFixture(t, `{"success":true,"tasks":[
		{"id":"local_known","status":"completed","model":"seedance-2.5","keyName":"zhuxuan","createdAt":`+at(5)+`},
		{"id":"local_orphan","status":"completed","model":"seedance-2.5","keyName":"zhuxuan","createdAt":`+at(10)+`},
		{"id":"local_refunded","status":"failed","refunded":true,"model":"seedance-2.5","keyName":"zhuxuan","createdAt":`+at(20)+`},
		{"id":"local_other_key","status":"completed","model":"seedance-2.5","keyName":"pxrouter","createdAt":`+at(30)+`},
		{"id":"local_too_early","status":"completed","model":"seedance-2.5","keyName":"zhuxuan","createdAt":`+at(-10)+`},
		{"id":"local_too_late","status":"completed","model":"seedance-2.5","keyName":"zhuxuan","createdAt":`+at(60)+`}
	]}`)
	saveReconciledTask(t, "local_known", from.Add(5*time.Minute))

	result, err := reconcileFenglang(context.Background(), from, to)

	require.NoError(t, err)
	assert.Equal(t, 1, result.Channels)
	assert.Equal(t, 3, result.InWindow, "other keys' orders and orders outside the hour are left out")
	assert.Equal(t, 2, result.Orphans)
	assert.Equal(t, 1, result.Refunded)
	assert.Contains(t, result.Alert, "local_orphan")
	assert.Contains(t, result.Alert, "1 单在妖火有")
	assert.NotContains(t, result.Alert, "local_refunded")
	assert.NotContains(t, result.Alert, "local_other_key")
}

func TestFenglangReconcileReportsOnlyOrdersOurLostSubmissionsMayHavePlaced(t *testing.T) {
	from := time.Date(2026, 12, 23, 8, 0, 0, 0, time.UTC)
	at := func(minutes int) time.Time { return from.Add(time.Duration(minutes) * time.Minute) }
	order := func(id, modelName string, minutes int) string {
		return `{"id":"` + id + `","status":"completed","model":"` + modelName + `","createdAt":` + strconv.FormatInt(at(minutes).UnixMilli(), 10) + `}`
	}
	fixture := func(t *testing.T, errorLogs bool) {
		fenglangReconcileFixture(t, `{"success":true,"tasks":[`+
			order("local_timeout", "seedance-2.5", 10)+`,`+
			order("local_other_time", "seedance-2.5", 40)+`,`+
			order("local_other_model", "seedance-2.0-mini", 10)+`,`+
			order("local_refused", "image-2.6", 20)+`,`+
			order("local_queued", "wan4", 30)+`]}`)
		previous := constant.ErrorLogEnabled
		constant.ErrorLogEnabled = errorLogs
		t.Cleanup(func() { constant.ErrorLogEnabled = previous })
	}
	saveLog := func(t *testing.T, channelID int, modelName string, minutes, useTime, status int) {
		require.NoError(t, model.LOG_DB.Create(&model.Log{Type: model.LogTypeError, ChannelId: channelID, ModelName: modelName,
			CreatedAt: at(minutes).Unix(), UseTime: useTime, Other: `{"status_code":` + strconv.Itoa(status) + `}`}).Error)
	}

	t.Run("orders are matched by time and model", func(t *testing.T) {
		fixture(t, true)
		saveLog(t, 11, "seedance-2.5-YH", 19, 600, http.StatusInternalServerError)
		saveLog(t, 11, "image-2.6-YH", 20, 5, http.StatusBadRequest)
		saveLog(t, 12, "seedance-2.0-mini-YH", 10, 5, http.StatusInternalServerError)
		require.NoError(t, model.DB.Create(&model.Task{TaskID: "task_queued", ChannelId: 11, Status: model.TaskStatusFailure,
			SubmitTime: at(29).Unix(), FinishTime: at(39).Unix(), Properties: model.Properties{OriginModelName: "happywan-YH"}}).Error)

		result, err := reconcileFenglang(context.Background(), from, from.Add(time.Hour))

		require.NoError(t, err)
		assert.Equal(t, 2, result.Orphans)
		assert.Equal(t, 3, result.OtherKeys)
		assert.Contains(t, result.Alert, "local_timeout")
		assert.Contains(t, result.Alert, "local_queued")
		assert.NotContains(t, result.Alert, "local_other")
		assert.NotContains(t, result.Alert, "local_refused")
	})
	t.Run("nothing of ours was lost", func(t *testing.T) {
		fixture(t, true)

		result, err := reconcileFenglang(context.Background(), from, from.Add(time.Hour))

		require.NoError(t, err)
		assert.Equal(t, 5, result.OtherKeys)
		assert.Empty(t, result.Alert)
	})
	t.Run("without error logs every order is reported", func(t *testing.T) {
		fixture(t, false)

		result, err := reconcileFenglang(context.Background(), from, from.Add(time.Hour))

		require.NoError(t, err)
		assert.Equal(t, 5, result.Orphans)
	})
}

func TestFenglangReconcileStaysQuietWhenOnlyRefundedOrdersLackATask(t *testing.T) {
	from := time.Date(2026, 12, 2, 14, 0, 0, 0, time.UTC)
	fenglangReconcileFixture(t, `{"success":true,"tasks":[
		{"id":"local_refunded","status":"failed","model":"seedance-2.5","createdAt":"2026-12-02T14:20:00Z"}
	]}`)

	result, err := reconcileFenglang(context.Background(), from, from.Add(time.Hour))

	require.NoError(t, err)
	assert.Equal(t, 1, result.Orphans)
	assert.Empty(t, result.Alert)
}

func TestFenglangReconcileReportsAListItCannotRead(t *testing.T) {
	from := time.Date(2026, 12, 2, 14, 0, 0, 0, time.UTC)
	fenglangReconcileFixture(t, `{"success":true,"rows":[{"id":"local_x"}]}`)

	_, err := reconcileFenglang(context.Background(), from, from.Add(time.Hour))

	require.Error(t, err)
	assert.Contains(t, err.Error(), "fields: rows, success")
}

func TestFenglangReconcileWindow(t *testing.T) {
	now := time.Date(2026, 12, 3, 10, 17, 0, 0, time.UTC)
	hour := func(h int) time.Time { return time.Date(2026, 12, 3, h, 0, 0, 0, time.UTC) }
	cases := []struct {
		name         string
		checkedUntil int64
		from         time.Time
	}{
		{"no history: the hour that ended an hour ago", 0, hour(8)},
		{"previous hour checked", hour(8).Unix(), hour(8)},
		{"failed runs left hours unchecked", hour(5).Unix(), hour(5)},
		{"catch-up is bounded", time.Date(2026, 12, 2, 12, 0, 0, 0, time.UTC).Unix(), hour(9).Add(-fenglangReconcileMaxCatchUp)},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			from, to := fenglangReconcileWindow(now, tc.checkedUntil)
			assert.Equal(t, tc.from, from)
			assert.Equal(t, hour(9), to)
		})
	}
}

func TestFenglangReconcileCatchesUpFromTheLastSuccessfulRun(t *testing.T) {
	modelManagementDB(t, "sqlite", "")
	require.NoError(t, model.DB.AutoMigrate(&model.SystemTask{}))
	now := time.Date(2026, 12, 3, 10, 17, 0, 0, time.UTC)
	checked := time.Date(2026, 12, 3, 6, 0, 0, 0, time.UTC).Unix()
	rows := []model.SystemTask{
		{TaskID: "ok", Type: model.SystemTaskTypeFenglangReconcile, Status: model.SystemTaskStatusSucceeded, Result: `{"from":` + strconv.FormatInt(checked-3600, 10) + `,"to":` + strconv.FormatInt(checked, 10) + `}`, CreatedAt: now.Add(-4 * time.Hour).Unix()},
		{TaskID: "failed", Type: model.SystemTaskTypeFenglangReconcile, Status: model.SystemTaskStatusFailed, Result: `{"from":0,"to":` + strconv.FormatInt(checked+3600, 10) + `}`, CreatedAt: now.Add(-3 * time.Hour).Unix()},
	}
	require.NoError(t, model.DB.Create(&rows).Error)

	assert.Equal(t, checked, fenglangReconcileCheckedUntil(now))
}
