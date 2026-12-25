package model

import (
	"os"
	"path/filepath"
	"strconv"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/pkg/usererror"

	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

// TestFormatUserLogsStripsQuotaSaturation verifies the admin-only quota
// saturation marker (nested under other.admin_info) is removed for non-admin
// log views, since formatUserLogs strips the whole admin_info object.
func TestFormatUserLogsStripsQuotaSaturation(t *testing.T) {
	other := common.MapToJsonStr(map[string]any{
		"model_price": 0.004,
		"admin_info": map[string]any{
			"quota_saturation": map[string]any{
				"op":      "QuotaFromDecimal",
				"kind":    "overflow",
				"clamped": common.MaxQuota,
			},
			"gross_margin": map[string]any{"revenue_quota": 900, "supply_quota": 500},
		},
	})
	logs := []*Log{{Other: other}}

	formatUserLogs(logs, 0)

	parsed, err := common.StrToMap(logs[0].Other)
	require.NoError(t, err)
	_, hasAdminInfo := parsed["admin_info"]
	require.False(t, hasAdminInfo, "admin_info (and nested quota_saturation) must be stripped for non-admin views")
	require.NotContains(t, logs[0].Other, "gross_margin")
	// The base price is supply cost and stays hidden from log owners.
	require.NotContains(t, parsed, "model_price")
}

// TestFormatUserLogsHidesSupplierCost verifies log owners never receive base
// prices, the markup ratio, or upstream identifiers, while admins still do.
func TestFormatUserLogsHidesSupplierCost(t *testing.T) {
	other := common.MapToJsonStr(map[string]any{
		"model_price":         0.5936,
		"model_ratio":         1.5,
		"completion_ratio":    4,
		"group_ratio":         1.05,
		"user_group_ratio":    -1,
		"billing_mode":        "tiered_expr",
		"expr_b64":            "cGFyYW0oInNlY29uZHMiKSAqIDAuNQ==",
		"fixed_price":         7.0,
		"matched_tier":        "720p",
		"usage_facts":         map[string]any{"seconds": 5},
		"is_model_mapped":     true,
		"upstream_model_name": "vendor-model",
		"po":                  []string{"set temperature"},
	})
	newLog := func() *Log {
		return &Log{ChannelId: 3, UpstreamRequestId: "upstream-req", Other: other}
	}

	userLog := newLog()
	formatUserLogs([]*Log{userLog}, 0)
	assert.Zero(t, userLog.ChannelId)
	assert.Empty(t, userLog.UpstreamRequestId)
	parsed, err := common.StrToMap(userLog.Other)
	require.NoError(t, err)
	for _, key := range []string{"model_price", "model_ratio", "completion_ratio", "group_ratio", "user_group_ratio", "expr_b64", "fixed_price", "is_model_mapped", "upstream_model_name", "po"} {
		assert.NotContains(t, parsed, key)
	}
	assert.Equal(t, "tiered_expr", parsed["billing_mode"])
	assert.Equal(t, "720p", parsed["matched_tier"])
	assert.Contains(t, parsed, "usage_facts")

	adminLog := newLog()
	FormatAdminLogs([]*Log{adminLog})
	assert.Equal(t, 3, adminLog.ChannelId)
	assert.Equal(t, "upstream-req", adminLog.UpstreamRequestId)
	assert.Equal(t, other, adminLog.Other)
}

func TestFormatUserLogsHidesSupplierCostContent(t *testing.T) {
	other := NewLogOther()
	content := other.setContent([]*common.Message{
		common.NewMessage("Model price {{model_price}}, group ratio {{group_ratio}}", map[string]any{"model_price": "0.50", "group_ratio": "1.50"}),
		common.NewMessage("Web search {{count}} times", map[string]any{"count": 2}),
	})
	structured := other.JSONString()
	for _, tc := range []struct {
		name, content, other, wantContent string
		wantParts                         []string
	}{
		{"keeps other parts", content, structured, "Web search 2 times", []string{"Web search {{count}} times"}},
		{"only cost parts", "Model ratio 1.50, group ratio 1.50", `{"content_parts":[{"key":"Model ratio {{model_ratio}}, group ratio {{group_ratio}}","params":{"model_ratio":"1.50","group_ratio":"1.50"}}]}`, "", []string{}},
		{"cost nested in another message", "Settled: model ratio 1.50", `{"content_parts":[{"key":"Settled: {{reason}}","params":{"reason":"model ratio 1.50"}}]}`, "", []string{}},
		{"older text only log", "模型价格 0.50，分组倍率 1.50", `{}`, "", nil},
		{"unrelated content stays", "Web search 2 times", `{"content_parts":[{"key":"Web search 2 times"}]}`, "Web search 2 times", []string{"Web search 2 times"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			log := &Log{Type: LogTypeConsume, Content: tc.content, Other: tc.other}
			formatUserLogs([]*Log{log}, 0)
			assert.Equal(t, tc.wantContent, log.Content)
			assert.NotContains(t, log.Other, "1.50")

			parsed, err := common.StrToMap(log.Other)
			require.NoError(t, err)
			if tc.wantParts == nil {
				assert.NotContains(t, parsed, logOtherContentPartsKey)
				return
			}
			parts, ok := parsed[logOtherContentPartsKey].([]any)
			require.True(t, ok)
			keys := []string{}
			for _, part := range parts {
				keys = append(keys, part.(map[string]any)["key"].(string))
			}
			assert.Equal(t, tc.wantParts, keys)
		})
	}

	adminLog := &Log{Type: LogTypeConsume, Content: content, Other: structured}
	FormatAdminLogs([]*Log{adminLog})
	assert.Equal(t, content, adminLog.Content)
	assert.Contains(t, adminLog.Other, "group_ratio")
}

func TestTaskPluginLogVisibilityIsRoleSeparated(t *testing.T) {
	other := common.MapToJsonStr(map[string]any{
		"model_price": 1.25,
		"admin_info": map[string]any{
			"task_plugin": map[string]any{
				"key":     "document-parser",
				"name":    "Document Parser",
				"version": "1.2.3",
			},
		},
		"root_info": map[string]any{
			"upstream_task_id": "upstream-private",
			"task_plugin": map[string]any{
				"generation": 42,
			},
		},
	})

	t.Run("user", func(t *testing.T) {
		logs := []*Log{{Other: other}}
		formatUserLogs(logs, 0)

		parsed, err := common.StrToMap(logs[0].Other)
		require.NoError(t, err)
		assert.NotContains(t, parsed, "admin_info")
		assert.NotContains(t, parsed, "root_info")
		assert.NotContains(t, parsed, "model_price")
	})

	t.Run("admin", func(t *testing.T) {
		logs := []*Log{{Other: other}}
		FormatAdminLogs(logs)

		parsed, err := common.StrToMap(logs[0].Other)
		require.NoError(t, err)
		assert.Contains(t, parsed, "admin_info")
		assert.NotContains(t, parsed, "root_info")
	})

	t.Run("root", func(t *testing.T) {
		logs := []*Log{{Other: other}}
		FormatRootLogs(logs)

		parsed, err := common.StrToMap(logs[0].Other)
		require.NoError(t, err)
		assert.Contains(t, parsed, "admin_info")
		assert.Contains(t, parsed, "root_info")
	})
}

func TestLegacyLogOtherVisibilityIsRoleSeparated(t *testing.T) {
	other := common.MapToJsonStr(map[string]any{
		"request_path":  "/v1/chat/completions",
		"channel_id":    202,
		"channel_name":  "legacy-secret-channel",
		"channel_type":  1,
		"reject_reason": "legacy-policy-rejection",
		"admin_info": map[string]any{
			"existing_admin_field": "preserved",
		},
		"root_info": map[string]any{
			"upstream_request_id": "upstream-private",
		},
		"audit_info": map[string]any{
			"method": "POST",
		},
	})

	t.Run("user", func(t *testing.T) {
		logs := []*Log{{
			Id:          99,
			ChannelId:   77,
			ChannelName: "resolved-secret-channel",
			Other:       other,
		}}

		formatUserLogs(logs, 10)

		assert.Equal(t, 11, logs[0].Id)
		assert.Zero(t, logs[0].ChannelId)
		assert.Empty(t, logs[0].ChannelName)
		parsed, err := common.StrToMap(logs[0].Other)
		require.NoError(t, err)
		assert.Equal(t, "/v1/chat/completions", parsed["request_path"])
		for _, key := range []string{
			"channel_id",
			"channel_name",
			"channel_type",
			"reject_reason",
			"admin_info",
			"root_info",
			"audit_info",
		} {
			assert.NotContains(t, parsed, key)
		}
	})

	t.Run("admin", func(t *testing.T) {
		logs := []*Log{{Other: other}}

		FormatAdminLogs(logs)

		parsed, err := common.StrToMap(logs[0].Other)
		require.NoError(t, err)
		assert.Equal(t, "legacy-secret-channel", parsed["channel_name"])
		assert.NotContains(t, parsed, "reject_reason")
		assert.NotContains(t, parsed, "root_info")
		assert.Contains(t, parsed, "audit_info")
		adminInfo, ok := parsed["admin_info"].(map[string]any)
		require.True(t, ok)
		assert.Equal(t, "preserved", adminInfo["existing_admin_field"])
		assert.Equal(t, "legacy-policy-rejection", adminInfo["reject_reason"])
	})

	t.Run("root", func(t *testing.T) {
		logs := []*Log{{Other: other}}

		FormatRootLogs(logs)

		parsed, err := common.StrToMap(logs[0].Other)
		require.NoError(t, err)
		assert.Equal(t, "legacy-secret-channel", parsed["channel_name"])
		assert.NotContains(t, parsed, "reject_reason")
		assert.Contains(t, parsed, "root_info")
		assert.Contains(t, parsed, "audit_info")
		adminInfo, ok := parsed["admin_info"].(map[string]any)
		require.True(t, ok)
		assert.Equal(t, "preserved", adminInfo["existing_admin_field"])
		assert.Equal(t, "legacy-policy-rejection", adminInfo["reject_reason"])
	})
}

func TestLegacyRejectReasonDoesNotOverrideScopedValue(t *testing.T) {
	other := common.MapToJsonStr(map[string]any{
		"reject_reason": "legacy-value",
		"admin_info": map[string]any{
			"reject_reason": "scoped-value",
		},
	})
	logs := []*Log{{Other: other}}

	FormatRootLogs(logs)

	parsed, err := common.StrToMap(logs[0].Other)
	require.NoError(t, err)
	assert.NotContains(t, parsed, "reject_reason")
	adminInfo, ok := parsed["admin_info"].(map[string]any)
	require.True(t, ok)
	assert.Equal(t, "scoped-value", adminInfo["reject_reason"])
}

func TestLegacyRejectReasonHandlesNullAdminInfo(t *testing.T) {
	logs := []*Log{{Other: `{"reject_reason":"legacy-value","admin_info":null}`}}

	FormatAdminLogs(logs)

	parsed, err := common.StrToMap(logs[0].Other)
	require.NoError(t, err)
	assert.NotContains(t, parsed, "reject_reason")
	adminInfo, ok := parsed["admin_info"].(map[string]any)
	require.True(t, ok)
	assert.Equal(t, "legacy-value", adminInfo["reject_reason"])
}

func TestLogFormattingPreservesLargeIntegerLexemes(t *testing.T) {
	const other = `{"public_id":9007199254740993,"admin_info":{"admin_id":9007199254740995},"root_info":{"generation":18446744073709551615}}`

	t.Run("user", func(t *testing.T) {
		logs := []*Log{{Other: other}}

		formatUserLogs(logs, 0)

		assert.Contains(t, logs[0].Other, `"public_id":9007199254740993`)
		assert.NotContains(t, logs[0].Other, "admin_id")
		assert.NotContains(t, logs[0].Other, "generation")
	})

	t.Run("admin", func(t *testing.T) {
		logs := []*Log{{Other: other}}

		FormatAdminLogs(logs)

		assert.Contains(t, logs[0].Other, `"public_id":9007199254740993`)
		assert.Contains(t, logs[0].Other, `"admin_id":9007199254740995`)
		assert.NotContains(t, logs[0].Other, "generation")
	})

	t.Run("root", func(t *testing.T) {
		logs := []*Log{{Other: other}}

		FormatRootLogs(logs)

		assert.Equal(t, other, logs[0].Other)
	})

	t.Run("unprivileged", func(t *testing.T) {
		const unprivileged = `{"public_id":9007199254740993,"matched_tier":"720p"}`

		userLogs := []*Log{{Other: unprivileged}}
		formatUserLogs(userLogs, 0)
		assert.Equal(t, unprivileged, userLogs[0].Other)

		adminLogs := []*Log{{Other: unprivileged}}
		FormatAdminLogs(adminLogs)
		assert.Equal(t, unprivileged, adminLogs[0].Other)
	})
}

func TestErrorLogViewsSeparateOwnerAndAdmin(t *testing.T) {
	raw := `status_code=403, {"code":"insufficient_user_quota","message":"预扣费额度失败, 用户剩余额度: ＄0.10, 需要预扣费额度: ＄0.50","data":null}`
	other := `{"status_code":403,"error_code":"bad_response_status_code","error_type":"openai_error","admin_info":{"use_channel":["3"]}}`
	wantKey := usererror.Result{Code: usererror.CodeServiceCannotProcess}.Key()

	owner := &Log{Type: LogTypeError, Content: raw, Other: other, ModelName: "G-seedance-2.0"}
	formatUserLog(owner)
	assert.Equal(t, wantKey, owner.Content)
	assert.NotContains(t, owner.Other, "0.50")
	var ownerOther map[string]any
	require.NoError(t, common.UnmarshalJsonStr(owner.Other, &ownerOther))
	assert.Equal(t, usererror.CodeServiceCannotProcess, ownerOther["error_code"])
	assert.NotContains(t, ownerOther, "error_type")
	assert.NotContains(t, ownerOther, "admin_info")
	assert.Equal(t, wantKey, ownerOther[logOtherContentPartsKey].([]any)[0].(map[string]any)["key"])

	admin := []*Log{{Type: LogTypeError, Content: raw, Other: other, ModelName: "G-seedance-2.0"}}
	FormatAdminLogs(admin)
	assert.Equal(t, raw, admin[0].Content)
	var adminOther map[string]any
	require.NoError(t, common.UnmarshalJsonStr(admin[0].Other, &adminOther))
	assert.Equal(t, "bad_response_status_code", adminOther["error_code"])
	assert.NotContains(t, adminOther, logOtherContentPartsKey)
	assert.Equal(t, wantKey, adminOther[logOtherUserContentPartsKey].([]any)[0].(map[string]any)["key"])
	assert.NotContains(t, adminOther, logOtherUserErrorUnrecognizedKey)

	unknown := []*Log{{Type: LogTypeError, Content: "status_code=500, something nobody has seen", Other: other}}
	FormatAdminLogs(unknown)
	require.NoError(t, common.UnmarshalJsonStr(unknown[0].Other, &adminOther))
	assert.Equal(t, true, adminOther[logOtherUserErrorUnrecognizedKey])
	ownerUnknown := &Log{Type: LogTypeError, Content: "status_code=500, something nobody has seen", Other: other}
	formatUserLog(ownerUnknown)
	assert.NotContains(t, ownerUnknown.Other, logOtherUserErrorUnrecognizedKey)
}

func TestRefundLogHidesRawReasonFromOwner(t *testing.T) {
	owner := &Log{Type: LogTypeRefund, Other: `{"task_id":"task_1","reason":"upstream_create_failed: [服务信息已隐藏] please retry"}`}
	formatUserLog(owner)
	var other map[string]any
	require.NoError(t, common.UnmarshalJsonStr(owner.Other, &other))
	assert.Equal(t, usererror.Result{Code: usererror.CodeGenerationFailed}.Key(), other["reason"])
	assert.Equal(t, "task_1", other["task_id"])

	timedOut := &Log{Type: LogTypeRefund, Other: `{"task_id":"task_2","reason":"生成失败，请检查提示词和素材后请重新提交。","task_elapsed_seconds":1806}`}
	formatUserLog(timedOut)
	require.NoError(t, common.UnmarshalJsonStr(timedOut.Other, &other))
	assert.Equal(t, usererror.Result{Code: usererror.CodeTaskTimeout}.Key(), other["reason"])
}

// TestUserLogsHideRetriedAttemptErrors verifies that the error log of an
// attempt the gateway retried stays for administrators but is left out of the
// owner's log list, export and token log view, on every supported database.
func TestUserLogsHideRetriedAttemptErrors(t *testing.T) {
	for _, dialect := range []string{"sqlite", "mysql", "postgres"} {
		t.Run(dialect, func(t *testing.T) {
			var driver gorm.Dialector
			switch dialect {
			case "sqlite":
				driver = sqlite.Open(filepath.Join(t.TempDir(), "logs.db"))
			case "mysql":
				dsn := os.Getenv("TEST_MYSQL_DSN")
				if dsn == "" {
					t.Skip("TEST_MYSQL_DSN is not configured")
				}
				driver = mysql.Open(dsn)
			case "postgres":
				dsn := os.Getenv("TEST_POSTGRES_DSN")
				if dsn == "" {
					t.Skip("TEST_POSTGRES_DSN is not configured")
				}
				driver = postgres.Open(dsn)
			}
			db, err := gorm.Open(driver, &gorm.Config{})
			require.NoError(t, err)
			sqlDB, err := db.DB()
			require.NoError(t, err)
			t.Cleanup(func() { require.NoError(t, sqlDB.Close()) })
			require.NoError(t, db.Migrator().DropTable(&Log{}))
			require.NoError(t, db.AutoMigrate(&Log{}))
			t.Cleanup(func() { require.NoError(t, db.Migrator().DropTable(&Log{})) })
			originalLogDB := LOG_DB
			LOG_DB = db
			t.Cleanup(func() { LOG_DB = originalLogDB })

			retried := NewLogOther()
			retried.SetPublic("error_code", "do_request_failed")
			retried.SetAdmin(LogOtherWillRetryKey, true)
			final := NewLogOther()
			final.SetPublic("error_code", "do_request_failed")
			final.SetAdmin(LogOtherWillRetryKey, false)
			rows := []*Log{
				{UserId: 7, TokenId: 3, Type: LogTypeError, Content: "status_code=500, upstream error: do request failed", Other: retried.JSONString(), RequestId: "r1", CreatedAt: 1},
				{UserId: 7, TokenId: 3, Type: LogTypeConsume, Quota: 100, RequestId: "r1", CreatedAt: 2},
				{UserId: 7, TokenId: 3, Type: LogTypeError, Content: "status_code=500, upstream error: do request failed", Other: final.JSONString(), RequestId: "r2", CreatedAt: 3},
				{UserId: 7, TokenId: 3, Type: LogTypeError, Content: "status_code=502, bad gateway", RequestId: "r3", CreatedAt: 4},
			}
			require.NoError(t, db.Create(rows).Error)

			requestIds := func(logs []*Log) []string {
				ids := make([]string, 0, len(logs))
				for _, log := range logs {
					ids = append(ids, log.RequestId+":"+strconv.Itoa(log.Type))
				}
				return ids
			}
			want := []string{"r3:5", "r2:5", "r1:2"}

			userLogs, total, err := GetUserLogs(7, LogFilter{}, 0, 10)
			require.NoError(t, err)
			assert.EqualValues(t, 3, total)
			assert.Equal(t, want, requestIds(userLogs))

			var streamed []*Log
			require.NoError(t, StreamUserLogs(t.Context(), 7, LogFilter{}, func(log *Log) error {
				streamed = append(streamed, log)
				return nil
			}))
			assert.Equal(t, want, requestIds(streamed))

			tokenLogs, err := GetLogByTokenId(3)
			require.NoError(t, err)
			assert.Equal(t, want, requestIds(tokenLogs))

			adminLogs, adminTotal, err := GetAllLogs(LogFilter{Type: LogTypeError}, 0, 10)
			require.NoError(t, err)
			assert.EqualValues(t, 3, adminTotal, "administrators keep every attempt's error log")
			assert.Len(t, adminLogs, 3)
		})
	}
}

func TestLogListsCarryBilledTaskStatus(t *testing.T) {
	for _, dialect := range []string{"sqlite", "mysql", "postgres"} {
		t.Run(dialect, func(t *testing.T) {
			var driver gorm.Dialector
			switch dialect {
			case "sqlite":
				driver = sqlite.Open(filepath.Join(t.TempDir(), "logs.db"))
			case "mysql":
				dsn := os.Getenv("TEST_MYSQL_DSN")
				if dsn == "" {
					t.Skip("TEST_MYSQL_DSN is not configured")
				}
				driver = mysql.Open(dsn)
			case "postgres":
				dsn := os.Getenv("TEST_POSTGRES_DSN")
				if dsn == "" {
					t.Skip("TEST_POSTGRES_DSN is not configured")
				}
				driver = postgres.Open(dsn)
			}
			db, err := gorm.Open(driver, &gorm.Config{})
			require.NoError(t, err)
			sqlDB, err := db.DB()
			require.NoError(t, err)
			t.Cleanup(func() { require.NoError(t, sqlDB.Close()) })
			require.NoError(t, db.Migrator().DropTable(&Log{}, &Task{}))
			require.NoError(t, db.AutoMigrate(&Log{}, &Task{}))
			t.Cleanup(func() { require.NoError(t, db.Migrator().DropTable(&Log{}, &Task{})) })
			originalDB, originalLogDB := DB, LOG_DB
			DB, LOG_DB = db, db
			t.Cleanup(func() { DB, LOG_DB = originalDB, originalLogDB })

			require.NoError(t, db.Create([]*Task{
				{TaskID: "task_running", UserId: 7, Status: TaskStatusInProgress, Progress: "40%"},
				{TaskID: "task_other_user", UserId: 8, Status: TaskStatusSuccess, Progress: "100%"},
				{TaskID: "task_charged", UserId: 7, Status: TaskStatusSuccess, Progress: "100%", Quota: 900,
					PrivateData: TaskPrivateData{UpstreamChargeQuota: common.GetPointer(640)}},
			}).Error)
			taskOther := func(taskID string) string {
				other := NewLogOther()
				other.SetPublic("is_task", true)
				other.SetPublic("task_id", taskID)
				return other.JSONString()
			}
			require.NoError(t, db.Create([]*Log{
				{UserId: 7, Type: LogTypeConsume, Other: taskOther("task_running"), RequestId: "running", CreatedAt: 1},
				{UserId: 7, Type: LogTypeConsume, Other: taskOther("task_other_user"), RequestId: "foreign", CreatedAt: 2},
				{UserId: 7, Type: LogTypeConsume, Other: `{"task_id":"task_running"}`, RequestId: "chat", CreatedAt: 3},
			}).Error)

			statuses := func(logs []*Log) map[string]string {
				result := map[string]string{}
				for _, log := range logs {
					result[log.RequestId] = log.TaskStatus + "|" + log.TaskProgress
				}
				return result
			}
			want := map[string]string{
				"running": "IN_PROGRESS|40%",
				"foreign": "|",
				"chat":    "|",
			}

			userLogs, _, err := GetUserLogs(7, LogFilter{}, 0, 10)
			require.NoError(t, err)
			assert.Equal(t, want, statuses(userLogs))

			adminLogs, _, err := GetAllLogs(LogFilter{}, 0, 10)
			require.NoError(t, err)
			assert.Equal(t, want, statuses(adminLogs))

			// A task's log shows what the supplier charged once the task
			// succeeded with a reported charge, over the task's settled total.
			marginOther := func(taskID string, source string) string {
				other := NewLogOther()
				other.SetPublic("is_task", true)
				other.SetPublic("task_id", taskID)
				if source != "" {
					other.SetPublic("billing_source", source)
				}
				other.SetAdmin("gross_margin", map[string]any{"revenue_quota": 1000, "supply_quota": 700})
				return other.JSONString()
			}
			require.NoError(t, db.Create([]*Log{
				{UserId: 7, Type: LogTypeConsume, Other: marginOther("task_charged", ""), RequestId: "charged", CreatedAt: 4},
				{UserId: 7, Type: LogTypeConsume, Other: marginOther("task_charged", "card"), RequestId: "charged_card", CreatedAt: 5},
				{UserId: 7, Type: LogTypeConsume, Other: marginOther("task_running", ""), RequestId: "estimated", CreatedAt: 6},
			}).Error)
			adminLogs, _, err = GetAllLogs(LogFilter{}, 0, 10)
			require.NoError(t, err)
			margins := map[string]any{}
			for _, log := range adminLogs {
				if adminInfo, ok := parseLogOtherValues(log.Other)["admin_info"].(map[string]any); ok && adminInfo["gross_margin"] != nil {
					margins[log.RequestId] = adminInfo["gross_margin"]
				}
			}
			assert.Equal(t, map[string]any{
				"charged":      map[string]any{"revenue_quota": float64(900), "supply_quota": float64(640), "supply_source": "upstream"},
				"charged_card": map[string]any{"revenue_quota": float64(1000), "supply_quota": float64(640), "supply_source": "upstream"},
				"estimated":    map[string]any{"revenue_quota": float64(1000), "supply_quota": float64(700)},
			}, margins)
		})
	}
}
