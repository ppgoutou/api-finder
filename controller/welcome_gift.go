package controller

import (
	"errors"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/gin-gonic/gin"
)

// GetWelcomeGift tells the signed-in user whether they can open the welcome
// gift box, and what they won if they already have. first_video_pending says
// they have not been charged for anything yet, gift or not, so the site keeps
// offering them a sample first video. A winner of video cards is not offered
// it: the sample is paid from the wallet, and theirs is empty.
func GetWelcomeGift(c *gin.Context) {
	user, err := model.GetUserById(c.GetInt("id"), false)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	draw, eligible, err := model.WelcomeGiftStatus(user)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{
		"eligible":            eligible,
		"draw":                draw,
		"first_video_pending": user.UsedQuota == 0 && (draw == nil || draw.Kind != operation_setting.WelcomeGiftPrizeCards),
	})
}

// DrawWelcomeGift runs the user's one draw and returns the prize.
func DrawWelcomeGift(c *gin.Context) {
	draw, err := model.DrawWelcomeGift(c.GetInt("id"), common.VisitorIP(c))
	switch {
	case errors.Is(err, model.ErrWelcomeGiftDrawn):
		common.ApiErrorT(c, "You have already opened your welcome gift")
	case errors.Is(err, model.ErrWelcomeGiftUnavailable):
		common.ApiErrorT(c, "The welcome gift is not available for your account")
	case err != nil:
		common.ApiError(c, err)
	default:
		common.ApiSuccess(c, draw)
	}
}

// GetTestCredit tells the signed-in user how much unexpired test credit their
// balance still holds and when the first of it expires.
func GetTestCredit(c *gin.Context) {
	user, err := model.GetUserById(c.GetInt("id"), false)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	quota, expiresAt, err := model.ActiveTestCredit(user)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"quota": quota, "expires_at": expiresAt})
}
