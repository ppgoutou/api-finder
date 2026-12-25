package controller

import (
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"sort"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/service/authz"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/alicebob/miniredis/v2"
	"github.com/go-redis/redis/v8"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func setupManageUserTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	require.NoError(t, i18n.Init())
	previousDB, previousLogDB := model.DB, model.LOG_DB
	previousRedisEnabled, previousSecret := common.RedisEnabled, common.SessionSecret
	previousMainDatabaseType, previousLogDatabaseType := common.MainDatabaseType(), common.LogDatabaseType()
	dialect := os.Getenv("TEST_MANAGE_USER_DIALECT")
	if dialect == "" {
		dialect = "sqlite"
	}
	databaseTypes := map[string]common.DatabaseType{
		"sqlite": common.DatabaseTypeSQLite, "mysql": common.DatabaseTypeMySQL, "postgres": common.DatabaseTypePostgreSQL,
	}
	require.Contains(t, databaseTypes, dialect)
	dsn := os.Getenv("TEST_" + strings.ToUpper(dialect) + "_DSN")
	db, _ := newAuditTestDatabase(t, dialect, dsn)
	logDB := db
	if os.Getenv("TEST_MANAGE_USER_SEPARATE_LOG_DB") == "1" {
		logDB, _ = newAuditTestDatabase(t, dialect, dsn)
	}
	model.DB, model.LOG_DB = db, logDB
	common.RedisEnabled = false
	common.SessionSecret = "manage-user-test-secret"
	common.SetDatabaseTypes(databaseTypes[dialect], databaseTypes[dialect])

	t.Cleanup(func() {
		model.DB, model.LOG_DB = previousDB, previousLogDB
		common.RedisEnabled, common.SessionSecret = previousRedisEnabled, previousSecret
		common.SetDatabaseTypes(previousMainDatabaseType, previousLogDatabaseType)
		sqlDB, err := db.DB()
		if err == nil {
			_ = sqlDB.Close()
		}
		if logDB != db {
			sqlLogDB, err := logDB.DB()
			if err == nil {
				_ = sqlLogDB.Close()
			}
		}
	})
	require.NoError(t, db.AutoMigrate(&model.User{}, &model.UserSession{}, &model.CasbinRule{}, &model.AuthzRole{}, &model.AuthFlow{}, &model.TwoFA{}, &model.PasskeyCredential{}, &model.UserAccessToken{}, &model.AffRebate{}, &model.NewUserTopupBonus{}))
	require.NoError(t, logDB.AutoMigrate(&model.Log{}, &model.AuditLog{}))
	versionQuery := "SELECT version()"
	if dialect == "sqlite" {
		versionQuery = "SELECT sqlite_version()"
	}
	var version string
	require.NoError(t, db.Raw(versionQuery).Scan(&version).Error)
	t.Logf("database: %s %s, separate log database: %v", dialect, version, logDB != db)
	return db
}

func performManageUserRequest(t *testing.T, body string) *httptest.ResponseRecorder {
	t.Helper()
	return performVerifiedManageUserRequest(t, body, service.AuthIdentity{UserID: 9999}, "")
}

// performVerifiedManageUserRequest drives ManageUser as the root operator from
// a dashboard login session, carrying the step-up proof status or role changes need.
func performVerifiedManageUserRequest(t *testing.T, body string, identity service.AuthIdentity, proof string) *httptest.ResponseRecorder {
	t.Helper()
	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodPost, "/api/user/manage", strings.NewReader(body))
	c.Request.Header.Set("Content-Type", "application/json")
	if proof != "" {
		c.Request.Header.Set("X-Security-Proof", proof)
	}
	c.Set("id", identity.UserID)
	c.Set("role", common.RoleRootUser)
	c.Set("username", "root-operator")
	c.Set("session_id", identity.SessionID)
	c.Set("auth_version", identity.UserAuthVersion)
	c.Set("session_version", identity.SessionVersion)
	c.Set(common.RequestIdKey, "quota-test-request")
	ManageUser(c)
	return recorder
}

// manageUserProof signs the root operator in and issues a password-method proof
// bound to one ManageUser operation.
func manageUserProof(t *testing.T, db *gorm.DB, operation service.VerificationOperation) (service.AuthIdentity, string) {
	t.Helper()
	operator := createQuotaTestOperator(t, db, common.RoleRootUser)
	require.NoError(t, model.PublishUserAuthCache(operator.Id))
	bundle, err := service.CreateLoginSession(operator.Id, "password", "127.0.0.1", "manage-user-test")
	require.NoError(t, err)
	identity, err := service.ParseAccessToken(bundle.AccessToken)
	require.NoError(t, err)
	binding, err := service.BindVerificationOperation(operation)
	require.NoError(t, err)
	proof, _, err := service.IssueSecurityProof(identity, service.VerificationMethodPassword, binding)
	require.NoError(t, err)
	return identity, proof
}

func TestManageUserDisableAdvancesAuthVersionOnceAndRevokesSession(t *testing.T) {
	db := setupManageUserTestDB(t)
	now := time.Now().Unix()
	user := model.User{
		Username: "managed-disable-user", Password: "password", Role: common.RoleCommonUser,
		Status: common.UserStatusEnabled, Group: "default", AuthVersion: 1,
	}
	require.NoError(t, db.Create(&user).Error)
	require.NoError(t, db.Create(&model.UserSession{
		SID: "managed-disable-session", UserID: user.Id, Version: 1, UserAuthVersion: 1,
		Status: model.UserSessionStatusActive, RefreshHash: "refresh-hash", LoginMethod: "password",
		LastActiveAt: now, ExpiresAt: now + 3600,
	}).Error)

	identity, proof := manageUserProof(t, db, service.VerificationOperation{Scope: service.VerificationScopeAdminUserManage, Context: []byte(fmt.Sprintf(`{"user_id":%d,"action":"disable"}`, user.Id))})
	recorder := performVerifiedManageUserRequest(t, fmt.Sprintf(`{"id":%d,"action":"disable"}`, user.Id), identity, proof)
	assert.Equal(t, http.StatusOK, recorder.Code)
	assert.Contains(t, recorder.Body.String(), `"success":true`)

	var updated model.User
	require.NoError(t, db.First(&updated, user.Id).Error)
	assert.Equal(t, common.UserStatusDisabled, updated.Status)
	assert.EqualValues(t, 2, updated.AuthVersion)
	var session model.UserSession
	require.NoError(t, db.First(&session, "sid = ?", "managed-disable-session").Error)
	assert.Equal(t, model.UserSessionStatusRevoked, session.Status)
}

