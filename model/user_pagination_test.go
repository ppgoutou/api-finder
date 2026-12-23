package model

import (
	"fmt"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func insertUsersForPaginationTest(t *testing.T, total int) {
	t.Helper()
	for id := 1; id <= total; id++ {
		user := &User{
			Id:          id,
			Username:    fmt.Sprintf("user%02d", id),
			Password:    "password123",
			DisplayName: fmt.Sprintf("User %02d", id),
			Email:       fmt.Sprintf("user%02d@example.com", id),
			Role:        common.RoleCommonUser,
			Status:      common.UserStatusEnabled,
			Group:       "default",
			AffCode:     fmt.Sprintf("aff%02d", id),
		}
		require.NoError(t, DB.Create(user).Error)
	}
}

func collectUserIDs(users []*User) []int {
	ids := make([]int, 0, len(users))
	for _, user := range users {
		ids = append(ids, user.Id)
	}
	return ids
}

func TestGetAllUsersSortsBeforePagination(t *testing.T) {
	truncateTables(t)
	insertUsersForPaginationTest(t, 42)

	pageOne, total, err := GetAllUsers(&common.PageInfo{Page: 1, PageSize: 20}, NewUserSortOptions("id", "asc"))
	require.NoError(t, err)
	assert.Equal(t, int64(42), total)
	assert.Equal(t, []int{1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20}, collectUserIDs(pageOne))

	pageTwo, total, err := GetAllUsers(&common.PageInfo{Page: 2, PageSize: 20}, NewUserSortOptions("id", "asc"))
	require.NoError(t, err)
	assert.Equal(t, int64(42), total)
	assert.Equal(t, []int{21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40}, collectUserIDs(pageTwo))

	pageThree, total, err := GetAllUsers(&common.PageInfo{Page: 3, PageSize: 20}, NewUserSortOptions("id", "asc"))
	require.NoError(t, err)
	assert.Equal(t, int64(42), total)
	assert.Equal(t, []int{41, 42}, collectUserIDs(pageThree))
}

func TestSearchUsersSortsBeforePagination(t *testing.T) {
	truncateTables(t)
	insertUsersForPaginationTest(t, 42)

	users, total, err := SearchUsers("user", "", nil, nil, 20, 20, NewUserSortOptions("id", "asc"))
	require.NoError(t, err)
	assert.Equal(t, int64(42), total)
	assert.Equal(t, []int{21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40}, collectUserIDs(users))
}

func TestGetAllUsersDefaultsToNewestRegistrationFirst(t *testing.T) {
	truncateTables(t)
	insertUsersForPaginationTest(t, 3)
	// Ids are random in production, so registration time must decide the order.
	require.NoError(t, DB.Model(&User{}).Where("id = ?", 1).Update("created_at", 300).Error)
	require.NoError(t, DB.Model(&User{}).Where("id = ?", 2).Update("created_at", 100).Error)
	require.NoError(t, DB.Model(&User{}).Where("id = ?", 3).Update("created_at", 200).Error)

	users, total, err := GetAllUsers(&common.PageInfo{Page: 1, PageSize: 20}, NewUserSortOptions("", ""))
	require.NoError(t, err)
	assert.Equal(t, int64(3), total)
	assert.Equal(t, []int{1, 3, 2}, collectUserIDs(users))
}

func TestGetAllUsersSortsByInviteCount(t *testing.T) {
	truncateTables(t)
	insertUsersForPaginationTest(t, 6)
	// aff_count only grows when an inviter reward is paid, so it must not drive the count.
	require.NoError(t, DB.Model(&User{}).Where("id = ?", 1).Update("aff_count", 9).Error)
	require.NoError(t, DB.Model(&User{}).Where("id IN ?", []int{3, 4}).Update("inviter_id", 2).Error)
	require.NoError(t, DB.Model(&User{}).Where("id = ?", 5).Update("inviter_id", 1).Error)
	require.NoError(t, DB.Delete(&User{}, 4).Error) // deleted invitees still count

	users, _, err := GetAllUsers(&common.PageInfo{Page: 1, PageSize: 3}, NewUserSortOptions("invite_count", "desc"))
	require.NoError(t, err)
	assert.Equal(t, []int{2, 1, 6}, collectUserIDs(users))
	assert.Equal(t, []int64{2, 1, 0}, []int64{users[0].InviteCount, users[1].InviteCount, users[2].InviteCount})

	searched, _, err := SearchUsers("user", "", nil, nil, 0, 20, NewUserSortOptions("invite_count", "asc"))
	require.NoError(t, err)
	assert.Equal(t, 2, searched[len(searched)-1].Id)
	assert.Equal(t, int64(2), searched[len(searched)-1].InviteCount)

	inviterNames := map[int]string{}
	for _, user := range searched {
		inviterNames[user.Id] = user.InviterUsername
	}
	var inviter2 User
	require.NoError(t, DB.First(&inviter2, 2).Error)
	assert.Equal(t, inviter2.Username, inviterNames[3])
	assert.Empty(t, inviterNames[2])
}

func TestCountUsersRegisteredSinceIncludesTheBoundaryAndDeletedUsers(t *testing.T) {
	truncateTables(t)
	insertUsersForPaginationTest(t, 4)
	for id, createdAt := range map[int]int64{1: 99, 2: 100, 3: 101, 4: 102} {
		require.NoError(t, DB.Model(&User{}).Where("id = ?", id).Update("created_at", createdAt).Error)
	}
	require.NoError(t, DB.Delete(&User{}, 4).Error)

	count, err := CountUsersRegisteredSince(100)
	require.NoError(t, err)
	assert.Equal(t, int64(3), count)
}

func TestGetAllUsersSortsByCallsAndSpend(t *testing.T) {
	truncateTables(t)
	insertUsersForPaginationTest(t, 3)
	require.NoError(t, DB.Model(&User{}).Where("id = ?", 2).Updates(map[string]any{"request_count": 9, "used_quota": 1}).Error)
	require.NoError(t, DB.Model(&User{}).Where("id = ?", 1).Updates(map[string]any{"request_count": 5, "used_quota": 7}).Error)

	byCalls, _, err := GetAllUsers(&common.PageInfo{Page: 1, PageSize: 20}, NewUserSortOptions("request_count", "desc"))
	require.NoError(t, err)
	assert.Equal(t, []int{2, 1, 3}, collectUserIDs(byCalls))

	bySpend, _, err := GetAllUsers(&common.PageInfo{Page: 1, PageSize: 20}, NewUserSortOptions("used_quota", "desc"))
	require.NoError(t, err)
	assert.Equal(t, []int{1, 2, 3}, collectUserIDs(bySpend))
}

func TestAdminTopUpListCanBeLimitedToOneUser(t *testing.T) {
	truncateTables(t)
	for tradeNo, userId := range map[string]int{"order-a1": 1, "order-a2": 1, "order-b1": 2} {
		require.NoError(t, DB.Create(&TopUp{UserId: userId, TradeNo: tradeNo, Money: 1}).Error)
	}
	page := &common.PageInfo{Page: 1, PageSize: 20}

	everyone, total, err := GetAllTopUps(0, page)
	require.NoError(t, err)
	assert.Equal(t, int64(3), total)
	assert.Len(t, everyone, 3)

	// Created long ago (CreateTime 0): the admin view has no time window.
	mine, total, err := GetAllTopUps(1, page)
	require.NoError(t, err)
	assert.Equal(t, int64(2), total)
	assert.Len(t, mine, 2)

	found, total, err := SearchAllTopUps(1, "order%", page)
	require.NoError(t, err)
	assert.Equal(t, int64(2), total)
	assert.Len(t, found, 2)
}
