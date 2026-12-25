package model

import (
	"slices"
	"strconv"

	"github.com/QuantumNous/new-api/common"

	"gorm.io/gorm/clause"
)

// FillRegisterIPRisk sets RegisterIPRisk on each user: true when another
// account signed up from the same RegisterIP before it. The first account of
// an address, and accounts with no recorded address, are not a risk. Deleted
// accounts still count as earlier sign-ups.
func FillRegisterIPRisk(users []*User) error {
	ips := make([]string, 0, len(users))
	for _, user := range users {
		user.RegisterIPRisk = false
		if user.RegisterIP != "" && !slices.Contains(ips, user.RegisterIP) {
			ips = append(ips, user.RegisterIP)
		}
	}
	if len(ips) == 0 {
		return nil
	}
	var rows []struct {
		Id         int
		RegisterIP string `gorm:"column:register_ip"`
	}
	err := DB.Unscoped().Model(&User{}).
		Select("id, register_ip").
		Where("register_ip IN ?", ips).
		Order("created_at asc, id asc").
		Scan(&rows).Error
	if err != nil {
		return err
	}
	first := make(map[string]int, len(ips))
	for _, row := range rows {
		if _, known := first[row.RegisterIP]; !known {
			first[row.RegisterIP] = row.Id
		}
	}
	for _, user := range users {
		firstId, known := first[user.RegisterIP]
		user.RegisterIPRisk = known && firstId != user.Id
	}
	return nil
}

const (
	registerIPBackfilledKey = "RegisterIPBackfilledAt"
	// A sign-in this soon after sign-up is taken to come from the address
	// the account signed up from.
	registerIPBackfillWindow = 24 * 3600
	registerIPBackfillBatch  = 500
)

// BackfillRegisterIPs gives accounts that signed up before RegisterIP was
// recorded the address of their first sign-in, when the audit log holds one
// from within a day of the sign-up. It runs once: an option records that it
// finished, so later startups skip it.
func BackfillRegisterIPs() {
	var done int64
	if err := DB.Model(&Option{}).Where(&Option{Key: registerIPBackfilledKey}).Count(&done).Error; err != nil || done > 0 {
		return
	}
	var users []struct {
		Id        int
		CreatedAt int64
	}
	err := DB.Unscoped().Model(&User{}).
		Select("id, created_at").
		Where("(register_ip IS NULL OR register_ip = '') AND created_at > 0").
		Order("id asc").
		Scan(&users).Error
	if err != nil {
		common.SysError(common.LogText("failed to load users for register IP backfill: %s", err.Error()))
		return
	}
	filled := 0
	for batch := range slices.Chunk(users, registerIPBackfillBatch) {
		createdAt := make(map[int]int64, len(batch))
		ids := make([]int, 0, len(batch))
		for _, user := range batch {
			createdAt[user.Id] = user.CreatedAt
			ids = append(ids, user.Id)
		}
		var logins []struct {
			UserId    int
			Ip        string
			CreatedAt int64
		}
		err := LOG_DB.Model(&AuditLog{}).
			Select("user_id, ip, created_at").
			Where("category = ? AND user_id IN ? AND ip <> ''", AuditCategoryLogin, ids).
			Order("created_at asc").
			Scan(&logins).Error
		if err != nil {
			common.SysError(common.LogText("failed to load sign-ins for register IP backfill: %s", err.Error()))
			return
		}
		for _, login := range logins {
			signedUpAt, pending := createdAt[login.UserId]
			// Audit rows written before the real visitor address was
			// recorded hold a Cloudflare edge address.
			if !pending || login.CreatedAt-signedUpAt > registerIPBackfillWindow || common.IsCloudflareIP(login.Ip) {
				continue
			}
			delete(createdAt, login.UserId)
			err := DB.Unscoped().Model(&User{}).
				Where("id = ? AND (register_ip IS NULL OR register_ip = '')", login.UserId).
				UpdateColumn("register_ip", common.VisitorBlock(login.Ip)).Error
			if err != nil {
				common.SysError(common.LogText("failed to backfill the register IP of user %d: %s", login.UserId, err.Error()))
				return
			}
			filled++
		}
	}
	marker := Option{Key: registerIPBackfilledKey, Value: strconv.FormatInt(common.GetTimestamp(), 10)}
	if err := DB.Clauses(clause.OnConflict{DoNothing: true}).Create(&marker).Error; err != nil {
		common.SysError(common.LogText("failed to record the register IP backfill: %s", err.Error()))
		return
	}
	common.SysLog(common.LogText("register IP backfill filled %d users", filled))
}
