package controller

import (
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/usererror"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// TestPlanTaskErrorAlerts walks a run of scans through critical, upstream and
// customer errors and asserts exactly which messages each scan sends.
func TestPlanTaskErrorAlerts(t *testing.T) {
	start := time.Date(2026, 11, 20, 8, 0, 0, 0, time.UTC)
	policy := taskErrorAlertPolicy{MergeWindow: 10 * time.Minute}
	state := newTaskErrorAlertState(start)
	next := 0
	event := func(code string, channel int, user int) taskErrorEvent {
		next++
		return taskErrorEvent{
			Key: "e" + string(rune('a'+next)), Result: usererror.Result{Code: code},
			ChannelId: channel, UserId: user, Username: "u", Model: "seedance",
		}
	}

	// Scan 1: two empty-wallet errors on channel 7 become one urgent message
	// with its count; a model with no price is sent; an upstream 5xx and a
	// customer error are left to the run digest.
	wallet := event(usererror.CodeServiceCannotProcess, 7, 1)
	scan1 := []taskErrorEvent{wallet, event(usererror.CodeServiceCannotProcess, 7, 2), event(usererror.CodeModelNotPriced, 7, 1),
		event(usererror.CodeServiceUnavailable, 7, 1), event(usererror.CodeModerationInput, 7, 3)}
	plan := planTaskErrorAlerts(state, scan1, policy, start)
	require.Len(t, plan.Messages, 2)
	assert.Equal(t, usererror.SeverityCritical, plan.Messages[0].Severity)
	assert.Equal(t, 2, plan.Messages[0].Count)
	assert.Equal(t, usererror.SeverityUpstream, plan.Messages[1].Severity)
	assert.Equal(t, usererror.AlertCategoryNoLine, plan.Messages[1].Event.Result.AlertCategory())
	assert.False(t, plan.Messages[1].Merged)

	// Scan 2: the same rows read again by the overlap are not sent twice;
	// repeats of the missing price inside the window are held.
	scan2 := append(scan1, event(usererror.CodeModelNotPriced, 7, 1), event(usererror.CodeNoLineForSpec, 7, 4))
	plan = planTaskErrorAlerts(state, scan2, policy, start.Add(time.Minute))
	assert.Empty(t, plan.Messages)

	// An unrecognized answer is its own alert, on any channel.
	plan = planTaskErrorAlerts(state, []taskErrorEvent{event(usererror.CodeFallback, 8, 1)}, policy, start.Add(2*time.Minute))
	require.Len(t, plan.Messages, 1)
	assert.Equal(t, 8, plan.Messages[0].Event.ChannelId)

	// After the window: channel 7 sends one merged message for the two held
	// repeats; channel 8 had none and sends nothing.
	plan = planTaskErrorAlerts(state, nil, policy, start.Add(13*time.Minute))
	require.Len(t, plan.Messages, 1)
	assert.True(t, plan.Messages[0].Merged)
	assert.Equal(t, 2, plan.Messages[0].Count)
	assert.Equal(t, 7, plan.Messages[0].Event.ChannelId)

	// Cancelled requests, timeouts and customer errors are never sent at once.
	plan = planTaskErrorAlerts(state, []taskErrorEvent{event(usererror.CodeRequestCancelled, 7, 1), event(usererror.CodeTaskTimeout, 7, 1),
		event(usererror.CodeBalanceInsufficient, 0, 3)}, policy, start.Add(time.Hour))
	assert.Empty(t, plan.Messages)
	assert.Empty(t, plan.PromptRefusals)

	// A prompt the supplier found too long is noted, since we let it through;
	// one the gateway or a plugin refused is not.
	supplier, gateway, plugin := event(usererror.CodePromptTooLong, 7, 1), event(usererror.CodePromptTooLong, 7, 1), event(usererror.CodePromptTooLong, 7, 1)
	supplier.Raw = "提示词过长：本单提示词 4241 字，单条上限 4000 字"
	gateway.Raw = "prompt has 5001 characters, at most 5000 are allowed"
	plugin.Raw = "magi-2-MF prompt must be at most 15000 characters"
	plan = planTaskErrorAlerts(state, []taskErrorEvent{supplier, gateway, plugin}, policy, start.Add(2*time.Hour))
	assert.Empty(t, plan.Messages)
	assert.Equal(t, []taskErrorEvent{supplier}, plan.PromptRefusals)
}

func TestTaskErrorAlertTextLeadsWithTheAction(t *testing.T) {
	require.NoError(t, i18n.Init())
	text := taskErrorAlertText(taskErrorAlertMessage{
		Severity: usererror.SeverityCritical, Count: 1,
		Event: taskErrorEvent{Source: taskErrorSourceTask, Result: usererror.Result{Code: usererror.CodeServiceCannotProcess},
			Model: "seedance", UserId: 3, Username: "u", RefId: "task_1", Raw: "insufficient_balance"},
	}, 10)
	assert.True(t, strings.HasPrefix(text, "🔴 要处理：上游余额不足 · seedance\n→ 给这个渠道的上游账户充值\n"), text)
}

// TestFeishuDigest builds one period's digest: task counts, upstream failures
// handled automatically (a request retried on one channel counted once), notes
// and customer errors; things sent at once stay out.
func TestFeishuDigest(t *testing.T) {
	require.NoError(t, i18n.Init())
	start := time.Date(2026, 12, 20, 8, 0, 0, 0, time.UTC)
	end := start.Add(4 * time.Hour)
	at := start.Add(time.Hour).Unix()
	failed := func(reason string, finish time.Time) *model.Task {
		return &model.Task{FailReason: reason, FinishTime: finish.Unix(), Properties: model.Properties{OriginModelName: "seedance"}}
	}
	counts := []model.TaskStatusCount{{Status: model.TaskStatusSuccess, Count: 17}, {Status: model.TaskStatusFailure, Count: 3}, {Status: model.TaskStatusInProgress, Count: 4}}
	tasks := []*model.Task{
		failed("Task timed out", start.Add(10*time.Minute)),
		failed("Task timed out", start.Add(20*time.Minute)),
		failed("生成的视频可能涉及版权限制。", start.Add(30*time.Minute)),
		failed("Task timed out", end.Add(time.Minute)),
	}
	request := func(ref string, code string, user int) taskErrorEvent {
		return taskErrorEvent{Source: taskErrorSourceRequest, At: at, Result: usererror.Result{Code: code},
			ChannelId: 14, Model: "gpt-image", UserId: user, Username: "era", RefId: ref}
	}
	events := []taskErrorEvent{
		// One request tried three times on channel 14.
		request("r1", usererror.CodeServiceUnavailable, 7), request("r1", usererror.CodeServiceUnavailable, 7), request("r1", usererror.CodeServiceUnavailable, 7),
		request("r2", usererror.CodeServiceUnavailable, 7),
		request("r3", usererror.CodeServiceCannotProcess, 7), // sent at once
		request("r4", usererror.CodeModelNotPriced, 7),       // sent at once
		request("r5", usererror.CodeBalanceInsufficient, 7),
		request("r6", usererror.CodeBalanceInsufficient, 7),
		{Source: taskErrorSourceRequest, At: end.Unix(), Result: usererror.Result{Code: usererror.CodeServiceUnavailable}, ChannelId: 14, RefId: "late"},
	}
	digest := collectFeishuDigest(start, end, 25, counts, tasks, events)
	assert.Equal(t, 2, digest.Ours)
	assert.Equal(t, 1, digest.Customer)
	assert.Equal(t, 2, digest.UpstreamTotal)
	assert.Equal(t, 2, digest.CustomerTotal)

	digest.Notes = []string{"#13 对 muse 已恢复"}
	text := feishuDigestText(digest)
	assert.True(t, strings.HasPrefix(text, "📊 运行摘要 12-20 16:00–20:00\n"), text)
	assert.Contains(t, text, "任务：新提交 25，完成 20，成功率 85.0%（失败 3：上游/系统 2，客户侧 1）")
	assert.NotContains(t, text, "上游余额", "balances go out hourly on their own")
	assert.Contains(t, text, "已自动处理：\n· 上游失败 2 次（已重试、换线或熔断）：\n  #14 · gpt-image · 上游不可用 ×2\n· #13 对 muse 已恢复")
	assert.Contains(t, text, "客户侧报错 2 次：用户余额不足 2\n出错最多的用户：era (#7) ×2")

	assert.Empty(t, feishuDigestText(feishuDigest{Start: start, End: end}), "a quiet period sends nothing")

	assert.Equal(t, "🏦 上游余额 12-20 20:00\n· YH（#11）：375.73 元，可用约 38.5 小时\n· AM（#13）：88 元",
		feishuBalanceReportText(end, []string{"YH（#11）：375.73 元，可用约 38.5 小时", "AM（#13）：88 元"}))
	assert.Empty(t, feishuBalanceReportText(end, nil), "no balance read, nothing sent")
}
