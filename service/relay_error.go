package service

import (
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/usererror"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/bytedance/gopkg/util/gopool"
	"github.com/gin-gonic/gin"
)

// DecideRelayRetry is the single retry decision for relay attempts. The reason
// is recorded in the request policy decision events of the log details.
func DecideRelayRetry(c *gin.Context, err *types.NewAPIError, retryTimes int) PolicyDecision {
	if err == nil {
		return PolicyDecision{Action: "stop", Reason: "request_completed", Source: "system"}
	}
	if ShouldSkipRetryAfterChannelAffinityFailure(c) {
		source := RequestPolicy(c).SessionModeSource
		if source == "" {
			source = "session_rule"
		}
		return PolicyDecision{Action: "stop", Reason: "strict_session", Source: source}
	}
	if GetChannelConstraints(c).SuppressesRetry() {
		return PolicyDecision{Action: "stop", Reason: "pinned_channel", Source: "channel_constraint"}
	}
	if RouteWaitExceeded(c) {
		return PolicyDecision{Action: "stop", Reason: "max_wait_exceeded", Source: "global"}
	}
	if types.IsChannelError(err) {
		return PolicyDecision{Action: "retry", Reason: "channel_error", Source: "system"}
	}
	if types.IsSkipRetryError(err) {
		return PolicyDecision{Action: "stop", Reason: "non_retryable_error", Source: "system"}
	}
	if CustomerCausedError(err.Error(), err.StatusCode, string(err.GetErrorCode())) {
		// The supplier refused the customer's prompt, assets or parameters:
		// another line would refuse it the same way.
		return PolicyDecision{Action: "stop", Reason: "customer_error", Source: "system"}
	}
	if retryTimes <= 0 {
		return PolicyDecision{Action: "stop", Reason: "attempt_budget_exhausted", Source: "global"}
	}
	code := err.StatusCode
	if code >= 200 && code < 300 {
		return PolicyDecision{Action: "stop", Reason: "system_retry_exclusion", Source: "system"}
	}
	if code < 100 || code > 599 {
		return PolicyDecision{Action: "retry", Reason: "unrecognized_status", Source: "system"}
	}
	if operation_setting.IsAlwaysSkipRetryCode(err.GetErrorCode()) || operation_setting.IsAlwaysSkipRetryStatusCode(code) {
		return PolicyDecision{Action: "stop", Reason: "system_retry_exclusion", Source: "system"}
	}
	if operation_setting.ShouldRetryByStatusCode(code) {
		return PolicyDecision{Action: "retry", Reason: "retry_status_matched", Source: "global"}
	}
	return PolicyDecision{Action: "stop", Reason: "status_not_retryable", Source: "global"}
}

// CustomerCausedError reports whether an upstream error is the customer's
// own doing, such as a refused prompt or parameter, by the error rules.
func CustomerCausedError(raw string, statusCode int, code string) bool {
	result := usererror.Classify(usererror.Input{Raw: raw, StatusCode: statusCode, ErrorCode: code})
	return !result.Unrecognized() && result.AlertSeverity() == usererror.SeverityUser
}

func ShouldRetryRelayError(c *gin.Context, openaiErr *types.NewAPIError, retryTimes int) bool {
	return DecideRelayRetry(c, openaiErr, retryTimes).Action == "retry"
}

func ProcessChannelError(c *gin.Context, channelError types.ChannelError, err *types.NewAPIError, relayInfo *relaycommon.RelayInfo) {
	if err == nil {
		return
	}
	logger.LogError(c, common.LogText("channel error (channel #%d, status code: %d): %s", channelError.ChannelId, err.StatusCode, common.LocalLogPreview(err.MaskSensitiveErrorWithStatusCode())))
	if ShouldDisableChannel(err) && channelError.AutoBan {
		reason := err.MaskSensitiveErrorWithStatusCode()
		gopool.Go(func() {
			DisableChannel(channelError, reason)
		})
	}

	recordRelayErrorLog(c, channelError.ChannelId, err, relayInfo)
}

// RecordFinalRelayError records the error that ended a request whose last
// recorded attempt was to be retried. Owners do not see that attempt's log, so
// without this one a request that ended before another attempt was recorded,
// for example because the client left, would leave them no trace.
func RecordFinalRelayError(c *gin.Context, err *types.NewAPIError, relayInfo *relaycommon.RelayInfo) {
	if err == nil || !common.GetContextKeyBool(c, constant.ContextKeyRelayWillRetry) {
		return
	}
	common.SetContextKey(c, constant.ContextKeyRelayWillRetry, false)
	recordRelayErrorLog(c, common.GetContextKeyInt(c, constant.ContextKeyChannelId), err, relayInfo)
}