func TestManageUserDemoteAdvancesAuthVersionAndRevokesSessionsOnce(t *testing.T) {
	db := setupManageUserTestDB(t)
	previousMaster := common.IsMasterNode
	common.IsMasterNode = false
	t.Cleanup(func() { common.IsMasterNode = previousMaster })
	require.NoError(t, authz.Init(db))

	now := time.Now().Unix()
	user := model.User{
		Username: "managed-demote-user", Password: "password", Role: common.RoleAdminUser,
		Status: common.UserStatusEnabled, Group: "default", AuthVersion: 1,
	}
	require.NoError(t, db.Create(&user).Error)
	for _, sid := range []string{"managed-demote-session-one", "managed-demote-session-two"} {
		require.NoError(t, db.Create(&model.UserSession{
			SID: sid, UserID: user.Id, Version: 1, UserAuthVersion: 1,
			Status: model.UserSessionStatusActive, RefreshHash: "refresh-" + sid, LoginMethod: "password",
			LastActiveAt: now, ExpiresAt: now + 3600,
		}).Error)
	}

	sessionUpdateCount := 0
	require.NoError(t, db.Callback().Update().Before("gorm:update").Register("test:count_demote_session_updates", func(tx *gorm.DB) {
		if tx.Statement != nil && tx.Statement.Table == "user_sessions" {
			sessionUpdateCount++
		}
	}))

	identity, proof := manageUserProof(t, db, service.VerificationOperation{Scope: service.VerificationScopeAdminUserManage, Context: []byte(fmt.Sprintf(`{"user_id":%d,"action":"demote"}`, user.Id))})
	recorder := performVerifiedManageUserRequest(t, fmt.Sprintf(`{"id":%d,"action":"demote"}`, user.Id), identity, proof)
	assert.Equal(t, http.StatusOK, recorder.Code)
	assert.Contains(t, recorder.Body.String(), `"success":true`)

	var updated model.User
	require.NoError(t, db.First(&updated, user.Id).Error)
	assert.Equal(t, common.RoleCommonUser, updated.Role)
	assert.EqualValues(t, 2, updated.AuthVersion)
	var sessions []model.UserSession
	require.NoError(t, db.Where("user_id = ?", user.Id).Order("sid asc").Find(&sessions).Error)
	require.Len(t, sessions, 2)
	for _, session := range sessions {
		assert.Equal(t, model.UserSessionStatusRevoked, session.Status)
		assert.Equal(t, "admin_demote", session.RevokedReason)
	}
	assert.Equal(t, 1, sessionUpdateCount)
}

func TestManageUserDeleteReturnsImmediatelyAndUnknownActionFails(t *testing.T) {
	db := setupManageUserTestDB(t)
	deleted := model.User{
		Username: "managed-delete-user", Password: "password", Role: common.RoleCommonUser,
		Status: common.UserStatusEnabled, Group: "default", AuthVersion: 1, AffCode: "delete-aff",
	}
	require.NoError(t, db.Create(&deleted).Error)

	identity, proof := manageUserProof(t, db, service.VerificationOperation{Scope: service.VerificationScopeAdminUserDelete, Context: []byte(fmt.Sprintf(`{"user_id":%d}`, deleted.Id))})
	recorder := performVerifiedManageUserRequest(t, fmt.Sprintf(`{"id":%d,"action":"delete"}`, deleted.Id), identity, proof)
	assert.Contains(t, recorder.Body.String(), `"success":true`)
	var deletedCount int64
	require.NoError(t, db.Unscoped().Model(&model.User{}).Where("id = ? AND deleted_at IS NOT NULL", deleted.Id).Count(&deletedCount).Error)
	assert.EqualValues(t, 1, deletedCount)

	unchanged := model.User{
		Username: "managed-unknown-user", Password: "password", Role: common.RoleCommonUser,
		Status: common.UserStatusEnabled, Group: "default", AuthVersion: 1, AffCode: "unknown-aff",
	}
	require.NoError(t, db.Create(&unchanged).Error)
	recorder = performManageUserRequest(t, fmt.Sprintf(`{"id":%d,"action":"unknown"}`, unchanged.Id))
	assert.Contains(t, recorder.Body.String(), `"success":false`)
	require.NoError(t, db.First(&unchanged, unchanged.Id).Error)
	assert.EqualValues(t, 1, unchanged.AuthVersion)
	assert.Equal(t, common.UserStatusEnabled, unchanged.Status)
}

func createQuotaTestOperator(t *testing.T, db *gorm.DB, role int) model.User {
	t.Helper()
	if role == 0 {
		role = common.RoleRootUser
	}
	operator := model.User{Id: 9999, Username: "root-operator", Password: "root-operator-hash", Role: role, Status: common.UserStatusEnabled, AuthVersion: 1, AffCode: "root-operator-aff"}
	require.NoError(t, db.Create(&operator).Error)
	return operator
}

func TestManageUserQuotaRecordsTopupAndAudit(t *testing.T) {
	for _, tc := range []struct {
		name, mode, action, content string
		value, wantQuota            int
	}{
		{"add", "add", "user.quota_add", "Increased user quota by 500", 500, 1500},
		{"subtract", "subtract", "user.quota_subtract", "Decreased user quota by 500", 500, 500},
		{"override_up", "override", "user.quota_override", "Overrode user quota from 1000 to 1500", 1500, 1500},
		{"override_down", "override", "user.quota_override", "Overrode user quota from 1000 to 500", 500, 500},
		{"override_unchanged", "override", "user.quota_override", "Overrode user quota from 1000 to 1000", 1000, 1000},
		{"override_zero", "override", "user.quota_override", "Overrode user quota from 1000 to 0", 0, 0},
		{"override_negative", "override", "user.quota_override", "Overrode user quota from 1000 to -1", -1, -1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			db := setupManageUserTestDB(t)
			user := model.User{Username: "quota-owner", Role: common.RoleCommonUser, Quota: 1000, AffCode: "quota-owner-aff"}
			require.NoError(t, db.Create(&user).Error)
			createQuotaTestOperator(t, db, common.RoleRootUser)

			recorder := performManageUserRequest(t, fmt.Sprintf(`{"id":%d,"action":"add_quota","mode":%q,"value":%d}`, user.Id, tc.mode, tc.value))
			assert.Equal(t, http.StatusOK, recorder.Code)
			require.Contains(t, recorder.Body.String(), `"success":true`)
			require.NoError(t, db.First(&user, user.Id).Error)
			assert.Equal(t, tc.wantQuota, user.Quota)

			logs, total, err := model.GetAllLogs(model.LogFilter{Type: model.LogTypeTopup}, 0, 20)
			require.NoError(t, err)
			assert.EqualValues(t, 1, total)
			require.Len(t, logs, 1)
			assert.Equal(t, user.Id, logs[0].UserId)
			assert.Equal(t, user.Username, logs[0].Username)
			assert.Equal(t, tc.content, logs[0].Content)
			model.FormatAdminLogs(logs)
			var other model.AuditOther
			require.NoError(t, common.UnmarshalJsonStr(logs[0].Other, &other))
			assert.Equal(t, &model.AuditAdminInfo{AdminID: 9999, AdminUsername: "root-operator", AdminRole: common.RoleRootUser, AuthMethod: "session"}, other.AdminInfo)

			logs, total, err = model.GetUserLogs(user.Id, model.LogFilter{Type: model.LogTypeTopup}, 0, 20)
			require.NoError(t, err)
			assert.EqualValues(t, 1, total)
			require.Len(t, logs, 1)
			other = model.AuditOther{}
			require.NoError(t, common.UnmarshalJsonStr(logs[0].Other, &other))
			assert.Nil(t, other.AdminInfo)
			require.NotNil(t, other.Op)
			assert.Equal(t, tc.action, other.Op.Action)
			params, err := common.Marshal(other.Op.Params)
			require.NoError(t, err)
			expectedParams := model.AuditFields{"target_user_id": user.Id, "target_username": user.Username, "mode": tc.mode, "requested_quota": tc.value, "from": 1000, "to": tc.wantQuota}
			if tc.mode != "override" {
				expectedParams["quota"] = tc.value
			}
			expected, err := common.Marshal(expectedParams)
			require.NoError(t, err)
			assert.JSONEq(t, string(expected), string(params))
			assert.Equal(t, "quota-test-request", logs[0].RequestId)
			assert.Empty(t, logs[0].Ip, "recipient logs must not disclose the administrator IP")

			logs, total, err = model.GetUserLogs(9999, model.LogFilter{Type: model.LogTypeTopup}, 0, 20)
			require.NoError(t, err)
			assert.Zero(t, total)
			assert.Empty(t, logs)
			var audits []model.AuditLog
			require.NoError(t, model.LOG_DB.Find(&audits).Error)
			require.Len(t, audits, 1)
			assert.Equal(t, 9999, audits[0].UserId)
			assert.Equal(t, "root-operator", audits[0].Username)
			assert.Equal(t, tc.action, audits[0].Action)
			assert.True(t, audits[0].Success)
			params, err = common.Marshal(audits[0].Other.Op.Params)
			require.NoError(t, err)
			assert.JSONEq(t, string(expected), string(params))
			assert.Equal(t, "quota-test-request", audits[0].RequestId)
		})
	}
}

