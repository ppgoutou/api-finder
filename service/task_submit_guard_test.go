package service

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	taskdto "github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/usererror"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/setting/system_setting"

	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

func newTestTaskSubmitGuard(now *time.Time) (*taskSubmitGuard, *[]string) {
	alerts := []string{}
	guard := newTaskSubmitGuard(func() time.Time { return *now }, func(text string) { alerts = append(alerts, text) })
	return guard, &alerts
}

func TestTaskSubmitGuardEnforceRefusesAtTheCapAndFreesOnRelease(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	guard, alerts := newTestTaskSubmitGuard(&now)
	settings := &system_setting.TaskSubmitGuardSettings{Mode: system_setting.TaskSubmitGuardEnforce, MaxPending: 2, AlertEnabled: true, AlertMinutes: 10}

	first, err := guard.acquire("fenglang", "seedance-2.5-stable", settings)
	require.Nil(t, err)
	second, err := guard.acquire("fenglang", "seedance-2.5-stable", settings)
	require.Nil(t, err)

	// Another model of the same plugin has its own cap.
	other, err := guard.acquire("fenglang", "seedance-2.5", settings)
	require.Nil(t, err)
	require.NotNil(t, other)

	refused, err := guard.acquire("fenglang", "seedance-2.5-stable", settings)
	assert.Nil(t, refused)
	require.NotNil(t, err)
	assert.Equal(t, TaskSubmitBusyCode, err.Code)
	assert.Equal(t, http.StatusServiceUnavailable, err.StatusCode)
	assert.True(t, err.LocalError)
	assert.True(t, err.NoRetry)
	assert.Equal(t, usererror.CodeServiceBusy, usererror.Classify(usererror.Input{Raw: err.Message, StatusCode: err.StatusCode}).Code)
	require.Len(t, *alerts, 1)
	assert.Contains(t, (*alerts)[0], "seedance-2.5-stable")

	// A second refusal inside the alert window is counted, not sent.
	_, err = guard.acquire("fenglang", "seedance-2.5-stable", settings)
	require.NotNil(t, err)
	assert.Len(t, *alerts, 1)

	first.Release()
	first.Release()
	third, err := guard.acquire("fenglang", "seedance-2.5-stable", settings)
	require.Nil(t, err)
	require.NotNil(t, third)

	second.Release()
	third.Release()
	other.Release()
}

func TestTaskSubmitGuardObserveAdmitsAndReportsOncePerWindow(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	guard, alerts := newTestTaskSubmitGuard(&now)
	settings := &system_setting.TaskSubmitGuardSettings{Mode: system_setting.TaskSubmitGuardObserve, MaxPending: 1, AlertEnabled: true, AlertMinutes: 10}

	for range 3 {
		slot, err := guard.acquire("fenglang", "seedance-2.5-stable", settings)
		require.Nil(t, err)
		require.NotNil(t, slot)
	}
	require.Len(t, *alerts, 1)

	now = now.Add(11 * time.Minute)
	_, err := guard.acquire("fenglang", "seedance-2.5-stable", settings)
	require.Nil(t, err)
	require.Len(t, *alerts, 2)
	// The new window's message carries the previous window's two refusals.
	assert.Contains(t, (*alerts)[1], "共 2 单")
	assert.NotContains(t, (*alerts)[0], "共")
}

func TestTaskSubmitGuardSlotExpiresWithTheSubmissionBound(t *testing.T) {
	previous := constant.TaskSubmitTimeoutSeconds
	constant.TaskSubmitTimeoutSeconds = 600
	t.Cleanup(func() { constant.TaskSubmitTimeoutSeconds = previous })

	now := time.Unix(1_800_000_000, 0)
	guard, _ := newTestTaskSubmitGuard(&now)
	settings := &system_setting.TaskSubmitGuardSettings{Mode: system_setting.TaskSubmitGuardEnforce, MaxPending: 1}

	_, err := guard.acquire("fenglang", "seedance-2.5-stable", settings)
	require.Nil(t, err)
	_, err = guard.acquire("fenglang", "seedance-2.5-stable", settings)
	require.NotNil(t, err)

	// A slot that was never released stops counting after 10 + 1 minutes.
	now = now.Add(11*time.Minute + time.Second)
	slot, err := guard.acquire("fenglang", "seedance-2.5-stable", settings)
	require.Nil(t, err)
	assert.NotNil(t, slot)
}

