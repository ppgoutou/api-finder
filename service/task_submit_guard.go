package service

import (
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	taskdto "github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/pkg/usererror"
	"github.com/QuantumNous/new-api/setting/system_setting"

	"github.com/bytedance/gopkg/util/gopool"
	"github.com/gin-gonic/gin"
)

// TaskSubmitBusyCode is the task error code of a submission refused because
// too many submissions of its model are waiting for the upstream task ID.
const TaskSubmitBusyCode = "upstream_busy"

const taskSubmitGuardAlertLanguage = "zh-CN"

// taskSubmitGuard counts, per plugin and upstream model, the submissions that
// are waiting for the upstream task ID. A count that is never released (a bug
// or a crash of the submitting goroutine) expires with the submission bound,
// so it can never block a model for longer than one submission can last.
type taskSubmitGuard struct {
	mu      sync.Mutex
	next    uint64
	waiting map[string]map[uint64]time.Time
	alerts  map[string]*taskSubmitGuardAlert
	now     func() time.Time
	notify  func(text string)
}

// taskSubmitGuardAlert is one model's refusals in the current alert window.
type taskSubmitGuardAlert struct {
	start   time.Time
	refused int
}

// TaskSubmitSlot is one admitted submission. Release it when the upstream
// answered or the attempt ended; releasing twice is harmless.
type TaskSubmitSlot struct {
	guard *taskSubmitGuard
	key   string
	id    uint64
	once  sync.Once
}

func (s *TaskSubmitSlot) Release() {
	if s == nil || s.guard == nil {
		return
	}
	s.once.Do(func() {
		s.guard.mu.Lock()
		defer s.guard.mu.Unlock()
		delete(s.guard.waiting[s.key], s.id)
	})
}

var defaultTaskSubmitGuard = newTaskSubmitGuard(time.Now, sendTaskSubmitGuardAlert)

func newTaskSubmitGuard(now func() time.Time, notify func(text string)) *taskSubmitGuard {
	return &taskSubmitGuard{
		waiting: map[string]map[uint64]time.Time{},
		alerts:  map[string]*taskSubmitGuardAlert{},
		now:     now,
		notify:  notify,
	}
}

// taskSubmitSlotLifetime is how long a slot counts at most: one submission
// cannot outlive its bound, plus a minute for the work around the request.
func taskSubmitSlotLifetime() time.Duration {
	seconds := constant.TaskSubmitTimeoutSeconds
	if seconds <= 0 {
		seconds = 600
	}
	return time.Duration(seconds)*time.Second + time.Minute
}

// AcquireTaskSubmitSlot admits one submission of platform and upstream model,
// or refuses it with a busy task error when the guard enforces its cap and the
// cap is reached. The returned slot is nil when the guard is off.
func AcquireTaskSubmitSlot(platform constant.TaskPlatform, upstreamModel string) (*TaskSubmitSlot, *taskdto.TaskError) {
	settings := system_setting.GetTaskSubmitGuardSettings()
	return defaultTaskSubmitGuard.acquire(string(platform), upstreamModel, settings)
}

func (g *taskSubmitGuard) acquire(platform string, upstreamModel string, settings *system_setting.TaskSubmitGuardSettings) (*TaskSubmitSlot, *taskdto.TaskError) {
	mode := settings.ActiveMode()
	if mode == system_setting.TaskSubmitGuardOff {
		return nil, nil
	}
	limit := settings.Limit()
	key := platform + "|" + upstreamModel
	now := g.now()

	g.mu.Lock()
	slots := g.waiting[key]
	if slots == nil {
		slots = map[uint64]time.Time{}
		g.waiting[key] = slots
	}
	expiredBefore := now.Add(-taskSubmitSlotLifetime())
	for id, started := range slots {
		if started.Before(expiredBefore) {
			delete(slots, id)
		}
	}
	waiting := len(slots)
	over := waiting >= limit
	var alertText string
	if over && settings.AlertEnabled {
		alertText = g.noteRefusal(key, platform, upstreamModel, waiting, limit, mode, settings.AlertEveryMinutes(), now)
	}
	refuse := over && mode == system_setting.TaskSubmitGuardEnforce
	var slot *TaskSubmitSlot
	if !refuse {
		g.next++
		slots[g.next] = now
		slot = &TaskSubmitSlot{guard: g, key: key, id: g.next}
	}
	g.mu.Unlock()

	if alertText != "" && g.notify != nil {
		g.notify(alertText)
	}
	if over {
		common.SysLog(common.LogText("task submit guard: %d submissions of %s %s are waiting for the upstream task ID (limit %d, mode %s)", waiting, platform, upstreamModel, limit, mode))
	}
	if !refuse {
		return slot, nil
	}
	raw := fmt.Sprintf("upstream busy: %d submissions of %s are waiting for the upstream task ID (limit %d); the request was not sent", waiting, upstreamModel, limit)
	taskErr := TaskErrorWrapperLocal(errors.New(usererror.Declare(usererror.CodeServiceBusy, raw)), TaskSubmitBusyCode, http.StatusServiceUnavailable)
	// Every channel of this plugin and model shares the cap, so another
	// attempt would be refused the same way.
	taskErr.NoRetry = true
	return nil, taskErr
}

// noteRefusal counts one refusal and returns the alert text when it opens a
// new alert window for the model. Callers hold g.mu.
func (g *taskSubmitGuard) noteRefusal(key, platform, upstreamModel string, waiting, limit int, mode string, minutes int, now time.Time) string {
	state := g.alerts[key]
	if state != nil && now.Sub(state.start) < time.Duration(minutes)*time.Minute {
		state.refused++
		return ""
	}
	previous := 0
	if state != nil {
		previous = state.refused
	}
	g.alerts[key] = &taskSubmitGuardAlert{start: now, refused: 1}

	actionKey := i18n.MsgTaskSubmitGuardActionObserve
	if mode == system_setting.TaskSubmitGuardEnforce {
		actionKey = i18n.MsgTaskSubmitGuardActionEnforce
	}
	args := map[string]any{
		"System":   common.SystemName,
		"Platform": platform,
		"Model":    upstreamModel,
		"Waiting":  waiting,
		"Limit":    limit,
		"Minutes":  minutes,
		"Count":    previous,
	}
	args["Action"] = i18n.Translate(taskSubmitGuardAlertLanguage, actionKey, args)
	lines := []string{i18n.Translate(taskSubmitGuardAlertLanguage, i18n.MsgTaskSubmitGuardAlert, args)}
	if previous > 1 {
		lines = append(lines, i18n.Translate(taskSubmitGuardAlertLanguage, i18n.MsgTaskSubmitGuardPrevious, args))
	}
	return strings.Join(lines, "\n")
}

func sendTaskSubmitGuardAlert(text string) {
	bot := system_setting.GetBalanceAlertSettings()
	webhook := strings.TrimSpace(bot.FeishuWebhookURL)
	if webhook == "" {
		return
	}
	secret := bot.FeishuSignSecret
	gopool.Go(func() {
		if err := SendFeishuText(webhook, secret, text); err != nil {
			common.SysError(common.LogText("send task submit guard alert error: %s", err.Error()))
		}
	})
}

// SetTaskSubmitRetryAfter tells a client refused as busy when to try again.
func SetTaskSubmitRetryAfter(c *gin.Context, taskErr *taskdto.TaskError) {
	if taskErr == nil || taskErr.Code != TaskSubmitBusyCode {
		return
	}
	c.Header("Retry-After", strconv.Itoa(system_setting.GetTaskSubmitGuardSettings().RetryAfter()))
}
