package controller

import (
	"slices"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service/ugckit"
	"github.com/gin-gonic/gin"
)

// ugcKitState is the user's progress as the kit page shows it. Stage: 0
// nothing yet, 1 post verified, 2 follow confirmed, 3 kit opened.
type ugcKitState struct {
	Stage         int      `json:"stage"`
	Post          string   `json:"post,omitempty"`
	ProfileOpened bool     `json:"profile_opened"`
	Done          []string `json:"done"`
}

func newUgcKitState(unlock *model.UgcKitUnlock) ugcKitState {
	state := ugcKitState{Post: unlock.PostUrl, ProfileOpened: unlock.ProfileOpenedAt > 0, Done: []string{}}
	switch {
	case unlock.OpenedAt > 0:
		state.Stage = 3
	case unlock.FollowedAt > 0:
		state.Stage = 2
	case unlock.PostUrl != "":
		state.Stage = 1
	}
	if unlock.Done != "" {
		_ = common.UnmarshalJsonStr(unlock.Done, &state.Done)
	}
	return state
}

// loadUgcKitUnlock reads the signed-in user's progress, answering the request
// itself when that fails.
func loadUgcKitUnlock(c *gin.Context) (*model.UgcKitUnlock, bool) {
	unlock, err := model.GetUgcKitUnlock(c.GetInt("id"))
	if err != nil {
		common.ApiError(c, err)
		return nil, false
	}
	return unlock, true
}

func GetUgcKit(c *gin.Context) {
	unlock, ok := loadUgcKitUnlock(c)
	if !ok {
		return
	}
	common.ApiSuccess(c, newUgcKitState(unlock))
}

// VerifyUgcKitPost checks with X that the pasted post is a public post by our
// account.
func VerifyUgcKitPost(c *gin.Context) {
	var req struct {
		Post string `json:"post"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	unlock, ok := loadUgcKitUnlock(c)
	if !ok {
		return
	}
	post, err := ugckit.VerifyPost(c.Request.Context(), req.Post)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	unlock.PostUrl = post
	if err := unlock.Save(); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, newUgcKitState(unlock))
}

// OpenUgcKitProfile records that the user opened our X profile; the page calls
// it as the profile opens in a new tab.
func OpenUgcKitProfile(c *gin.Context) {
	unlock, ok := loadUgcKitUnlock(c)
	if !ok {
		return
	}
	if unlock.PostUrl == "" {
		common.ApiErrorT(c, "Verify a post from {{handle}} first.", map[string]any{"handle": "@" + ugckit.XHandle})
		return
	}
	if unlock.ProfileOpenedAt == 0 {
		unlock.ProfileOpenedAt = common.GetTimestamp()
		if err := unlock.Save(); err != nil {
			common.ApiError(c, err)
			return
		}
	}
	common.ApiSuccess(c, newUgcKitState(unlock))
}

func ConfirmUgcKitFollow(c *gin.Context) {
	unlock, ok := loadUgcKitUnlock(c)
	if !ok {
		return
	}
	if unlock.ProfileOpenedAt == 0 {
		common.ApiErrorT(c, "Open {{handle}} on X and follow, then confirm here.", map[string]any{"handle": "@" + ugckit.XHandle})
		return
	}
	if unlock.FollowedAt == 0 {
		unlock.FollowedAt = common.GetTimestamp()
		if err := unlock.Save(); err != nil {
			common.ApiError(c, err)
			return
		}
	}
	common.ApiSuccess(c, newUgcKitState(unlock))
}

// GetUgcKitGuide returns the guide to a user who finished both steps.
func GetUgcKitGuide(c *gin.Context) {
	unlock, ok := loadUgcKitUnlock(c)
	if !ok {
		return
	}
	if unlock.FollowedAt == 0 {
		common.ApiErrorT(c, "Follow {{handle}} on X to open the kit.", map[string]any{"handle": "@" + ugckit.XHandle})
		return
	}
	if unlock.OpenedAt == 0 {
		unlock.OpenedAt = common.GetTimestamp()
		if err := unlock.Save(); err != nil {
			common.ApiError(c, err)
			return
		}
	}
	common.ApiSuccess(c, gin.H{
		"state": newUgcKitState(unlock),
		"guide": ugckit.GuideFor(c.Query("lang")),
	})
}

// UpdateUgcKitDone saves which guide steps the user checked off.
func UpdateUgcKitDone(c *gin.Context) {
	var req struct {
		Done []string `json:"done"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	unlock, ok := loadUgcKitUnlock(c)
	if !ok {
		return
	}
	if unlock.OpenedAt == 0 {
		common.ApiErrorT(c, "Follow {{handle}} on X to open the kit.", map[string]any{"handle": "@" + ugckit.XHandle})
		return
	}
	done := make([]string, 0, len(req.Done))
	for _, id := range req.Done {
		if ugckit.KnownStep(id) && !slices.Contains(done, id) {
			done = append(done, id)
		}
	}
	encoded, err := common.Marshal(done)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	unlock.Done = string(encoded)
	if err := unlock.Save(); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, newUgcKitState(unlock))
}