func TestTaskSubmitGuardOffCountsNothing(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	guard, alerts := newTestTaskSubmitGuard(&now)
	settings := &system_setting.TaskSubmitGuardSettings{Mode: system_setting.TaskSubmitGuardOff, MaxPending: 1, AlertEnabled: true}

	for range 3 {
		slot, err := guard.acquire("fenglang", "seedance-2.5-stable", settings)
		require.Nil(t, err)
		assert.Nil(t, slot)
	}
	assert.Empty(t, *alerts)
	assert.Empty(t, guard.waiting)
}

// Our empty wallet at a supplier pauses the channel: submissions are answered
// locally, with the supplier refusal's customer message, until the pause ends.
func TestUpstreamWalletBreakerPausesTheChannel(t *testing.T) {
	supplier := &taskdto.TaskError{Code: "fail_to_fetch_task", StatusCode: http.StatusPaymentRequired,
		Message: `{"success":false,"code":"INSUFFICIENT_BALANCE","message":"余额不足","detail":null}`}
	require.True(t, IsUpstreamWalletRefusal(supplier))
	customer := &taskdto.TaskError{Code: "insufficient_user_quota", StatusCode: http.StatusForbidden,
		Message: "Your balance is too low: ＄0.10 available, ＄0.50 needed for this request. Please top up and try again."}
	assert.False(t, IsUpstreamWalletRefusal(customer), "the customer's own balance never pauses a channel")
	assert.False(t, IsUpstreamWalletRefusal(&taskdto.TaskError{Code: "fail_to_fetch_task", StatusCode: http.StatusBadRequest, Message: "prompt is required"}))

	now := time.Unix(1_800_000_000, 0)
	breaker := &upstreamWalletBreaker{until: map[int]time.Time{}, now: func() time.Time { return now }}
	assert.Nil(t, breaker.check(11))
	breaker.trip(11)
	refused := breaker.check(11)
	require.NotNil(t, refused)
	assert.True(t, refused.NoRetry)
	assert.True(t, refused.LocalError)
	assert.Equal(t, UpstreamWalletEmptyCode, refused.Code)
	assert.Equal(t, usererror.CodeServiceCannotProcess, usererror.Classify(usererror.Input{Raw: refused.Message, StatusCode: refused.StatusCode}).Code)
	assert.Nil(t, breaker.check(12), "other channels are not paused")

	// A second refusal during the pause does not extend it.
	now = now.Add(upstreamWalletPause - time.Second)
	breaker.trip(11)
	require.NotNil(t, breaker.check(11))
	now = now.Add(time.Second)
	assert.Nil(t, breaker.check(11), "the next submission probes the supplier again")
}

func newTestBalanceRefusalThrottle(now *time.Time, quota *int) *balanceRefusalThrottle {
	return &balanceRefusalThrottle{
		users: map[int]*balanceRefusals{},
		now:   func() time.Time { return *now },
		quota: func(int) (int, error) { return *quota, nil },
	}
}

func TestBalanceRefusalThrottlePausesALoopingUser(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	quota := 100
	throttle := newTestBalanceRefusalThrottle(&now, &quota)

	for range balanceRefusalLimit - 1 {
		throttle.note(70)
		now = now.Add(10 * time.Second)
	}
	assert.False(t, throttle.paused(70), "below the limit the user is still checked normally")

	throttle.note(70)
	assert.True(t, throttle.paused(70))
	assert.False(t, throttle.paused(80), "other users are not paused")
	assert.Equal(t, int(balanceRefusalPauses[0]/time.Second), throttle.secondsLeft(70))

	now = now.Add(balanceRefusalPauses[0])
	assert.False(t, throttle.paused(70), "the pause ends on time")
	assert.Equal(t, 0, throttle.secondsLeft(70))
}

func TestBalanceRefusalThrottleCountsWithinOneWindow(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	quota := 100
	throttle := newTestBalanceRefusalThrottle(&now, &quota)

	// One refusal a minute never reaches the limit inside a window.
	for range balanceRefusalLimit * 2 {
		throttle.note(70)
		now = now.Add(balanceRefusalWindow / 2)
	}
	assert.False(t, throttle.paused(70))
}

