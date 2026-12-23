package service

import (
	"net/http"
	"net/http/httptest"
	"os"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/schema"
)

// TestLowBalanceReminderDatabaseMatrix counts the reminders one user's
// receiver gets while the balance falls, is refunded and is topped up.
func TestLowBalanceReminderDatabaseMatrix(t *testing.T) {
	for _, dialect := range []struct{ name, env string }{{"sqlite", ""}, {"mysql", "TEST_MYSQL_DSN"}, {"postgres", "TEST_POSTGRES_DSN"}} {
		t.Run(dialect.name, func(t *testing.T) {
			dsn := os.Getenv(dialect.env)
			if dialect.env != "" && dsn == "" {
				t.Skip(dialect.env + " is not configured")
			}
			databaseType, dialector := common.DatabaseTypeSQLite, sqlite.Open(":memory:")
			switch dialect.name {
			case "mysql":
				databaseType, dialector = common.DatabaseTypeMySQL, mysql.Open(dsn)
			case "postgres":
				databaseType, dialector = common.DatabaseTypePostgreSQL, postgres.Open(dsn)
			}
			db, err := gorm.Open(dialector, &gorm.Config{NamingStrategy: schema.NamingStrategy{TablePrefix: "low_balance_"}})
			require.NoError(t, err)
			sqlDB, err := db.DB()
			require.NoError(t, err)
			sqlDB.SetMaxOpenConns(1)

			sent, status := 0, http.StatusOK
			receiver := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				if status == http.StatusOK {
					sent++
				}
				w.WriteHeader(status)
			}))
			fetch := system_setting.GetFetchSetting()
			previousDB, previousMain, previousLog := model.DB, common.MainDatabaseType(), common.LogDatabaseType()
			previousThreshold, previousLimit, previousMinutes := common.QuotaRemindThreshold, constant.NotifyLimitCount, constant.NotificationLimitDurationMinute
			previousProtection := fetch.EnableSSRFProtection
			model.DB = db
			common.SetDatabaseTypes(databaseType, databaseType)
			common.QuotaRemindThreshold, constant.NotifyLimitCount, constant.NotificationLimitDurationMinute = 500, 100, 10
			fetch.EnableSSRFProtection = false
			tables := []any{&model.User{}, &model.TopUp{}, &model.Redemption{}, &model.BalanceReminder{}}
			t.Cleanup(func() {
				receiver.Close()
				model.DB = previousDB
				common.SetDatabaseTypes(previousMain, previousLog)
				common.QuotaRemindThreshold, constant.NotifyLimitCount, constant.NotificationLimitDurationMinute = previousThreshold, previousLimit, previousMinutes
				fetch.EnableSSRFProtection = previousProtection
				require.NoError(t, db.Migrator().DropTable(tables...))
				require.NoError(t, sqlDB.Close())
			})
			require.NoError(t, i18n.Init())
			InitHttpClient()
			require.NoError(t, db.AutoMigrate(tables...))
			require.NoError(t, db.AutoMigrate(tables...), "a second start changes nothing")
			var version string
			versionQuery := "SELECT version()"
			if dialect.name == "sqlite" {
				versionQuery = "SELECT sqlite_version()"
			}
			require.NoError(t, db.Raw(versionQuery).Scan(&version).Error)
			t.Logf("database version: %s", version)

			const userId = 90417
			setting := dto.UserSetting{NotifyType: dto.NotifyTypeWebhook, WebhookUrl: receiver.URL}
			user := &model.User{Id: userId, Username: "payer", AffCode: "payer", Status: common.UserStatusEnabled, Quota: 499}
			require.NoError(t, db.Omit("AdminPermissions").Create(user).Error)
			// chargeTo ends a request that leaves the user with balance.
			chargeTo := func(balance int) error {
				return remindLowBalance(&relaycommon.RelayInfo{UserId: userId, UserSetting: setting}, balance)
			}
			setBalance := func(balance int) {
				require.NoError(t, db.Model(user).Update("quota", balance).Error)
				RenewBalanceReminder(userId)
			}

			require.NoError(t, chargeTo(499))
			assert.Zero(t, sent, "a user who never paid is not reminded")

			require.NoError(t, db.Create(&model.TopUp{UserId: userId, TradeNo: "paid", Status: common.TopUpStatusSuccess, CreditedQuota: 1000}).Error)
			require.NoError(t, chargeTo(500))
			assert.Zero(t, sent, "the amount itself is not low")

			status = http.StatusInternalServerError
			require.Error(t, chargeTo(499))
			status = http.StatusOK
			require.NoError(t, chargeTo(400))
			assert.Equal(t, 1, sent, "a reminder that failed is sent on the next charge")

			require.NoError(t, chargeTo(300))
			require.NoError(t, chargeTo(600), "a failed task gave the balance back")
			require.NoError(t, chargeTo(400))
			assert.Equal(t, 1, sent, "one reminder until the next top-up")

			setBalance(499)
			require.NoError(t, chargeTo(450))
			assert.Equal(t, 1, sent, "a top-up that stays under the amount does not start over")

			setBalance(500)
			require.NoError(t, chargeTo(450))
			assert.Equal(t, 2, sent, "back at the amount, the next drop reminds again")

			setBalance(900)
			setting.QuotaWarningThreshold = 200
			require.NoError(t, chargeTo(450))
			assert.Equal(t, 2, sent, "the user's own amount comes first")
			require.NoError(t, chargeTo(199))
			assert.Equal(t, 3, sent)

			setBalance(900)
			setting.QuotaWarningThreshold, common.QuotaRemindThreshold = 0, 0
			require.NoError(t, chargeTo(-1))
			assert.Equal(t, 3, sent, "0 turns the site's reminder off")
		})
	}
}
