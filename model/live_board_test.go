package model

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/QuantumNous/new-api/pkg/usererror"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

const (
	liveTestDayStart = int64(200 * 24 * 60 * 60)
	liveTestNow      = liveTestDayStart + 10*60*60 + 30*60
)

// onEveryLiveBoardDatabase runs the test on SQLite and, where TEST_MYSQL_DSN
// and TEST_POSTGRES_DSN name one, on MySQL and PostgreSQL, each time with
// fresh tables holding two channels.
func onEveryLiveBoardDatabase(t *testing.T, test func(t *testing.T)) {
	for _, dialect := range []string{"sqlite", "mysql", "postgres"} {
		t.Run(dialect, func(t *testing.T) {
			var driver gorm.Dialector
			switch dialect {
			case "sqlite":
				driver = sqlite.Open(filepath.Join(t.TempDir(), "live.db"))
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
			tables := []any{&Task{}, &Channel{}, &Log{}}
			require.NoError(t, db.Migrator().DropTable(tables...))
			require.NoError(t, db.AutoMigrate(tables...))
			t.Cleanup(func() { require.NoError(t, db.Migrator().DropTable(tables...)) })

			originalDB, originalLogDB := DB, LOG_DB
			DB, LOG_DB = db, db
			forget := func() {
				liveTaskModelNames.Lock()
				liveTaskModelNames.byId = map[int64]string{}
				liveTaskModelNames.Unlock()
			}
			forget()
			t.Cleanup(func() {
				DB, LOG_DB = originalDB, originalLogDB
				forget()
			})

			channels := []Channel{
				{Id: 1, Name: "alpha", Key: "k1"},
				{Id: 2, Name: "beta", Key: "k2"},
			}
			require.NoError(t, db.Create(&channels).Error)
			test(t)
		})
	}
}

func TestGetLiveTasksGroupsUnfinishedTasksByModelAndProgress(t *testing.T) {
	onEveryLiveBoardDatabase(t, func(t *testing.T) {
		video := Properties{OriginModelName: "video-a"}
		tasks := []Task{
			{Status: TaskStatusNotStart, Progress: "0%", CreatedAt: liveTestNow - 40, Properties: video},
			{Status: TaskStatusQueued, Progress: "20%", CreatedAt: liveTestNow - 15, Properties: video},
			{Status: TaskStatusInProgress, Progress: "50%", CreatedAt: liveTestNow - 100, Properties: video},
			{Status: TaskStatusInProgress, Progress: "50%", CreatedAt: liveTestNow - 301, Properties: video},
			{Status: TaskStatusInProgress, Progress: "20%", CreatedAt: liveTestNow - 30, Properties: video},
			// A model known only by its upstream name, with a progress no number can be read from.
			{Status: TaskStatusInProgress, Progress: "", CreatedAt: liveTestNow - 5, Properties: Properties{UpstreamModelName: "image-b"}},
			{Status: TaskStatusSuccess, Progress: "100%", CreatedAt: liveTestDayStart + 1, Properties: video},
			{Status: TaskStatusSuccess, Progress: "100%", CreatedAt: liveTestDayStart + 2, Properties: video},
			{Status: TaskStatusFailure, Progress: "100%", CreatedAt: liveTestDayStart + 3, Properties: video},
			// Yesterday's results are not today's.
			{Status: TaskStatusSuccess, Progress: "100%", CreatedAt: liveTestDayStart - 1, Properties: video},
		}
		require.NoError(t, DB.Create(&tasks).Error)

		result, err := GetLiveTasks(liveTestNow, liveTestDayStart)
		require.NoError(t, err)

		assert.Equal(t, int64(2), result.Queued)
		assert.Equal(t, int64(4), result.Running)
		assert.Equal(t, int64(1), result.Overdue)
		assert.Equal(t, int64(40), result.QueuedLongestSeconds)
		assert.Equal(t, int64(2), result.Success)
		assert.Equal(t, int64(1), result.Failure)
		assert.Equal(t, []LiveTaskModel{
			{ModelName: "video-a", Queued: 2, Running: 3, Overdue: 1, Progress: []LiveProgressCount{
				{Progress: 20, Count: 1},
				{Progress: 50, Count: 2, Overdue: 1},
			}},
			{ModelName: "image-b", Running: 1, Progress: []LiveProgressCount{{Progress: 0, Count: 1}}},
		}, result.Models)

		// The hour of the day's first second holds two successes and a failure,
		// the hour before it yesterday's success; unfinished tasks are in no hour.
		hour := liveTestNow - liveTestNow%3600
		require.Len(t, result.Hours, 24)
		assert.Equal(t, hour-23*3600, result.Hours[0].Start)
		assert.Equal(t, LiveTaskHour{Start: liveTestDayStart, Success: 2, Failure: 1}, result.Hours[13])
		assert.Equal(t, LiveTaskHour{Start: liveTestDayStart - 3600, Success: 1}, result.Hours[12])
		assert.Equal(t, LiveTaskHour{Start: hour}, result.Hours[23])

		// A second read answers from the remembered model names and drops the
		// tasks that finished in between.
		require.NoError(t, DB.Model(&Task{}).Where("status = ?", TaskStatusQueued).Update("status", TaskStatusSuccess).Error)
		again, err := GetLiveTasks(liveTestNow, liveTestDayStart)
		require.NoError(t, err)
		assert.Equal(t, int64(1), again.Queued)
		assert.Equal(t, int64(3), again.Success)
		assert.Equal(t, "video-a", again.Models[0].ModelName)
	})
}

func TestGetLiveUsageNetsRefundsAndCutsTheLastDayIntoHours(t *testing.T) {
	onEveryLiveBoardDatabase(t, func(t *testing.T) {
		hour := liveTestNow - liveTestNow%3600
		logs := []Log{
			{Type: LogTypeConsume, ModelName: "video-a", ChannelId: 1, Quota: 300, CreatedAt: liveTestDayStart + 10},
			{Type: LogTypeConsume, ModelName: "video-a", ChannelId: 2, Quota: 200, CreatedAt: hour + 5},
			{Type: LogTypeConsume, ModelName: "chat-b", ChannelId: 1, Quota: 50, PromptTokens: 70, CompletionTokens: 30, CreatedAt: liveTestNow - 20},
			{Type: LogTypeRefund, ModelName: "video-a", ChannelId: 2, Quota: 200, CreatedAt: liveTestNow - 10},
			// A channel that was deleted keeps its number as its name.
			{Type: LogTypeConsume, ModelName: "chat-b", ChannelId: 9, Quota: 5, CreatedAt: liveTestDayStart + 20},
			// Yesterday evening: in the 24-hour trend, not in today's usage.
			{Type: LogTypeConsume, ModelName: "video-a", ChannelId: 1, Quota: 999, CreatedAt: liveTestDayStart - 3600 + 1},
			// Other log types are not usage.
			{Type: LogTypeTopup, Quota: 5000, CreatedAt: liveTestDayStart + 30},
		}
		require.NoError(t, LOG_DB.Create(&logs).Error)

		result, err := GetLiveUsage(liveTestNow, liveTestDayStart)
		require.NoError(t, err)

		assert.Equal(t, int64(355), result.Quota)
		assert.Equal(t, int64(4), result.Count)
		assert.Equal(t, int64(1), result.Rpm)
		assert.Equal(t, int64(100), result.Tpm)
		assert.Equal(t, []LiveUsageRow{
			{Name: "video-a", Count: 2, Quota: 300},
			{Name: "chat-b", Count: 2, Quota: 55},
		}, result.Models)
		assert.Equal(t, []LiveUsageRow{
			{Name: "alpha", ChannelId: 1, Count: 2, Quota: 350},
			{Name: "#9", ChannelId: 9, Count: 1, Quota: 5},
			{Name: "beta", ChannelId: 2, Count: 1, Quota: 0},
		}, result.Channels)

		require.Len(t, result.Hours, 24)
		assert.Equal(t, hour-23*3600, result.Hours[0].Start)
		assert.Equal(t, LiveHour{Start: hour, Count: 2}, result.Hours[23])
		assert.Equal(t, LiveHour{Start: liveTestDayStart, Count: 2}, result.Hours[13])
		assert.Equal(t, LiveHour{Start: liveTestDayStart - 3600, Count: 1}, result.Hours[12])
		assert.Equal(t, int64(0), result.Hours[14].Count)
	})
}

func TestGetLiveFailuresGroupsTodayFailuresByCategoryAndChannel(t *testing.T) {
	onEveryLiveBoardDatabase(t, func(t *testing.T) {
		timedOut := usererror.Declare(usererror.CodeTaskTimeout, "upstream gave no result")
		tasks := []Task{
			{Status: TaskStatusFailure, ChannelId: 1, FailReason: timedOut, CreatedAt: liveTestDayStart + 1},
			{Status: TaskStatusFailure, ChannelId: 1, FailReason: timedOut, CreatedAt: liveTestDayStart + 2},
			{Status: TaskStatusFailure, ChannelId: 2, FailReason: "words no rule knows", CreatedAt: liveTestDayStart + 3},
			{Status: TaskStatusFailure, ChannelId: 7, FailReason: timedOut, CreatedAt: liveTestDayStart + 4},
			{Status: TaskStatusFailure, ChannelId: 1, FailReason: timedOut, CreatedAt: liveTestDayStart - 5},
			{Status: TaskStatusSuccess, ChannelId: 1, CreatedAt: liveTestDayStart + 6},
		}
		require.NoError(t, DB.Create(&tasks).Error)

		result, err := GetLiveFailures(liveTestNow, liveTestDayStart)
		require.NoError(t, err)

		assert.Equal(t, int64(4), result.Total)
		assert.Equal(t, []LiveFailureGroup{
			{Category: usererror.AlertCategoryTimeout, Count: 3},
			{Category: usererror.AlertCategoryUnrecognized, Count: 1},
		}, result.Categories)
		assert.Equal(t, []LiveFailureGroup{
			{ChannelId: 1, Name: "alpha", Count: 2},
			{ChannelId: 2, Name: "beta", Count: 1},
			{ChannelId: 7, Name: "#7", Count: 1},
		}, result.Channels)
	})
}