func TestManageUserQuotaTestCreditGrantsFixedAmountAndRecord(t *testing.T) {
	db := setupManageUserTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.TestCredit{}))
	originalRate := operation_setting.USDExchangeRate
	operation_setting.USDExchangeRate = 8
	t.Cleanup(func() { operation_setting.USDExchangeRate = originalRate })
	user := model.User{Username: "promo-owner", Role: common.RoleCommonUser, Quota: 1000, UsedQuota: 77, AffCode: "promo-owner-aff"}
	require.NoError(t, db.Create(&user).Error)
	operator := createQuotaTestOperator(t, db, common.RoleRootUser)
	wantQuota := int(10.0 / 8.0 * common.QuotaPerUnit)

	// A client-supplied value must not change the grant.
	recorder := performManageUserRequest(t, fmt.Sprintf(`{"id":%d,"action":"add_quota","mode":"test_credit","value":99999999}`, user.Id))
	require.Contains(t, recorder.Body.String(), `"success":true`)

	require.NoError(t, db.First(&user, user.Id).Error)
	assert.Equal(t, 1000+wantQuota, user.Quota)
	var credits []model.TestCredit
	require.NoError(t, db.Find(&credits).Error)
	require.Len(t, credits, 1)
	assert.Equal(t, user.Id, credits[0].UserId)
	assert.Equal(t, wantQuota, credits[0].Quota)
	assert.Equal(t, operator.Id, credits[0].OperatorId)
	assert.Equal(t, 77, credits[0].UsedQuotaAtGrant)
	var audit model.AuditLog
	require.NoError(t, model.LOG_DB.First(&audit).Error)
	assert.Equal(t, fmt.Sprintf("Granted test credit of %d", wantQuota), audit.Content)
}

func TestManageUserQuotaTestCreditKeepsWalletWhenRecordFails(t *testing.T) {
	db := setupManageUserTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.TestCredit{}))
	user := model.User{Username: "promo-owner", Role: common.RoleCommonUser, Quota: 1000, AffCode: "promo-owner-aff"}
	require.NoError(t, db.Create(&user).Error)
	createQuotaTestOperator(t, db, common.RoleRootUser)
	require.NoError(t, db.Callback().Create().Before("gorm:create").Register("test:fail_test_credit", func(tx *gorm.DB) {
		if tx.Statement.Table == "test_credits" {
			tx.AddError(errors.New("record unavailable"))
		}
	}))
	t.Cleanup(func() { _ = db.Callback().Create().Remove("test:fail_test_credit") })

	recorder := performManageUserRequest(t, fmt.Sprintf(`{"id":%d,"action":"add_quota","mode":"test_credit"}`, user.Id))

	require.Contains(t, recorder.Body.String(), `"success":false`)
	require.NoError(t, db.First(&user, user.Id).Error)
	assert.Equal(t, 1000, user.Quota, "a grant without its record must not reach the wallet")
}

func TestManageUserQuotaFailuresDoNotRecordTopup(t *testing.T) {
	for _, tc := range []struct {
		name, mode string
		value      int
		failUpdate bool
	}{
		{"zero_add", "add", 0, false},
		{"negative_subtract", "subtract", -1, false},
		{"invalid_mode", "invalid", 500, false},
		{"add_update_error", "add", 500, true},
		{"subtract_update_error", "subtract", 500, true},
		{"override_update_error", "override", 500, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			db := setupManageUserTestDB(t)
			createQuotaTestOperator(t, db, common.RoleRootUser)
			user := model.User{Username: "quota-owner", Role: common.RoleCommonUser, Quota: 1000}
			require.NoError(t, db.Create(&user).Error)
			if tc.failUpdate {
				require.NoError(t, db.Callback().Update().Before("gorm:update").Register("test:fail_quota_update", func(tx *gorm.DB) {
					if tx.Statement.Table == "users" {
						tx.AddError(errors.New("quota update unavailable"))
					}
				}))
			}
			recorder := performManageUserRequest(t, fmt.Sprintf(`{"id":%d,"action":"add_quota","mode":%q,"value":%d}`, user.Id, tc.mode, tc.value))
			assert.Contains(t, recorder.Body.String(), `"success":false`)
			require.NoError(t, db.First(&user, user.Id).Error)
			assert.Equal(t, 1000, user.Quota)
			var logCount, auditCount int64
			require.NoError(t, model.LOG_DB.Model(&model.Log{}).Count(&logCount).Error)
			require.NoError(t, model.LOG_DB.Model(&model.AuditLog{}).Count(&auditCount).Error)
			assert.Zero(t, logCount)
			assert.EqualValues(t, 1, auditCount)
			var audit model.AuditLog
			require.NoError(t, model.LOG_DB.First(&audit).Error)
			assert.False(t, audit.Success)
			params, err := common.Marshal(audit.Other.Op.Params)
			require.NoError(t, err)
			assert.NotContains(t, string(params), `"from"`)
			assert.NotContains(t, string(params), `"to"`)
			assert.NotContains(t, string(params), `"target_username"`)
			assert.NotContains(t, string(params), "quota update unavailable")
			reason := "invalid_parameters"
			if tc.failUpdate {
				reason = "database_error"
			}
			assert.Contains(t, string(params), `"failure_reason":"`+reason+`"`)
			assert.Contains(t, string(params), fmt.Sprintf(`"requested_quota":%d`, tc.value))
		})
	}
}

func TestManageUserQuotaLogFailureKeepsSuccessfulAdjustment(t *testing.T) {
	for _, failedTable := range []string{"logs", "audit_logs"} {
		t.Run(failedTable, func(t *testing.T) {
			db := setupManageUserTestDB(t)
			createQuotaTestOperator(t, db, common.RoleRootUser)
			user := model.User{Username: "quota-owner", Role: common.RoleCommonUser, Quota: 1000}
			require.NoError(t, db.Create(&user).Error)
			require.NoError(t, model.LOG_DB.Callback().Create().Before("gorm:create").Register("test:fail_quota_log", func(tx *gorm.DB) {
				if tx.Statement.Table == failedTable {
					tx.AddError(errors.New("quota log unavailable"))
				}
			}))
			recorder := performManageUserRequest(t, fmt.Sprintf(`{"id":%d,"action":"add_quota","mode":"add","value":500}`, user.Id))
			assert.Contains(t, recorder.Body.String(), `"success":true`)
			require.NoError(t, db.First(&user, user.Id).Error)
			assert.Equal(t, 1500, user.Quota)
			var logCount, auditCount int64
			require.NoError(t, model.LOG_DB.Model(&model.Log{}).Count(&logCount).Error)
			require.NoError(t, model.LOG_DB.Model(&model.AuditLog{}).Count(&auditCount).Error)
			if failedTable == "logs" {
				assert.Zero(t, logCount)
				assert.EqualValues(t, 1, auditCount)
			} else {
				assert.EqualValues(t, 1, logCount)
				assert.Zero(t, auditCount)
			}
		})
	}
}

