package controller

import (
	"errors"
	"strconv"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/gin-gonic/gin"
)

// affProgramTerms are the referral rules shown on the public affiliate page
// and in the wallet. Everything is zero while compliance is unconfirmed.
func affProgramTerms() gin.H {
	confirmed := operation_setting.IsPaymentComplianceConfirmed()
	terms := gin.H{
		"rebate_percent":     0.0,
		"later_percent":      0.0,
		"window_days":        0,
		"hold_days":          max(common.AffRebateHoldDays, 0),
		"withdraw_enabled":   false,
		"withdraw_min_quota": max(common.AffWithdrawMinQuota, 1),
		"withdraw_methods":   model.AffWithdrawalMethods,
		"promo_ends_at":      int64(0),
		"promo_name":         "",
	}
	if !confirmed {
		return terms
	}
	terms["withdraw_enabled"] = common.AffWithdrawEnabled
	if model.AffPromoEnded(common.GetTimestamp()) {
		// The promotion is over: every payment earns the later rate.
		terms["rebate_percent"] = common.AffRebateLaterPercent
		return terms
	}
	terms["rebate_percent"] = common.AffRebatePercent
	terms["window_days"] = max(common.AffRebateWindowDays, 0)
	if common.AffRebateWindowDays > 0 {
		terms["later_percent"] = common.AffRebateLaterPercent
	}
	terms["promo_ends_at"] = common.AffPromoEndsAt
	terms["promo_name"] = common.AffPromoName
	return terms
}

// GetAffProgram returns the public referral program terms.
func GetAffProgram(c *gin.Context) {
	common.ApiSuccess(c, affProgramTerms())
}

// CreateAffWithdrawal lets the caller withdraw commission balance as cash.
func CreateAffWithdrawal(c *gin.Context) {
	if !requirePaymentCompliance(c) {
		return
	}
	var req model.AffWithdrawalRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiErrorT(c, "Invalid request")
		return
	}
	withdrawal, err := model.CreateAffWithdrawal(c.GetInt("id"), req)
	var message *common.Message
	if errors.As(err, &message) {
		common.ApiError(c, err)
		return
	}
	if err != nil {
		common.SysError(common.LogText("failed to create commission withdrawal: %s", err.Error()))
		common.ApiErrorT(c, "Withdrawal failed, please try again later")
		return
	}
	common.ApiSuccess(c, withdrawal)
}

// GetSelfAffWithdrawals lists the caller's cash withdrawals.
func GetSelfAffWithdrawals(c *gin.Context) {
	pageInfo := common.GetPageQuery(c)
	withdrawals, total, err := model.ListAffWithdrawals(c.GetInt("id"), "", pageInfo)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(withdrawals)
	common.ApiSuccess(c, pageInfo)
}

type affWithdrawalAdminItem struct {
	*model.AffWithdrawal
	Username string `json:"username"`
	Email    string `json:"email"`
}

// GetAllAffWithdrawals lists every cash withdrawal for the administrator,
// optionally in one status.
func GetAllAffWithdrawals(c *gin.Context) {
	pageInfo := common.GetPageQuery(c)
	withdrawals, total, err := model.ListAffWithdrawals(0, c.Query("status"), pageInfo)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	userIds := make([]int, 0, len(withdrawals))
	for _, withdrawal := range withdrawals {
		userIds = append(userIds, withdrawal.UserId)
	}
	var users []model.User
	if len(userIds) > 0 {
		if err := model.DB.Unscoped().Select("id", "username", "email").Where("id IN ?", userIds).Find(&users).Error; err != nil {
			common.ApiError(c, err)
			return
		}
	}
	usersById := make(map[int]model.User, len(users))
	for _, user := range users {
		usersById[user.Id] = user
	}
	items := make([]affWithdrawalAdminItem, 0, len(withdrawals))
	for _, withdrawal := range withdrawals {
		user := usersById[withdrawal.UserId]
		items = append(items, affWithdrawalAdminItem{AffWithdrawal: withdrawal, Username: user.Username, Email: user.Email})
	}
	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(items)
	common.ApiSuccess(c, pageInfo)
}

type processAffWithdrawalRequest struct {
	Note string `json:"note"`
}

// PayAffWithdrawal marks a withdrawal as paid after the administrator has
// sent the money; RejectAffWithdrawal returns its quota to the user.
func PayAffWithdrawal(c *gin.Context) {
	processAffWithdrawal(c, true)
}

func RejectAffWithdrawal(c *gin.Context) {
	processAffWithdrawal(c, false)
}

func processAffWithdrawal(c *gin.Context, paid bool) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 {
		common.ApiErrorT(c, "Invalid request")
		return
	}
	var req processAffWithdrawalRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiErrorT(c, "Invalid request")
		return
	}
	withdrawal, err := model.ProcessAffWithdrawal(id, paid, req.Note)
	var message *common.Message
	if errors.As(err, &message) {
		common.ApiError(c, err)
		return
	}
	if err != nil {
		common.SysError(common.LogText("failed to process commission withdrawal %d: %s", id, err.Error()))
		common.ApiErrorT(c, "Withdrawal failed, please try again later")
		return
	}
	common.ApiSuccess(c, withdrawal)
}