func TestBalanceRefusalThrottleLengthensRepeatedPauses(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	quota := 100
	throttle := newTestBalanceRefusalThrottle(&now, &quota)
	pauseAgain := func() int {
		for range balanceRefusalLimit {
			throttle.note(70)
		}
		require.True(t, throttle.paused(70))
		seconds := throttle.secondsLeft(70)
		now = now.Add(time.Duration(seconds) * time.Second)
		require.False(t, throttle.paused(70))
		return seconds
	}

	assert.Equal(t, 5*60, pauseAgain())
	assert.Equal(t, 15*60, pauseAgain(), "a loop that resumes right after its pause waits longer")
	assert.Equal(t, 60*60, pauseAgain())
	assert.Equal(t, 60*60, pauseAgain(), "the last step repeats")

	now = now.Add(balanceRefusalLadderReset)
	assert.Equal(t, 5*60, pauseAgain(), "a quiet hour starts the ladder again")
}

func TestBalanceRefusalThrottleEndsWhenTheBalanceGoesUp(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	quota := 100
	throttle := newTestBalanceRefusalThrottle(&now, &quota)
	for range balanceRefusalLimit {
		throttle.note(70)
	}
	require.True(t, throttle.paused(70))
	now = now.Add(balanceRefusalPauses[0])
	require.False(t, throttle.paused(70))
	for range balanceRefusalLimit {
		throttle.note(70)
	}
	require.Equal(t, int(balanceRefusalPauses[1]/time.Second), throttle.secondsLeft(70))

	quota = 5_000
	assert.False(t, throttle.paused(70), "a top-up lets the next submission through")
	quota = 0
	for range balanceRefusalLimit {
		throttle.note(70)
	}
	assert.Equal(t, int(balanceRefusalPauses[0]/time.Second), throttle.secondsLeft(70), "a top-up also restarts the ladder")
}

func TestBalanceRefusalThrottleSkipsTheConsole(t *testing.T) {
	assert.False(t, throttledRelay(&relaycommon.RelayInfo{TokenId: 7, IsPlayground: true}))
	assert.False(t, throttledRelay(&relaycommon.RelayInfo{TokenId: 0}))
	assert.True(t, throttledRelay(&relaycommon.RelayInfo{TokenId: 7}))
}