func TestManageUserQuotaTargetsAndWalletBounds(t *testing.T) {
	for _, tc := range []struct {
		name, mode, reason                                string
		before, value, targetID, targetRole, operatorRole int
		deleted, failRead                                 bool
	}{
		{name: "zero_id", mode: "add", value: 1, reason: "invalid_parameters"},
		{name: "negative_id", mode: "subtract", value: 1, targetID: -1, reason: "invalid_parameters"},
		{name: "missing", mode: "override", value: 1, targetID: 12345, reason: "target_not_found"},
		{name: "deleted", mode: "add", value: 1, targetID: 1, deleted: true, reason: "target_not_found"},
		{name: "peer_admin", mode: "add", value: 1, targetID: 1, targetRole: common.RoleAdminUser, operatorRole: common.RoleAdminUser, reason: "permission_denied"},
		{name: "higher_role", mode: "override", value: 1, targetID: 1, targetRole: common.RoleRootUser, operatorRole: common.RoleAdminUser, reason: "permission_denied"},
		{name: "read_error", mode: "add", value: 1, targetID: 1, failRead: true, reason: "database_error"},
		{name: "add_overflow", mode: "add", before: common.MaxWalletQuota, value: 1, targetID: 1, reason: "quota_limit_exceeded"},
		{name: "subtract_underflow", mode: "subtract", before: -common.MaxWalletQuota, value: 1, targetID: 1, reason: "quota_limit_exceeded"},
		{name: "oversized_add", mode: "add", value: common.MaxWalletQuota + 1, targetID: 1, reason: "quota_limit_exceeded"},
		{name: "oversized_subtract", mode: "subtract", value: common.MaxWalletQuota + 1, targetID: 1, reason: "quota_limit_exceeded"},
		{name: "oversized_override", mode: "override", value: -common.MaxWalletQuota - 1, targetID: 1, reason: "quota_limit_exceeded"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			db := setupManageUserTestDB(t)
			createQuotaTestOperator(t, db, tc.operatorRole)
			user := model.User{Id: 1, Username: "private-target-name", Role: tc.targetRole, Quota: tc.before}
			require.NoError(t, db.Create(&user).Error)
			if tc.deleted {
				require.NoError(t, db.Delete(&user).Error)
			}
			if tc.failRead {
				require.NoError(t, db.Callback().Query().Before("gorm:query").Register("test:quota_read_error", func(tx *gorm.DB) {
					if tx.Statement.Table == "users" && len(tx.Statement.Selects) == 0 {
						tx.AddError(errors.New("private database error"))
					}
				}))
			}
			recorder := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(recorder)
			c.Request = httptest.NewRequest(http.MethodPost, "/api/user/manage", strings.NewReader(fmt.Sprintf(`{"id":%d,"action":"add_quota","mode":%q,"value":%d}`, tc.targetID, tc.mode, tc.value)))
			role := tc.operatorRole
			if role == 0 {
				role = common.RoleRootUser
			}
			c.Set("id", 9999)
			c.Set("role", role)
			ManageUser(c)
			require.Contains(t, recorder.Body.String(), `"success":false`)
			if tc.failRead {
				require.NoError(t, db.Callback().Query().Remove("test:quota_read_error"))
			}
			require.NoError(t, db.Unscoped().First(&user, user.Id).Error)
			assert.Equal(t, tc.before, user.Quota)
			var audits []model.AuditLog
			require.NoError(t, model.LOG_DB.Find(&audits).Error)
			require.Len(t, audits, 1)
			assert.False(t, audits[0].Success)
			params, err := common.Marshal(audits[0].Other.Op.Params)
			require.NoError(t, err)
			expected, err := common.Marshal(model.AuditFields{"target_user_id": tc.targetID, "mode": tc.mode, "requested_quota": tc.value, "failure_reason": tc.reason})
			require.NoError(t, err)
			assert.JSONEq(t, string(expected), string(params))
			assert.NotContains(t, audits[0].Content, user.Username)
			var count int64
			require.NoError(t, model.LOG_DB.Model(&model.Log{}).Count(&count).Error)
			assert.Zero(t, count)
		})
	}
}

func TestManageUserQuotaMiddlewareKeepsOneOperationPerRequest(t *testing.T) {
	db := setupManageUserTestDB(t)
	pat := "quota-middleware-test-token"
	operator := model.User{Id: 9999, Username: "root-operator", Role: common.RoleRootUser, Status: common.UserStatusEnabled, AuthVersion: 1, AccessToken: &pat, Quota: 1000}
	require.NoError(t, db.Create(&operator).Error)
	router := gin.New()
	router.Use(middleware.RequestId(), middleware.AccessTokenAudit())
	router.POST("/api/user/manage", middleware.AdminAuth(), ManageUser)
	for _, tc := range []struct {
		body, action string
		success      bool
	}{
		{`{"id":9999,"action":"add_quota","mode":"add","value":100}`, "user.quota_add", true},
		{`{"id":9999,"action":"add_quota","mode":"subtract","value":0}`, "user.quota_subtract", false},
		{`{"id":9999,"action":"add_quota","mode":"invalid","value":1}`, "generic", false},
		{`{"id":`, "generic", false},
	} {
		recorder := httptest.NewRecorder()
		request := httptest.NewRequest(http.MethodPost, "/api/user/manage", strings.NewReader(tc.body))
		request.Header.Set("Authorization", "Bearer "+pat)
		request.Header.Set("Content-Type", "application/json")
		router.ServeHTTP(recorder, request)
		assert.Equal(t, http.StatusOK, recorder.Code)
		assert.Contains(t, recorder.Body.String(), fmt.Sprintf(`"success":%t`, tc.success))
		requestID := recorder.Header().Get(common.RequestIdKey)
		require.NotEmpty(t, requestID)
		var audits []model.AuditLog
		require.NoError(t, model.LOG_DB.Where("request_id = ?", requestID).Find(&audits).Error)
		require.Len(t, audits, 2, "one operation audit and one PAT request audit")
		for _, audit := range audits {
			assert.Equal(t, tc.success, audit.Success)
			if audit.Category != model.AuditCategoryOperation {
				continue
			}
			assert.Equal(t, tc.action, audit.Action)
			assert.Equal(t, operator.Id, audit.UserId)
			assert.Equal(t, "/api/user/manage", audit.Route)
			if tc.success {
				params, err := common.Marshal(audit.Other.Op.Params)
				require.NoError(t, err)
				assert.Contains(t, string(params), `"target_user_id":9999`)
				assert.Contains(t, string(params), `"target_username":"root-operator"`)
			}
		}
		var count int64
		require.NoError(t, model.LOG_DB.Model(&model.Log{}).Where("request_id = ?", requestID).Count(&count).Error)
		if tc.success {
			assert.EqualValues(t, 1, count)
		} else {
			assert.Zero(t, count)
		}
	}
	require.NoError(t, db.First(&operator, operator.Id).Error)
	assert.Equal(t, 1100, operator.Quota)
}

func TestManageUserQuotaConcurrentSnapshots(t *testing.T) {
	db := setupManageUserTestDB(t)
	user := model.User{Username: "concurrent-quota", Quota: 1000}
	require.NoError(t, db.Create(&user).Error)
	var ready sync.WaitGroup
	ready.Add(2)
	release := make(chan struct{})
	require.NoError(t, db.Callback().Query().Before("gorm:query").Register("test:concurrent_quota_start", func(tx *gorm.DB) {
		if tx.Statement.Table == "users" {
			ready.Done()
			<-release
		}
	}))
	type result struct {
		adjustment *model.UserQuotaAdjustment
		err        error
		value      int
	}
	results := make(chan result, 2)
	for _, value := range []int{10, 20} {
		go func(value int) {
			adjustment, err := model.AdjustUserQuota(user.Id, common.RoleRootUser, "add", value)
			results <- result{adjustment, err, value}
		}(value)
	}
	ready.Wait()
	close(release)
	var committed []model.UserQuotaAdjustment
	for range 2 {
		result := <-results
		if result.err != nil {
			require.True(t, common.UsingMainDatabase(common.DatabaseTypeSQLite), "row-locking databases must serialize both adjustments: %v", result.err)
			assert.Contains(t, strings.ToLower(result.err.Error()), "locked")
			assert.Nil(t, result.adjustment)
			continue
		}
		require.NotNil(t, result.adjustment)
		assert.Equal(t, result.value, result.adjustment.After-result.adjustment.Before)
		committed = append(committed, *result.adjustment)
	}
	require.NoError(t, db.Callback().Query().Remove("test:concurrent_quota_start"))
	require.NotEmpty(t, committed)
	sort.Slice(committed, func(i, j int) bool { return committed[i].Before < committed[j].Before })
	balance := 1000
	for _, adjustment := range committed {
		assert.Equal(t, balance, adjustment.Before)
		balance = adjustment.After
	}
	require.NoError(t, db.First(&user, user.Id).Error)
	assert.Equal(t, balance, user.Quota)
}

