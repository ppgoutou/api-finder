package controller

import (
	"errors"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"

	"github.com/gin-gonic/gin"
)

// GetWelcomeGift tells the signed-in user whether they can open the welcome
// gift box, and what they won if they already have. first_video_pending says
// they drew but have not been charged for anything yet, so the site keeps
// offering them a filled-in first video.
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
		"first_video_pending": draw != nil && user.UsedQuota == 0,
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