// RecordLocalRelayError records an error the gateway raised itself, such as a
// task plugin rejecting the request. Owners see it classified; admins see the
// raw text, which is the only trace of why the request failed.
func RecordLocalRelayError(c *gin.Context, err *types.NewAPIError, relayInfo *relaycommon.RelayInfo) {
	if err == nil {
		return
	}
	recordRelayErrorLog(c, common.GetContextKeyInt(c, constant.ContextKeyChannelId), err, relayInfo)
}

// RecordRejectedRequest records a request the gateway refused before it reached
// an upstream: a model it will not serve, a request a task plugin rejected, a
// balance too low to reserve. The customer was answered with shown, which the
// log keeps for them; admins also see the raw error. It records refusals that
// are marked to skip the error log, such as the balance check, because without
// this the request leaves no trace outside the server log.
func RecordRejectedRequest(c *gin.Context, err *types.NewAPIError, relayInfo *relaycommon.RelayInfo, modelName string, shown string) {
	if err == nil || !constant.ErrorLogEnabled || c.GetInt("id") == 0 {
		return
	}
	if modelName == "" {
		modelName = c.GetString("original_model")
	}
	// This refusal ends the request, so RecordFinalRelayError has nothing left
	// to add for an earlier retried attempt.
	common.SetContextKey(c, constant.ContextKeyRelayWillRetry, false)
	other := relayErrorLogOther(c, err, relayInfo)
	if shown = strings.TrimSpace(shown); shown != "" {
		other.SetPublic(model.LogOtherShownMessageKey, shown)
	}
	writeRelayErrorLog(c, common.GetContextKeyInt(c, constant.ContextKeyChannelId), modelName, err, other)
}

func recordRelayErrorLog(c *gin.Context, channelId int, err *types.NewAPIError, relayInfo *relaycommon.RelayInfo) {
	if !constant.ErrorLogEnabled || !types.IsRecordErrorLog(err) {
		return
	}
	other := relayErrorLogOther(c, err, relayInfo)
	if common.GetContextKeyBool(c, constant.ContextKeyRelayWillRetry) {
		other.SetAdmin(model.LogOtherWillRetryKey, true)
	}
	writeRelayErrorLog(c, channelId, c.GetString("original_model"), err, other)
}

func relayErrorLogOther(c *gin.Context, err *types.NewAPIError, relayInfo *relaycommon.RelayInfo) *model.LogOther {
	other := model.NewLogOther()
	if c.Request != nil && c.Request.URL != nil {
		other.SetPublic("request_path", c.Request.URL.Path)
	}
	other.SetPublic("error_type", err.GetErrorType())
	other.SetPublic("error_code", err.GetErrorCode())
	other.SetPublic("status_code", err.StatusCode)
	AppendRelayLogAdminInfo(c, relayInfo, other)
	AppendResponseModelLogInfo(relayInfo, other)
	AppendTaskPluginContextAuditInfo(c, other)
	return other
}

func writeRelayErrorLog(c *gin.Context, channelId int, modelName string, err *types.NewAPIError, other *model.LogOther) {
	startTime := common.GetContextKeyTime(c, constant.ContextKeyRequestStartTime)
	if startTime.IsZero() {
		startTime = time.Now()
	}
	useTimeSeconds := int(time.Since(startTime).Seconds())
	userId := c.GetInt("id")
	balanceRefusal := isBalanceRefusalError(err)
	if balanceRefusal {
		// A client looping on too low a balance gets one row per model that
		// counts its refusals.
		if defaultBalanceRefusalLog.countBalanceRefusal(userId, modelName) {
			return
		}
		defaultBalanceRefusalLog.markBalanceRefusalRow(other)
	}
	logId := model.RecordErrorLog(c, userId, channelId, modelName, c.GetString("token_name"), err.MaskSensitiveErrorWithStatusCode(),
		c.GetInt("token_id"), useTimeSeconds, common.GetContextKeyBool(c, constant.ContextKeyIsStream), c.GetString("group"), other)
	if balanceRefusal {
		defaultBalanceRefusalLog.recordBalanceRefusalRow(userId, modelName, logId, other)
	}
}