func TestManageUserQuotaCacheUsesCommittedIntegerDifference(t *testing.T) {
	for _, tc := range []struct {
		name, mode                               string
		before, cached, value, after, wantCached int
		failUpdate, failCache, missingCache      bool
	}{
		{name: "add_preserves_reservations", mode: "add", before: 1000, cached: 900, value: 500, after: 1500, wantCached: 1400},
		{name: "subtract_preserves_reservations", mode: "subtract", before: 1000, cached: 900, value: 500, after: 500, wantCached: 400},
		{name: "override_preserves_reservations", mode: "override", before: 1000, cached: 900, value: 2000, after: 2000, wantCached: 1900},
		{name: "large_odd_difference", mode: "override", before: common.MaxWalletQuota - 1, cached: common.MaxWalletQuota - 1, value: -common.MaxWalletQuota, after: -common.MaxWalletQuota, wantCached: -common.MaxWalletQuota},
		{name: "rollback_does_not_change_cache", mode: "subtract", before: 1000, cached: 900, value: 500, after: 1000, wantCached: 900, failUpdate: true},
		{name: "cache_error_keeps_committed_change", mode: "add", before: 1000, value: 500, after: 1500, failCache: true},
		{name: "missing_cache_is_not_partially_created", mode: "add", before: 1000, value: 500, after: 1500, missingCache: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			db := setupManageUserTestDB(t)
			operator := createQuotaTestOperator(t, db, common.RoleRootUser)
			server := miniredis.RunT(t)
			oldRDB := common.RDB
			common.RDB = redis.NewClient(&redis.Options{Addr: server.Addr(), MaxRetries: -1})
			common.RedisEnabled = true
			t.Cleanup(func() { _ = common.RDB.Close(); common.RDB = oldRDB })
			user := model.User{Username: "cached-quota", Quota: tc.before, AuthVersion: 1}
			require.NoError(t, db.Create(&user).Error)
			cache, err := model.GetUserCache(user.Id)
			require.NoError(t, err)
			assert.Equal(t, tc.before, cache.Quota)
			_, err = model.GetUserCache(operator.Id)
			require.NoError(t, err)
			keys := server.Keys()
			var quotaKey string
			for _, key := range keys {
				if server.HGet(key, "Id") == strconv.Itoa(user.Id) && server.HGet(key, "Quota") != "" {
					quotaKey = key
					break
				}
			}
			require.NotEmpty(t, quotaKey)
			server.HSet(quotaKey, "Quota", strconv.Itoa(tc.cached))
			if tc.missingCache {
				server.Del(quotaKey)
			}
			if tc.failCache {
				server.SetError("ERR quota cache unavailable")
			}
			if tc.failUpdate {
				require.NoError(t, db.Callback().Update().After("gorm:update").Register("test:cache_quota_rollback", func(tx *gorm.DB) {
					if tx.Statement.Table == "users" {
						tx.AddError(errors.New("quota rollback"))
					}
				}))
			}
			recorder := performManageUserRequest(t, fmt.Sprintf(`{"id":%d,"action":"add_quota","mode":%q,"value":%d}`, user.Id, tc.mode, tc.value))
			assert.Contains(t, recorder.Body.String(), fmt.Sprintf(`"success":%t`, !tc.failUpdate))
			require.NoError(t, db.First(&user, user.Id).Error)
			assert.Equal(t, tc.after, user.Quota)
			if tc.missingCache {
				// Log username lookup may hydrate the whole user after commit.
				if server.Exists(quotaKey) {
					assert.Equal(t, strconv.Itoa(user.Id), server.HGet(quotaKey, "Id"))
					assert.NotEmpty(t, server.HGet(quotaKey, "CacheSchema"))
					assert.Equal(t, strconv.Itoa(tc.after), server.HGet(quotaKey, "Quota"))
				}
			} else if !tc.failCache {
				assert.Equal(t, strconv.Itoa(tc.wantCached), server.HGet(quotaKey, "Quota"))
			}
		})
	}
}

func TestRegisterRejectsUnknownInvitationCodeAndAcceptsLowerCase(t *testing.T) {
	db := setupManageUserTestDB(t)
	previousRegister, previousPassword, previousEmail := common.RegisterEnabled, common.PasswordRegisterEnabled, common.EmailVerificationEnabled
	common.RegisterEnabled, common.PasswordRegisterEnabled, common.EmailVerificationEnabled = true, true, false
	t.Cleanup(func() {
		common.RegisterEnabled, common.PasswordRegisterEnabled, common.EmailVerificationEnabled = previousRegister, previousPassword, previousEmail
	})
	inviter := model.User{Username: "inviter", Password: "password123", AffCode: "V72X9N6C", Status: common.UserStatusEnabled}
	require.NoError(t, db.Create(&inviter).Error)

	register := func(username string, affCode string) map[string]any {
		recorder := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(recorder)
		body := fmt.Sprintf(`{"username":%q,"password":"password123","aff_code":%q}`, username, affCode)
		c.Request = httptest.NewRequest(http.MethodPost, "/api/user/register", strings.NewReader(body))
		c.Request.Header.Set("CF-IPCountry", "jp")
		// The peer is a Cloudflare edge, so the visitor is the forwarded one.
		c.Request.RemoteAddr = "172.69.1.1:443"
		c.Request.Header.Set("CF-Connecting-IP", "203.0.113.7")
		Register(c)
		var response map[string]any
		require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
		return response
	}

	rejected := register("typo_user", "NOPE0000")
	assert.Equal(t, false, rejected["success"])
	assert.Equal(t, "Invalid invitation code", rejected["message"])
	var count int64
	require.NoError(t, db.Model(&model.User{}).Where("username = ?", "typo_user").Count(&count).Error)
	assert.Zero(t, count, "a rejected code must not create the account")

	accepted := register("invited_user", " v72x9n6c ")
	require.Equal(t, true, accepted["success"], accepted["message"])
	var invited model.User
	require.NoError(t, db.Where("username = ?", "invited_user").First(&invited).Error)
	assert.Equal(t, inviter.Id, invited.InviterId)
	assert.Regexp(t, `^[A-HJ-NP-Z2-9]{8}$`, invited.AffCode)
	assert.Equal(t, "JP", invited.RegisterCountry)
	assert.Equal(t, "203.0.113.7", invited.RegisterIP)
}