// openBalanceRefusalLogTestDB opens the main and log database of one dialect
// with empty user and log tables. MySQL and PostgreSQL run when
// TEST_MYSQL_DSN / TEST_POSTGRES_DSN name an empty test database.
func openBalanceRefusalLogTestDB(t *testing.T, dialect string) *gorm.DB {
	var driver gorm.Dialector
	dbType := common.DatabaseTypeSQLite
	versionQuery := "SELECT version()"
	switch dialect {
	case "sqlite":
		driver = sqlite.Open(":memory:")
		versionQuery = "SELECT sqlite_version()"
	case "mysql":
		dsn := os.Getenv("TEST_MYSQL_DSN")
		if dsn == "" {
			t.Skip("TEST_MYSQL_DSN is not configured")
		}
		driver, dbType = mysql.Open(dsn), common.DatabaseTypeMySQL
	case "postgres":
		dsn := os.Getenv("TEST_POSTGRES_DSN")
		if dsn == "" {
			t.Skip("TEST_POSTGRES_DSN is not configured")
		}
		driver, dbType = postgres.Open(dsn), common.DatabaseTypePostgreSQL
	}
	db, err := gorm.Open(driver, &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	t.Cleanup(func() { require.NoError(t, sqlDB.Close()) })
	var version string
	require.NoError(t, db.Raw(versionQuery).Scan(&version).Error)
	t.Logf("database version: %s", version)

	previousDB, previousLogDB := model.DB, model.LOG_DB
	previousMain, previousLog := common.MainDatabaseType(), common.LogDatabaseType()
	previousRedis, previousErrorLog := common.RedisEnabled, constant.ErrorLogEnabled
	model.DB, model.LOG_DB = db, db
	common.SetDatabaseTypes(dbType, dbType)
	common.RedisEnabled = false
	constant.ErrorLogEnabled = true
	t.Cleanup(func() {
		model.DB, model.LOG_DB = previousDB, previousLogDB
		common.SetDatabaseTypes(previousMain, previousLog)
		common.RedisEnabled, constant.ErrorLogEnabled = previousRedis, previousErrorLog
	})
	for _, table := range []any{&model.User{}, &model.Log{}} {
		require.False(t, db.Migrator().HasTable(table), "use an empty test database")
		require.NoError(t, db.AutoMigrate(table))
		t.Cleanup(func() { require.NoError(t, db.Migrator().DropTable(table)) })
	}
	return db
}

func TestBalanceRefusalsOfOneModelShareALogRow(t *testing.T) {
	for _, dialect := range []string{"sqlite", "mysql", "postgres"} {
		t.Run(dialect, func(t *testing.T) {
			db := openBalanceRefusalLogTestDB(t, dialect)
			require.NoError(t, db.Create(&model.User{Id: 7, Username: "looping-client", Group: "default", Quota: 10}).Error)

			now := time.Unix(1_800_000_000, 0)
			previous := defaultBalanceRefusalLog
			defaultBalanceRefusalLog = &balanceRefusalLog{
				episodes: map[balanceRefusalLogKey]*balanceRefusalEpisode{},
				now:      func() time.Time { return now },
				quota:    previous.quota,
				update:   previous.update,
				enabled:  previous.enabled,
			}
			t.Cleanup(func() { defaultBalanceRefusalLog = previous })

			gin.SetMode(gin.TestMode)
			refuse := func(modelName string) {
				ctx, _ := gin.CreateTestContext(httptest.NewRecorder())
				ctx.Request = httptest.NewRequest(http.MethodPost, "/v1/video/generations", nil)
				ctx.Set("id", 7)
				ctx.Set("token_id", 11)
				ctx.Set("token_name", "batch")
				ctx.Set("original_model", modelName)
				apiErr := types.NewErrorWithStatusCode(errors.New("Your balance is too low. Please top up and try again."),
					types.ErrorCodeInsufficientUserQuota, http.StatusForbidden, types.ErrOptionWithSkipRetry(), types.ErrOptionWithNoRecordErrorLog())
				RecordRejectedRequest(ctx, apiErr, nil, "", apiErr.Error())
			}
			rowCounts := func() []float64 {
				var logs []model.Log
				require.NoError(t, db.Where("type = ?", model.LogTypeError).Order("id").Find(&logs).Error)
				counts := make([]float64, 0, len(logs))
				for _, log := range logs {
					other, err := common.StrToMap(log.Other)
					require.NoError(t, err)
					assert.Equal(t, true, other[LogOtherBalanceRefusalKey])
					counts = append(counts, other[LogOtherBalanceRefusalCountKey].(float64))
				}
				return counts
			}

			for range 4 {
				refuse("happywan")
				now = now.Add(10 * time.Second)
			}
			refuse("magi-2")
			assert.Equal(t, []float64{1, 1}, rowCounts(), "one row per model; counts reach the row on flush")

			defaultBalanceRefusalLog.flush()
			assert.Equal(t, []float64{4, 1}, rowCounts())
			logs, _, err := model.GetUserLogs(7, model.LogFilter{Type: model.LogTypeError}, 0, 10)
			require.NoError(t, err)
			require.Len(t, logs, 2)
			ownerCounts := map[string]any{}
			for _, log := range logs {
				other, err := common.StrToMap(log.Other)
				require.NoError(t, err)
				ownerCounts[log.ModelName] = other[LogOtherBalanceRefusalCountKey]
			}
			assert.Equal(t, map[string]any{"happywan": float64(4), "magi-2": float64(1)}, ownerCounts, "the owner sees the count")

			require.NoError(t, db.Model(&model.User{}).Where("id = ?", 7).Update("quota", 500).Error)
			refuse("happywan")
			assert.Equal(t, []float64{4, 1, 1}, rowCounts(), "after a top-up a refusal opens a new row")

			now = now.Add(balanceRefusalLogWindow)
			refuse("happywan")
			assert.Equal(t, []float64{4, 1, 1, 1}, rowCounts(), "after a quiet half hour a refusal opens a new row")
		})
	}
}
