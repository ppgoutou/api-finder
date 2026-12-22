package controller

import (
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func seedCallRecords(t *testing.T, mainDB *gorm.DB, logDB *gorm.DB, now int64) {
	t.Helper()
	task := func(userId int, id string, action string, status model.TaskStatus, age int64) *model.Task {
		return &model.Task{
			UserId: userId, TaskID: "task_" + id, Action: action, Status: status, SubmitTime: now - age, Quota: 700,
			Platform:   "supplier-plugin",
			Properties: model.Properties{OriginModelName: "video-a", UpstreamModelName: "supplier-model"},
			PrivateData: model.TaskPrivateData{
				Key:       "channel-secret-canary",
				Execution: &model.TaskExecutionSnapshot{RequestID: "req-" + id},
			},
		}
	}
	failed := task(1, "failed", constant.TaskActionTextToVideo, model.TaskStatusFailure, 500)
	failed.Quota, failed.FinishTime, failed.FailReason = 0, now-400, "supplier says: secret upstream text"
	failed.PrivateData.RefundedQuota = 700
	for _, row := range []*model.Task{
		task(1, "done", constant.TaskActionTextToVideo, model.TaskStatusSuccess, 600),
		failed,
		task(1, "running", constant.TaskActionTextToVideo, model.TaskStatusInProgress, 300),
		task(1, "image", constant.TaskActionTextToImage, model.TaskStatusSuccess, 200),
		task(2, "other", constant.TaskActionTextToVideo, model.TaskStatusSuccess, 100),
	} {
		require.NoError(t, mainDB.Create(row).Error)
	}
	taskOther := func(id string) string {
		return fmt.Sprintf(`{"is_task":true,"request_path":"/v1/videos","task_id":"task_%s"}`, id)
	}
	for _, row := range []model.Log{
		{UserId: 1, CreatedAt: now - 600, Type: model.LogTypeConsume, ModelName: "video-a", TokenId: 5, TokenName: "prod", Quota: 500, RequestId: "req-done", ChannelId: 9, Other: taskOther("done")},
		// The later settlement and the refund belong to calls already listed.
		{UserId: 1, CreatedAt: now - 550, Type: model.LogTypeConsume, ModelName: "video-a", TokenId: 5, TokenName: "prod", Quota: 200, RequestId: "settle", Other: `{"is_task":true,"task_id":"task_done","pre_consumed_quota":500}`},
		{UserId: 1, CreatedAt: now - 500, Type: model.LogTypeConsume, ModelName: "video-a", TokenId: 5, TokenName: "prod", Quota: 700, RequestId: "req-failed", Other: taskOther("failed")},
		{UserId: 1, CreatedAt: now - 400, Type: model.LogTypeRefund, ModelName: "video-a", TokenId: 5, TokenName: "prod", Quota: 700, RequestId: "refund", Other: taskOther("failed")},
		{UserId: 1, CreatedAt: now - 300, Type: model.LogTypeConsume, ModelName: "video-a", TokenName: "playground-default", Quota: 700, RequestId: "req-running", Other: taskOther("running")},
		{UserId: 1, CreatedAt: now - 200, Type: model.LogTypeConsume, ModelName: "image-a", TokenName: "playground-default", Quota: 700, RequestId: "req-image", Content: "Action text_to_image", Other: taskOther("image")},
		{UserId: 1, CreatedAt: now - 150, Type: model.LogTypeConsume, ModelName: "chat-a", TokenId: 6, TokenName: "local", Quota: 10, PromptTokens: 8, RequestId: "req-chat", Other: `{"request_path":"/v1/chat/completions"}`},
		// A retried attempt went on, so only the final failure is a call.
		{UserId: 1, CreatedAt: now - 121, Type: model.LogTypeError, ModelName: "video-a", TokenId: 5, TokenName: "prod", RequestId: "req-rejected", Other: `{"request_path":"/v1/videos","admin_info":{"will_retry":true}}`},
		{UserId: 1, CreatedAt: now - 120, Type: model.LogTypeError, ModelName: "video-a", TokenId: 5, TokenName: "prod", RequestId: "req-rejected", Other: `{"request_path":"/v1/videos"}`},
		{UserId: 2, CreatedAt: now - 100, Type: model.LogTypeConsume, ModelName: "video-b", TokenId: 7, TokenName: "theirs", Quota: 700, RequestId: "req-other", Other: taskOther("other")},
		{UserId: 1, CreatedAt: now - 20*24*3600, Type: model.LogTypeConsume, ModelName: "old-model", TokenId: 5, TokenName: "prod", RequestId: "req-old", Other: ""},
	} {
		require.NoError(t, logDB.Create(&row).Error)
	}
}

func TestCallRecordsDatabaseMatrix(t *testing.T) {
	gin.SetMode(gin.TestMode)
	previousMaster := common.IsMasterNode
	common.IsMasterNode = true
	t.Cleanup(func() { common.IsMasterNode = previousMaster })
	for _, tc := range []struct {
		kind, env string
		typ       common.DatabaseType
	}{
		{"sqlite", "", common.DatabaseTypeSQLite},
		{"mysql", "AUDIT_MYSQL_DSN", common.DatabaseTypeMySQL},
		{"postgres", "AUDIT_POSTGRES_DSN", common.DatabaseTypePostgreSQL},
		{"clickhouse", "AUDIT_CLICKHOUSE_DSN", common.DatabaseTypeClickHouse},
	} {
		t.Run(tc.kind, func(t *testing.T) {
			dsn := os.Getenv(tc.env)
			if tc.env != "" && dsn == "" {
				t.Skip(tc.env + " is not configured")
			}
			db, isolatedDSN := newAuditTestDatabase(t, tc.kind, dsn)
			mainDB, mainType := db, tc.typ
			if tc.kind == "clickhouse" {
				mainDB, _ = newAuditTestDatabase(t, "sqlite", "")
				mainType = common.DatabaseTypeSQLite
			}
			useLogExportDatabases(t, mainDB, db, mainType, tc.typ)
			require.NoError(t, mainDB.AutoMigrate(&model.Task{}))
			if tc.kind == "clickhouse" {
				t.Setenv("LOG_SQL_DSN", isolatedDSN)
				require.NoError(t, model.InitLogDB())
			} else {
				require.NoError(t, db.AutoMigrate(&model.Log{}))
			}
			now := time.Now().Unix()
			seedCallRecords(t, mainDB, model.LOG_DB, now)
			week := fmt.Sprintf("start_timestamp=%d&end_timestamp=%d", now-7*24*3600, now+3600)

			requestIds := func(query string) []any {
				lines := callLogHandler(t, ExportUserCalls, 1, common.RoleCommonUser, week+query)
				require.Equal(t, true, lines[len(lines)-1]["success"])
				exported := exportedRequestIds(lines)
				data := callLogHandler(t, GetUserCalls, 1, common.RoleCommonUser, week+query)[0]["data"].(map[string]any)
				listed := []any{}
				for _, item := range data["items"].([]any) {
					listed = append(listed, item.(map[string]any)["request_id"])
				}
				assert.Equal(t, exported, listed, "the export matches the list")
				assert.EqualValues(t, len(listed), data["total"])
				return listed
			}
			for query, want := range map[string][]any{
				"":                   {"req-rejected", "req-chat", "req-image", "req-running", "req-failed", "req-done"},
				"&status=running":    {"req-running"},
				"&status=success":    {"req-chat", "req-image", "req-done"},
				"&status=failed":     {"req-rejected", "req-failed"},
				"&kind=image":        {"req-image"},
				"&kind=chat":         {"req-chat"},
				"&kind=video":        {"req-rejected", "req-running", "req-failed", "req-done"},
				"&model_name=chat-a": {"req-chat"},
				"&token_name=prod":   {"req-rejected", "req-failed", "req-done"},
				"&studio=true":       {"req-image", "req-running"},
				"&id=task_failed":    {"req-failed"},
				"&id=req-chat":       {"req-chat"},
				"&id=task_other":     {},
				"&id=%25":            {},
			} {
				assert.Equal(t, want, requestIds(query), query)
			}
			secondPage := callLogHandler(t, GetUserCalls, 1, common.RoleCommonUser, week+"&page_size=2&p=2")[0]["data"].(map[string]any)
			assert.EqualValues(t, 6, secondPage["total"])
			assert.Equal(t, "req-image", secondPage["items"].([]any)[0].(map[string]any)["request_id"])

			raw := callLogHandler(t, GetUserCalls, 1, common.RoleCommonUser, week)[0]
			items := raw["data"].(map[string]any)["items"].([]any)
			failed := items[4].(map[string]any)
			assert.Equal(t, "video", failed["kind"])
			failedTask := failed["task"].(map[string]any)
			assert.Equal(t, "FAILURE", failedTask["status"])
			assert.EqualValues(t, 700, failedTask["refunded_quota"])
			assert.EqualValues(t, 700, items[5].(map[string]any)["task"].(map[string]any)["quota"], "the settled price")
			encoded, err := common.Marshal(raw)
			require.NoError(t, err)
			for _, secret := range []string{"channel-secret-canary", "supplier-model", "supplier-plugin", "secret upstream text"} {
				assert.NotContains(t, string(encoded), secret)
			}

			summary := callLogHandler(t, GetUserCallSummary, 1, common.RoleCommonUser, week+"&status=failed")[0]["data"].(map[string]any)
			assert.Equal(t, map[string]any{
				"total": 6.0, "running": 1.0, "success": 3.0, "failed": 2.0,
				"models": []any{"chat-a", "image-a", "video-a"},
				"tokens": []any{"local", "prod"},
				"studio": true,
			}, summary)
			empty := callLogHandler(t, GetUserCallSummary, 3, common.RoleCommonUser, week)[0]["data"].(map[string]any)
			assert.EqualValues(t, 0, empty["total"])
			assert.Equal(t, []any{}, empty["models"])

			tooLong := callLogHandler(t, GetUserCalls, 1, common.RoleCommonUser, "start_timestamp=1")[0]
			assert.Equal(t, false, tooLong["success"])
		})
	}
}
