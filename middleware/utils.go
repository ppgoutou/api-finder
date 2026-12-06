package middleware

import (
	"errors"
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/logger"
	pluginruntime "github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/pkg/usererror"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
)

func abortWithOpenAiMessage(c *gin.Context, statusCode int, message string, code ...types.ErrorCode) {
	codeStr := ""
	if len(code) > 0 {
		codeStr = string(code[0])
	}
	userId := c.GetInt("id")
	_, preparedPluginRoute := c.Get(pluginruntime.ContextKeyRouteRequest)
	if !preparedPluginRoute || !RespondTaskPluginError(c, &dto.TaskError{
		Code:       codeStr,
		Message:    message,
		StatusCode: statusCode,
	}) {
		c.JSON(statusCode, gin.H{
			"error": gin.H{
				"message": common.MessageWithRequestId(message, c.GetString(common.RequestIdKey)),
				"type":    "new_api_error",
				"code":    codeStr,
			},
		})
	}
	c.Abort()
	logger.LogError(c.Request.Context(), common.LogText("user %d | %s", userId, message))
}

// abortAndRecordRejection is abortWithOpenAiMessage for a request refused before
// any upstream call that its owner and admins should find in the error log:
// the model will not be served, or a task plugin rejected the request.
func abortAndRecordRejection(c *gin.Context, statusCode int, message string, modelName string, code types.ErrorCode) {
	shown := message
	if _, pinnedRoute := c.Get(pluginruntime.ContextKeyPinnedRoute); pinnedRoute && statusCode >= http.StatusInternalServerError {
		// A plugin route hides 5xx details, so the owner saw other text.
		shown = ""
	}
	service.RecordRejectedRequest(c, types.NewErrorWithStatusCode(errors.New(message), code, statusCode), nil, modelName, shown)
	// A task plugin's validation text is English; the log classifies the same
	// text when its owner reads it.
	if code == taskPluginRejectionCode {
		if result, known := usererror.ClassifyKnown(usererror.Input{Raw: message, Model: modelName}); known {
			message, code = result.Translate(i18n.StatedLang(c)), types.ErrorCode(result.Code)
		}
	}
	abortWithOpenAiMessage(c, statusCode, message, code)
}

func abortWithMidjourneyMessage(c *gin.Context, statusCode int, code int, description string) {
	c.JSON(statusCode, gin.H{
		"description": description,
		"type":        "new_api_error",
		"code":        code,
	})
	c.Abort()
	logger.LogError(c.Request.Context(), description)
}
