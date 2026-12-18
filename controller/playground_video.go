package controller

import (
	"errors"
	"fmt"
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
)

// PlaygroundVideoPath is the native video endpoint a playground video request
// is served as.
const PlaygroundVideoPath = "/v1/videos"

// PlaygroundImagePath is the native image endpoint a playground image request
// is served as.
const PlaygroundImagePath = "/v1/images/generations"

// PreparePlaygroundVideo lets a signed-in user create a video task from the
// web console without an API key. Like the chat playground it charges the
// user's wallet through a temporary token with no token quota of its own, then
// rewrites the request to the native video endpoint so the task plugin
// pipeline that follows matches it exactly as an API call.
func PreparePlaygroundVideo(c *gin.Context) {
	preparePlaygroundRequest(c, PlaygroundVideoPath)
}

// PreparePlaygroundImage does the same for image generation from the web
// console, so the image relay that follows bills and validates it as an API
// call to the native image endpoint.
func PreparePlaygroundImage(c *gin.Context) {
	preparePlaygroundRequest(c, PlaygroundImagePath)
}

// preparePlaygroundRequest authorizes the signed-in user and rewrites the
// request to nativePath.
func preparePlaygroundRequest(c *gin.Context, nativePath string) {
	if c.GetBool("use_access_token") {
		err := types.NewError(errors.New(i18n.T(c, i18n.MsgRelayAccessTokenUnsupported)), types.ErrorCodeAccessDenied, types.ErrOptionWithSkipRetry())
		c.JSON(err.StatusCode, gin.H{"error": err.ToOpenAIError()})
		c.Abort()
		return
	}
	userId := c.GetInt("id")
	userCache, err := model.GetUserCache(userId)
	if err != nil {
		apiErr := types.NewError(err, types.ErrorCodeQueryDataError, types.ErrOptionWithSkipRetry())
		c.JSON(apiErr.StatusCode, gin.H{"error": apiErr.ToOpenAIError()})
		c.Abort()
		return
	}
	if userCache.Status != common.UserStatusEnabled {
		c.JSON(http.StatusForbidden, gin.H{"error": types.NewError(errors.New(i18n.T(c, i18n.MsgAuthUserBanned)), types.ErrorCodeAccessDenied, types.ErrOptionWithSkipRetry()).ToOpenAIError()})
		c.Abort()
		return
	}
	userCache.WriteContext(c)
	// A margin-priced partner has no channels of its own; it creates over the
	// lines of the group it shares, at its own price.
	usingGroup := operation_setting.PartnerChannelGroup(userCache.Group)
	common.SetContextKey(c, constant.ContextKeyUsingGroup, usingGroup)

	tempToken := &model.Token{
		UserId: userId,
		Name:   fmt.Sprintf("playground-%s", usingGroup),
		Group:  usingGroup,
	}
	if err := middleware.SetupContextForToken(c, tempToken); err != nil {
		c.Abort()
		return
	}
	common.SetContextKey(c, constant.ContextKeyPlayground, true)
	c.Request.URL.Path = nativePath
	c.Next()
}