func TestGetAffInviteesMasksIdentityAndOnlyListsOwnInvitees(t *testing.T) {
	db := setupManageUserTestDB(t)
	inviter := model.User{Username: "inviter", Password: "password123", AffCode: "INVITER1"}
	other := model.User{Username: "other", Password: "password123", AffCode: "OTHER001"}
	require.NoError(t, db.Create(&inviter).Error)
	require.NoError(t, db.Create(&other).Error)
	require.NoError(t, db.Create(&model.User{Username: "first", DisplayName: "胡小明", Email: "alice@gmail.com", Password: "password123", AffCode: "A0000001", InviterId: inviter.Id, Status: common.UserStatusEnabled}).Error)
	require.NoError(t, db.Create(&model.User{Username: "second", Password: "password123", AffCode: "A0000002", InviterId: inviter.Id, Status: common.UserStatusDisabled}).Error)
	require.NoError(t, db.Create(&model.User{Username: "elsewhere", Password: "password123", AffCode: "A0000003", InviterId: other.Id}).Error)

	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodGet, "/api/user/aff/invitees?p=1&page_size=10", nil)
	c.Set("id", inviter.Id)
	GetAffInvitees(c)

	var response struct {
		Success bool `json:"success"`
		Data    struct {
			Total int `json:"total"`
			Items []struct {
				Name   string `json:"name"`
				Email  string `json:"email"`
				Status int    `json:"status"`
			} `json:"items"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
	require.True(t, response.Success)
	assert.Equal(t, 2, response.Data.Total)
	require.Len(t, response.Data.Items, 2)
	assert.Equal(t, "s**", response.Data.Items[0].Name)
	assert.Equal(t, "", response.Data.Items[0].Email)
	assert.Equal(t, common.UserStatusDisabled, response.Data.Items[0].Status)
	assert.Equal(t, "胡**", response.Data.Items[1].Name)
	assert.Equal(t, "a***@gmail.com", response.Data.Items[1].Email)
	assert.NotContains(t, recorder.Body.String(), "alice@")
}

func TestAffRebateHoldsEachRebateThenSettlesAndFollowsRefunds(t *testing.T) {
	db := setupManageUserTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.TopUp{}, &model.Redemption{}))
	confirmPaymentComplianceForTest(t)
	previousPercent, previousHoldDays := common.AffRebatePercent, common.AffRebateHoldDays
	common.AffRebatePercent, common.AffRebateHoldDays = 3, 7
	t.Cleanup(func() { common.AffRebatePercent, common.AffRebateHoldDays = previousPercent, previousHoldDays })

	inviter := model.User{Username: "inviter", Password: "password123", AffCode: "INVITER1", Status: common.UserStatusEnabled}
	require.NoError(t, db.Create(&inviter).Error)
	invitee := model.User{Username: "invitee", DisplayName: "胡小明", Email: "alice@gmail.com", Password: "password123", AffCode: "INVITEE1", InviterId: inviter.Id, Status: common.UserStatusEnabled}
	require.NoError(t, db.Create(&invitee).Error)
	loner := model.User{Username: "loner", Password: "password123", AffCode: "LONER001", Status: common.UserStatusEnabled}
	require.NoError(t, db.Create(&loner).Error)

	inviterWallet := func() int {
		var user model.User
		require.NoError(t, db.First(&user, inviter.Id).Error)
		assert.Zero(t, user.AffQuota, "rebates never pass through the manually transferable aff_quota")
		return user.Quota
	}
	rebateFor := func(sourceType, sourceRef string) model.AffRebate {
		var rebate model.AffRebate
		require.NoError(t, db.Where("source_type = ? AND source_ref = ?", sourceType, sourceRef).First(&rebate).Error)
		return rebate
	}
	topUp := func(tradeNo string, userId int) {
		require.NoError(t, db.Create(&model.TopUp{UserId: userId, Amount: 10, Money: 10, TradeNo: tradeNo, PaymentMethod: model.PaymentMethodStripe, PaymentProvider: model.PaymentProviderStripe, Status: common.TopUpStatusPending}).Error)
		require.NoError(t, model.Recharge(tradeNo, "cus_test", "127.0.0.1"))
	}

	topUp("stripe-held", invitee.Id)
	topUp("stripe-loner", loner.Id)
	topUpRebate := int(10*common.QuotaPerUnit) * 3 / 100
	held := rebateFor(model.AffRebateSourceTopUp, "stripe-held")
	assert.Equal(t, model.AffRebateStatusPending, held.Status)
	assert.Equal(t, topUpRebate, held.RebateQuota)
	assert.Equal(t, held.CreatedAt+7*24*60*60, held.AvailableAt)
	var rebateCount int64
	require.NoError(t, db.Model(&model.AffRebate{}).Count(&rebateCount).Error)
	assert.Equal(t, int64(1), rebateCount, "a top-up by a user nobody invited earns no rebate")

	redemption := model.Redemption{Key: "rebate-redemption-key-0000000001", Status: common.RedemptionCodeStatusEnabled, Quota: 1000}
	require.NoError(t, db.Create(&redemption).Error)
	_, err := model.Redeem(redemption.Key, invitee.Id, "")
	require.NoError(t, err)
	redeemed := rebateFor(model.AffRebateSourceRedemption, strconv.Itoa(redemption.Id))
	assert.Equal(t, 30, redeemed.RebateQuota)
	// Earned the same second as the top-up rebate; give it a later date so the
	// two settle on different runs.
	require.NoError(t, db.Model(&model.AffRebate{}).Where("id = ?", redeemed.Id).Update("available_at", held.AvailableAt+24*60*60).Error)
	redeemed.AvailableAt = held.AvailableAt + 24*60*60

	settled, err := model.SettleDueAffRebates(held.AvailableAt - 1)
	require.NoError(t, err)
	assert.Zero(t, settled, "nothing reaches the wallet before its holding period ends")
	assert.Zero(t, inviterWallet())

	settled, err = model.SettleDueAffRebates(held.AvailableAt)
	require.NoError(t, err)
	assert.Equal(t, 1, settled, "only the rebate whose date has come settles")
	assert.Equal(t, topUpRebate, inviterWallet())
	assert.Equal(t, model.AffRebateStatusSettled, rebateFor(model.AffRebateSourceTopUp, "stripe-held").Status)
	settled, err = model.SettleDueAffRebates(held.AvailableAt)
	require.NoError(t, err)
	assert.Zero(t, settled, "a settled rebate is never paid twice")

	topUp("stripe-refunded-early", invitee.Id)
	_, err = model.ReverseStripeTopUp("stripe-refunded-early", common.TopUpStatusRefunded, "127.0.0.1")
	require.NoError(t, err)
	assert.Equal(t, model.AffRebateStatusReversed, rebateFor(model.AffRebateSourceTopUp, "stripe-refunded-early").Status)
	assert.Equal(t, topUpRebate, inviterWallet(), "a refund during the holding period never touches the wallet")

	_, err = model.ReverseStripeTopUp("stripe-held", common.TopUpStatusDisputed, "127.0.0.1")
	require.NoError(t, err)
	assert.Zero(t, inviterWallet(), "a settled rebate is taken back from the wallet")
	_, err = model.RestoreDisputedStripeTopUp("stripe-held", "127.0.0.1")
	require.NoError(t, err)
	assert.Equal(t, model.AffRebateStatusPending, rebateFor(model.AffRebateSourceTopUp, "stripe-held").Status)
	settled, err = model.SettleDueAffRebates(held.AvailableAt)
	require.NoError(t, err)
	assert.Equal(t, 1, settled)
	assert.Equal(t, topUpRebate, inviterWallet())

	summary, err := model.GetAffRebateSummary(inviter.Id)
	require.NoError(t, err)
	assert.Equal(t, 30, summary.PendingQuota)
	assert.Equal(t, topUpRebate+30, summary.EarnedQuota)

	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodGet, "/api/user/aff/rebates?p=1&page_size=10", nil)
	c.Set("id", inviter.Id)
	GetAffRebates(c)
	var response struct {
		Success bool `json:"success"`
		Data    struct {
			Items []struct {
				InviteeName  string `json:"invitee_name"`
				InviteeEmail string `json:"invitee_email"`
				SourceType   string `json:"source_type"`
				Status       string `json:"status"`
				AvailableAt  int64  `json:"available_at"`
			} `json:"items"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
	require.True(t, response.Success)
	require.Len(t, response.Data.Items, 3)
	assert.Equal(t, model.AffRebateStatusReversed, response.Data.Items[0].Status)
	assert.Equal(t, model.AffRebateSourceRedemption, response.Data.Items[1].SourceType)
	assert.Equal(t, redeemed.AvailableAt, response.Data.Items[1].AvailableAt)
	assert.Equal(t, "胡**", response.Data.Items[2].InviteeName)
	assert.Equal(t, "a***@gmail.com", response.Data.Items[2].InviteeEmail)
	assert.NotContains(t, recorder.Body.String(), "stripe-held", "the invitee's order number stays private")
}

func TestAffCommissionRateFollowsSignupWindowAndWithdrawsAsCash(t *testing.T) {
	db := setupManageUserTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.TopUp{}, &model.Redemption{}, &model.AffWithdrawal{}))
	confirmPaymentComplianceForTest(t)
	previous := []any{common.AffRebatePercent, common.AffRebateWindowDays, common.AffRebateLaterPercent, common.AffRebateHoldDays, common.AffWithdrawEnabled, common.AffWithdrawMinQuota}
	common.AffRebatePercent, common.AffRebateWindowDays, common.AffRebateLaterPercent = 10, 30, 2
	common.AffRebateHoldDays, common.AffWithdrawEnabled, common.AffWithdrawMinQuota = 0, true, 1000
	t.Cleanup(func() {
		common.AffRebatePercent, common.AffRebateWindowDays, common.AffRebateLaterPercent = previous[0].(float64), previous[1].(int), previous[2].(float64)
		common.AffRebateHoldDays, common.AffWithdrawEnabled, common.AffWithdrawMinQuota = previous[3].(int), previous[4].(bool), previous[5].(int)
	})

	now := common.GetTimestamp()
	inviter := model.User{Username: "inviter", Password: "password123", AffCode: "INVITER1", Status: common.UserStatusEnabled}
	require.NoError(t, db.Create(&inviter).Error)
	fresh := model.User{Username: "fresh", Password: "password123", AffCode: "FRESH001", InviterId: inviter.Id, Status: common.UserStatusEnabled, CreatedAt: now - 29*24*60*60}
	require.NoError(t, db.Create(&fresh).Error)
	veteran := model.User{Username: "veteran", Password: "password123", AffCode: "VETERAN1", InviterId: inviter.Id, Status: common.UserStatusEnabled, CreatedAt: now - 31*24*60*60}
	require.NoError(t, db.Create(&veteran).Error)

	topUp := func(tradeNo string, userId int) {
		require.NoError(t, db.Create(&model.TopUp{UserId: userId, Amount: 10, Money: 10, TradeNo: tradeNo, PaymentMethod: model.PaymentMethodStripe, PaymentProvider: model.PaymentProviderStripe, Status: common.TopUpStatusPending}).Error)
		require.NoError(t, model.Recharge(tradeNo, "cus_test", "127.0.0.1"))
	}
	inviterBalances := func() (int, int) {
		var user model.User
		require.NoError(t, db.First(&user, inviter.Id).Error)
		return user.AffQuota, user.Quota
	}
	paid := int(10 * common.QuotaPerUnit)

	topUp("stripe-fresh", fresh.Id)
	topUp("stripe-veteran", veteran.Id)
	var rebates []model.AffRebate
	require.NoError(t, db.Order("id").Find(&rebates).Error)
	require.Len(t, rebates, 2)
	assert.Equal(t, paid*10/100, rebates[0].RebateQuota, "a payment inside the first 30 days earns the higher rate")
	assert.Equal(t, paid*2/100, rebates[1].RebateQuota, "a payment after the window earns the later rate")

	settled, err := model.SettleDueAffRebates(now + 1)
	require.NoError(t, err)
	assert.Equal(t, 2, settled)
	commission, wallet := inviterBalances()
	assert.Equal(t, paid*12/100, commission, "with withdrawals on, rebates settle into the commission balance")
	assert.Zero(t, wallet)
	require.NoError(t, db.First(&rebates[0], rebates[0].Id).Error)
	assert.Equal(t, model.AffRebateStatusCredited, rebates[0].Status)

	request := model.AffWithdrawalRequest{Quota: 999, Method: "alipay", Account: "payee@example.com", AccountName: "Payee"}
	_, err = model.CreateAffWithdrawal(inviter.Id, request)
	assert.ErrorContains(t, err, "Minimum withdrawal is")
	request.Quota = commission + 1
	_, err = model.CreateAffWithdrawal(inviter.Id, request)
	assert.EqualError(t, err, "Commission balance is insufficient")
	request.Quota, request.Method = 50000, "bank"
	_, err = model.CreateAffWithdrawal(inviter.Id, request)
	assert.EqualError(t, err, "Choose a payout method")

	request.Method = "alipay"
	declined, err := model.CreateAffWithdrawal(inviter.Id, request)
	require.NoError(t, err)
	commission, _ = inviterBalances()
	assert.Equal(t, paid*12/100-50000, commission, "a request takes the quota out of the commission balance at once")
	_, err = model.ProcessAffWithdrawal(declined.Id, false, "wrong account")
	require.NoError(t, err)
	commission, _ = inviterBalances()
	assert.Equal(t, paid*12/100, commission, "a declined withdrawal returns its quota")

	request.Quota = paid * 12 / 100
	withdrawn, err := model.CreateAffWithdrawal(inviter.Id, request)
	require.NoError(t, err)
	done, err := model.ProcessAffWithdrawal(withdrawn.Id, true, "alipay 2026120200001")
	require.NoError(t, err)
	assert.Equal(t, model.AffWithdrawalStatusPaid, done.Status)
	_, err = model.ProcessAffWithdrawal(withdrawn.Id, false, "")
	assert.EqualError(t, err, "This withdrawal has already been processed")
	pending, err := model.SumPendingAffWithdrawals(inviter.Id)
	require.NoError(t, err)
	assert.Zero(t, pending)

	_, err = model.ReverseStripeTopUp("stripe-veteran", common.TopUpStatusRefunded, "127.0.0.1")
	require.NoError(t, err)
	commission, wallet = inviterBalances()
	assert.Zero(t, commission)
	assert.Equal(t, -paid*2/100, wallet, "a refund after the rebate was withdrawn is taken from the wallet")
}

