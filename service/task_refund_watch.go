package service

import (
	"context"
	"io"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	taskdto "github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/setting/system_setting"
)

// Why the gateway, not the upstream, ended a paid task and refunded it. The
// upstream never said the order failed, so it may still finish and charge it.
const (
	RefundCauseTimeout          = "timeout"
	RefundCausePollFailed       = "poll_failed"
	RefundCauseNotFound         = "upstream_not_found"
	RefundCauseNoChannel        = "no_channel"
	RefundCauseNoUpstreamID     = "no_upstream_id"
	RefundCauseSubmitUnfinished = "submit_unfinished"
)

const (
	refundWatchFirstCheck  = 30 * 60
	refundWatchSecondCheck = 2 * 60 * 60
	// refundWatchWindow is how far back a pass looks for refunds still due
	// a check; a check missed for longer than this is dropped.
	refundWatchWindow       = 4 * 60 * 60
	refundWatchScanLimit    = 500
	refundWatchEverySeconds = 60
	refundWatchMaxListed    = 20
	// refundWatchUnreachable is recorded when the upstream gave no usable
	// answer about the order.
	refundWatchUnreachable = "UNREACHABLE"
	refundWatchNotFound    = "NOT_FOUND"
)

// refundWatchAlertBatch collects the alert lines of one polling pass, so an
// upstream outage that times out many tasks sends one message, not one each.
// Refunds we decided on go into the run digest: they are checked again on
// their own. Findings — the supplier finished or charged an order we refunded
// — are sent at once, someone has to look at them.
type refundWatchAlertBatch struct {
	mu       sync.Mutex
	refunds  []string
	findings []string
	notify   func(text string)
	digest   func(text string)
}

var refundWatchAlerts = &refundWatchAlertBatch{
	notify: func(text string) { NotifyFeishu("refund watch alert", text) },
	digest: func(text string) {
		if strings.TrimSpace(system_setting.GetBalanceAlertSettings().FeishuWebhookURL) != "" {
			AddFeishuDigestNote(text)
		}
	},
}

var refundWatchLastScan atomic.Int64

func (b *refundWatchAlertBatch) flush() {
	b.mu.Lock()
	refunds, findings := b.refunds, b.findings
	b.refunds, b.findings = nil, nil
	b.mu.Unlock()
	for i, lines := range [][]string{refunds, findings} {
		if len(lines) == 0 {
			continue
		}
		key, send := i18n.MsgTaskRefundWatchRefunded, b.digest
		if i == 1 {
			key, send = i18n.MsgTaskRefundWatchFindings, b.notify
		}
		args := map[string]any{"System": common.SystemName, "Count": len(lines)}
		text := []string{i18n.Translate(taskSubmitGuardAlertLanguage, key, args)}
		text = append(text, lines[:min(len(lines), refundWatchMaxListed)]...)
		if more := len(lines) - refundWatchMaxListed; more > 0 {
			text = append(text, i18n.Translate(taskSubmitGuardAlertLanguage, i18n.MsgTaskRefundWatchMore, map[string]any{"Count": more}))
		}
		send(strings.Join(text, "\n"))
	}
}

// refundWatchLine describes one refunded task under the message key.
func refundWatchLine(task *model.Task, key string) string {
	upstreamID := task.PrivateData.UpstreamTaskID
	if upstreamID == "" {
		upstreamID = "-"
	}
	cause := ""
	if watch := task.PrivateData.RefundWatch; watch != nil {
		cause = i18n.Translate(taskSubmitGuardAlertLanguage, "task_refund_watch.cause."+watch.Cause, nil)
	}
	return i18n.Translate(taskSubmitGuardAlertLanguage, key, map[string]any{
		"Model":      taskModelName(task),
		"Channel":    task.ChannelId,
		"User":       task.UserId,
		"Amount":     logger.FormatQuotaCents(task.PrivateData.RefundedQuota),
		"Cause":      cause,
		"TaskID":     task.TaskID,
		"UpstreamID": upstreamID,
	})
}

// watchGatewayRefund is called right after the gateway ended a task on its
// own and tried to refund it. It reports the refund and, when the order has
// an upstream ID, schedules reading the upstream status again.
func watchGatewayRefund(ctx context.Context, task *model.Task, cause string) {
	if !system_setting.GetTaskSubmitGuardSettings().RefundWatchEnabled || task.PrivateData.RefundedQuota <= 0 {
		return
	}
	watch := &model.TaskRefundWatch{Cause: cause}
	if task.PrivateData.UpstreamTaskID != "" {
		watch.NextCheckAt = time.Now().Unix() + refundWatchFirstCheck
	}
	task.PrivateData.RefundWatch = watch
	if err := task.SaveRefundWatch(); err != nil {
		logger.LogWarn(ctx, common.LogText("failed to save the refund watch of task %s: %v", task.TaskID, err))
	}
	key := i18n.MsgTaskRefundWatchRefundedLine
	if watch.NextCheckAt == 0 {
		key = i18n.MsgTaskRefundWatchRefundedLineNoID
	}
	line := refundWatchLine(task, key)
	refundWatchAlerts.mu.Lock()
	refundWatchAlerts.refunds = append(refundWatchAlerts.refunds, line)
	refundWatchAlerts.mu.Unlock()
}