func TestAffPromoEndSwitchesEveryLaterPaymentToTheLaterRate(t *testing.T) {
	db := setupManageUserTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.TopUp{}, &model.Redemption{}))
	confirmPaymentComplianceForTest(t)
	previous := []any{common.AffRebatePercent, common.AffRebateWindowDays, common.AffRebateLaterPercent, common.AffPromoEndsAt, common.AffPromoName}
	t.Cleanup(func() {
		common.AffRebatePercent, common.AffRebateWindowDays, common.AffRebateLaterPercent = previous[0].(float64), previous[1].(int), previous[2].(float64)
		common.AffPromoEndsAt, common.AffPromoName = previous[3].(int64), previous[4].(string)
	})
	now := common.GetTimestamp()
	common.AffRebatePercent, common.AffRebateWindowDays, common.AffRebateLaterPercent = 10, 30, 2
	common.AffPromoEndsAt, common.AffPromoName = now+3600, "Christmas special"

	inviter := model.User{Username: "inviter", Password: "password123", AffCode: "INVITER1", Status: common.UserStatusEnabled}
	require.NoError(t, db.Create(&inviter).Error)
	userA := model.User{Username: "usera", Password: "password123", AffCode: "USERA001", InviterId: inviter.Id, Status: common.UserStatusEnabled, CreatedAt: now - 60}
	require.NoError(t, db.Create(&userA).Error)
	userB := model.User{Username: "userb", Password: "password123", AffCode: "USERB001", InviterId: inviter.Id, Status: common.UserStatusEnabled, CreatedAt: now - 60}
	require.NoError(t, db.Create(&userB).Error)
	topUp := func(tradeNo string, userId int) int {
		require.NoError(t, db.Create(&model.TopUp{UserId: userId, Amount: 10, Money: 10, TradeNo: tradeNo, PaymentMethod: model.PaymentMethodStripe, PaymentProvider: model.PaymentProviderStripe, Status: common.TopUpStatusPending}).Error)
		require.NoError(t, model.Recharge(tradeNo, "cus_test", "127.0.0.1"))
		var rebate model.AffRebate
		require.NoError(t, db.Where("source_ref = ?", tradeNo).First(&rebate).Error)
		return rebate.RebateQuota
	}
	paid := int(10 * common.QuotaPerUnit)

	assert.Equal(t, paid*10/100, topUp("stripe-a-before-end", userA.Id), "a payment before the end earns the promotion rate")
	terms := affProgramTerms()
	assert.Equal(t, common.AffPromoEndsAt, terms["promo_ends_at"])
	assert.Equal(t, 10.0, terms["rebate_percent"])

	common.AffPromoEndsAt = now - 1
	assert.Equal(t, paid*2/100, topUp("stripe-b-after-end", userB.Id), "signed up during the promotion but paid after it: later rate")
	assert.Equal(t, paid*2/100, topUp("stripe-a-after-end", userA.Id), "a payment after the end earns the later rate even inside 30 days")
	terms = affProgramTerms()
	assert.Equal(t, 2.0, terms["rebate_percent"], "once over, the page shows the later rate for every payment")
	assert.Equal(t, 0, terms["window_days"])
	assert.Equal(t, int64(0), terms["promo_ends_at"])
}