// recheckGatewayRefunds reads, at most once a minute, the upstream status of
// refunded orders that are due a check, and reports the ones the upstream
// finished or is still working on.
func recheckGatewayRefunds(ctx context.Context) {
	if !system_setting.GetTaskSubmitGuardSettings().RefundWatchEnabled {
		return
	}
	now := time.Now().Unix()
	if last := refundWatchLastScan.Load(); now-last < refundWatchEverySeconds || !refundWatchLastScan.CompareAndSwap(last, now) {
		return
	}
	for _, task := range model.GetRefundedTasksFinishedSince(now-refundWatchWindow, refundWatchScanLimit) {
		if ctx.Err() != nil {
			return
		}
		watch := task.PrivateData.RefundWatch
		if watch == nil || watch.NextCheckAt == 0 || watch.NextCheckAt > now {
			continue
		}
		status := refundedTaskUpstreamStatus(task)
		watch.Checks++
		watch.UpstreamStatus = status
		watch.NextCheckAt = 0
		finding := ""
		switch {
		case status == model.TaskStatusSuccess:
			finding = i18n.MsgTaskRefundWatchUpstreamSucceeded
		case status == model.TaskStatusFailure, status == refundWatchNotFound:
		case watch.Checks < 2:
			watch.NextCheckAt = task.FinishTime + refundWatchSecondCheck
		case status == refundWatchUnreachable:
			finding = i18n.MsgTaskRefundWatchUpstreamUnreachable
		default:
			finding = i18n.MsgTaskRefundWatchUpstreamRunning
		}
		if err := task.SaveRefundWatch(); err != nil {
			logger.LogWarn(ctx, common.LogText("failed to save the refund watch of task %s: %v", task.TaskID, err))
		}
		logger.LogInfo(ctx, common.LogText("refund watch: task %s check %d found upstream status %s", task.TaskID, watch.Checks, status))
		if finding == "" {
			continue
		}
		line := refundWatchLine(task, finding)
		refundWatchAlerts.mu.Lock()
		refundWatchAlerts.findings = append(refundWatchAlerts.findings, line)
		refundWatchAlerts.mu.Unlock()
	}
}

// refundedTaskUpstreamStatus asks the upstream for the order's status now.
// It only reads: the task row is not changed here.
func refundedTaskUpstreamStatus(task *model.Task) string {
	channel, err := model.CacheGetChannel(task.ChannelId)
	if err != nil {
		return refundWatchUnreachable
	}
	adaptor := GetTaskAdaptorFunc(task.Platform)
	if adaptor == nil {
		return refundWatchUnreachable
	}
	baseURL := constant.GetChannelBaseURL(channel.Type)
	if channel.GetBaseURL() != "" {
		baseURL = channel.GetBaseURL()
	}
	info := &relaycommon.RelayInfo{}
	info.ChannelMeta = &relaycommon.ChannelMeta{
		ChannelType:    channel.Type,
		ChannelId:      channel.Id,
		ChannelBaseUrl: baseURL,
		ChannelSetting: channel.GetSetting(),
	}
	info.ApiKey = channel.Key
	adaptor.Init(info)
	key := channel.Key
	if task.PrivateData.Key != "" {
		key = task.PrivateData.Key
	}
	resp, err := adaptor.FetchTask(baseURL, key, task, channel.GetSetting().Proxy)
	if err != nil {
		return refundWatchUnreachable
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return refundWatchUnreachable
	}
	switch classifyPollHTTP(resp.StatusCode) {
	case pollClassNotFound:
		return refundWatchNotFound
	case pollClassAuth, pollClassTransient:
		return refundWatchUnreachable
	}
	var item taskdto.TaskResponse[model.Task]
	if err = common.Unmarshal(body, &item); err == nil && item.IsSuccess() {
		return knownOrUnreachable(string(item.Data.Status))
	}
	result, err := adaptor.ParseTaskResult(task, resp, body)
	if err != nil || result == nil {
		return refundWatchUnreachable
	}
	return knownOrUnreachable(result.Status)
}

func knownOrUnreachable(status string) string {
	if status == "" || status == model.TaskStatusUnknown || !knownPollStatus(model.TaskStatus(status)) {
		return refundWatchUnreachable
	}
	return status
}