func TestUpdateOptionRejectsInvalidAffRebateSettings(t *testing.T) {
	confirmPaymentComplianceForTest(t)
	cases := []struct {
		body    string
		message string
	}{
		{`{"key":"AffRebatePercent","value":"101"}`, "Invitation rebate percentage must be between 0 and 100"},
		{`{"key":"AffRebatePercent","value":-1}`, "Invitation rebate percentage must be between 0 and 100"},
		{`{"key":"AffRebatePercent","value":"three"}`, "Invitation rebate percentage must be between 0 and 100"},
		{`{"key":"AffRebateHoldDays","value":"-1"}`, "Rebate holding days must be a whole number from 0 to 365"},
		{`{"key":"AffRebateHoldDays","value":"1.5"}`, "Rebate holding days must be a whole number from 0 to 365"},
		{`{"key":"AffRebateHoldDays","value":"400"}`, "Rebate holding days must be a whole number from 0 to 365"},
		{`{"key":"AffRebateLaterPercent","value":"101"}`, "Invitation rebate percentage must be between 0 and 100"},
		{`{"key":"AffRebateWindowDays","value":"-1"}`, "Higher-rate days must be a whole number from 0 to 3650"},
		{`{"key":"AffWithdrawMinQuota","value":"-5"}`, "Minimum withdrawal must be 0 or more"},
		{`{"key":"AffPromoEndsAt","value":"tomorrow"}`, "Enter a valid promotion end time"},
	}
	for _, tc := range cases {
		recorder := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(recorder)
		c.Request = httptest.NewRequest(http.MethodPut, "/api/option/", strings.NewReader(tc.body))
		UpdateOption(c)
		var payload struct {
			Success bool   `json:"success"`
			Message string `json:"message"`
		}
		require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &payload))
		assert.False(t, payload.Success, tc.body)
		assert.Equal(t, tc.message, payload.Message, tc.body)
	}
}

func TestPartnerGroupsGetNoPromotions(t *testing.T) {
	db := setupManageUserTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.TopUp{}, &model.Redemption{}))
	confirmPaymentComplianceForTest(t)
	previousPercent, previousHoldDays := common.AffRebatePercent, common.AffRebateHoldDays
	common.AffRebatePercent, common.AffRebateHoldDays = 10, 7
	membership := operation_setting.GetMembershipSetting()
	previousMembership := *membership
	membership.BaseGroup, membership.VipGroup, membership.ExtraGroupPairs = "default", "vip", nil
	membership.PartnerGroups = " partner , partner_b"
	bonus := operation_setting.GetNewUserTopupBonusSetting()
	previousBonus := *bonus
	*bonus = operation_setting.NewUserTopupBonusSetting{Enabled: true, WindowHours: 24, Percent: 20}
	payment := operation_setting.GetPaymentSetting()
	previousDiscount := payment.AmountDiscount
	payment.AmountDiscount = map[int]float64{100: 0.9}
	t.Cleanup(func() {
		common.AffRebatePercent, common.AffRebateHoldDays = previousPercent, previousHoldDays
		*membership = previousMembership
		*bonus = previousBonus
		payment.AmountDiscount = previousDiscount
	})

	now := common.GetTimestamp()
	newUser := func(name string, group string, inviterId int) model.User {
		user := model.User{Username: name, Password: "password123", AffCode: strings.ToUpper(name), Group: group, InviterId: inviterId, Status: common.UserStatusEnabled, CreatedAt: now}
		require.NoError(t, db.Create(&user).Error)
		return user
	}
	inviter := newUser("inviter", "default", 0)
	partnerInviter := newUser("partnerinv", "partner_b", 0)
	partner := newUser("partner", "partner", inviter.Id)
	invitedByPartner := newUser("invited", "default", partnerInviter.Id)
	for _, user := range []model.User{partner, invitedByPartner} {
		tradeNo := "PARTNER-" + user.Username
		require.NoError(t, db.Create(&model.TopUp{UserId: user.Id, Amount: 10, Money: 10, TradeNo: tradeNo, PaymentMethod: model.PaymentMethodStripe, PaymentProvider: model.PaymentProviderStripe, CreateTime: now, Status: common.TopUpStatusPending}).Error)
		require.NoError(t, model.Recharge(tradeNo, "cus_partner", "127.0.0.1"))
	}

	countFor := func(table any, userColumn string, userId int) int64 {
		var count int64
		require.NoError(t, db.Model(table).Where(userColumn+" = ?", userId).Count(&count).Error)
		return count
	}
	assert.Zero(t, countFor(&model.AffRebate{}, "invitee_id", partner.Id), "a partner's top-up pays its inviter nothing")
	assert.Zero(t, countFor(&model.AffRebate{}, "invitee_id", invitedByPartner.Id), "a partner earns no rebate on users they invite")
	assert.Zero(t, countFor(&model.NewUserTopupBonus{}, "user_id", partner.Id), "a partner gets no new-user bonus")
	assert.Equal(t, int64(1), countFor(&model.NewUserTopupBonus{}, "user_id", invitedByPartner.Id), "a standard user still gets it")
	offer, err := model.NewUserTopupBonusOfferFor(partner.Id)
	require.NoError(t, err)
	assert.Nil(t, offer)

	assert.Equal(t, 1.0, payment.AmountDiscountFor("partner", 100))
	assert.Equal(t, 0.9, payment.AmountDiscountFor("default", 100))
	assert.Equal(t, 1.0, payment.AmountDiscountFor("default", 50))

	for _, option := range []string{
		`{"key":"membership_setting.extra_group_pairs","value":"{\"partner\":\"vip_partner\"}"}`,
		`{"key":"membership_setting.vip_group","value":"partner_b"}`,
		`{"key":"membership_setting.partner_groups","value":"partner,default"}`,
	} {
		response := httptest.NewRecorder()
		context, _ := gin.CreateTestContext(response)
		context.Request = httptest.NewRequest(http.MethodPut, "/api/option/", strings.NewReader(option))
		UpdateOption(context)
		var payload struct {
			Success bool `json:"success"`
		}
		require.NoError(t, common.Unmarshal(response.Body.Bytes(), &payload))
		assert.False(t, payload.Success, option)
	}
	assert.Equal(t, " partner , partner_b", membership.PartnerGroups, "a rejected save changes nothing")
	assert.Nil(t, membership.ExtraGroupPairs)
}
