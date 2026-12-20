package service

import (
	"errors"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	taskdto "github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"

	"github.com/gin-gonic/gin"
)

// BalanceRefusalThrottledCode is the task error code of a submission answered
// locally because its user keeps being refused for a low balance.
const BalanceRefusalThrottledCode = "balance_refusal_throttled"

// An API client whose balance ran out can keep submitting every few seconds:
// one did 183 times in 24 minutes, each a pre-consume check and an error log
// row. After balanceRefusalLimit refusals within balanceRefusalWindow, the
// user's API submissions, from any of its tokens, are answered locally with
// 429 and Retry-After, and counted into the refusal log row instead of new
// rows. Each pause that follows the last one within balanceRefusalLadderReset
// is longer, up to the last step. A top-up ends the pause and the ladder.
const (
	balanceRefusalLimit  = 5
	balanceRefusalWindow = 2 * time.Minute
	// A pause that starts this long after the previous one ended starts the
	// ladder again from its first step.
	balanceRefusalLadderReset = time.Hour
	// Past this many users, notes that are neither counting, paused nor on
	// the ladder are dropped, so the map cannot grow without bound.
	balanceRefusalSweepSize = 1024
)

// balanceRefusalPauses are the pause lengths, one per step of the ladder.
var balanceRefusalPauses = []time.Duration{5 * time.Minute, 15 * time.Minute, time.Hour}

// balanceRefusals is one user's refusals in its current window and, once it
// reached the limit, its pause and step on the ladder.
type balanceRefusals struct {
	windowStart  time.Time
	count        int
	pausedUntil  time.Time
	quotaAtPause int
	suppressed   int
	// step is the ladder step of the current or last pause; lastPauseEnd is
	// when the last pause ended, zero before the first.
	step         int
	lastPauseEnd time.Time
}

type balanceRefusalThrottle struct {
	mu    sync.Mutex
	users map[int]*balanceRefusals
	now   func() time.Time
	quota func(userId int) (int, error)
}

var defaultBalanceRefusalThrottle = &balanceRefusalThrottle{
	users: map[int]*balanceRefusals{},
	now:   time.Now,
	quota: func(userId int) (int, error) { return model.GetUserQuota(userId, false) },
}

// throttledRelay reports whether a submission counts toward the throttle: API
// token submissions only, since the web console's own studio is not a loop.
// The pause itself is the user's: another token of the same user is paused too.
func throttledRelay(relayInfo *relaycommon.RelayInfo) bool {
	return relayInfo != nil && relayInfo.TokenId > 0 && !relayInfo.IsPlayground
}

// NoteBalanceRefusal counts a submission refused for the customer's balance.
func NoteBalanceRefusal(relayInfo *relaycommon.RelayInfo) {
	if !throttledRelay(relayInfo) {
		return
	}
	defaultBalanceRefusalThrottle.note(relayInfo.UserId)
}

// CheckBalanceRefusalThrottle answers a paused token's submission with the
// balance message, before anything is reserved or sent.
func CheckBalanceRefusalThrottle(c *gin.Context, relayInfo *relaycommon.RelayInfo) *taskdto.TaskError {
	if !throttledRelay(relayInfo) || !defaultBalanceRefusalThrottle.paused(relayInfo.UserId) {
		return nil
	}
	defaultBalanceRefusalLog.countBalanceRefusal(relayInfo.UserId, c.GetString("original_model"))
	taskErr := TaskErrorWrapperLocal(errors.New(i18n.T(c, i18n.MsgQuotaUserInsufficient, nil)), BalanceRefusalThrottledCode, http.StatusTooManyRequests)
	taskErr.NoRetry = true
	return taskErr
}

// SetBalanceRefusalRetryAfter tells a paused client when its pause ends.
func SetBalanceRefusalRetryAfter(c *gin.Context, taskErr *taskdto.TaskError) {
	if taskErr == nil || taskErr.Code != BalanceRefusalThrottledCode {
		return
	}
	if seconds := defaultBalanceRefusalThrottle.secondsLeft(c.GetInt("id")); seconds > 0 {
		c.Header("Retry-After", strconv.Itoa(seconds))
	}
}

func (t *balanceRefusalThrottle) note(userId int) {
	now := t.now()
	t.mu.Lock()
	defer t.mu.Unlock()
	if len(t.users) >= balanceRefusalSweepSize {
		for id, entry := range t.users {
			if now.Sub(entry.windowStart) >= balanceRefusalWindow && !now.Before(entry.pausedUntil) && !t.onLadder(entry, now) {
				delete(t.users, id)
			}
		}
	}
	entry := t.users[userId]
	if entry == nil {
		entry = &balanceRefusals{windowStart: now}
		t.users[userId] = entry
	}
	if now.Sub(entry.windowStart) >= balanceRefusalWindow {
		entry.windowStart, entry.count = now, 0
	}
	entry.count++
	if entry.count < balanceRefusalLimit || now.Before(entry.pausedUntil) {
		return
	}
	quota, err := t.quota(userId)
	if err != nil {
		return
	}
	step := 0
	if t.onLadder(entry, now) {
		step = min(entry.step+1, len(balanceRefusalPauses)-1)
	}
	pause := balanceRefusalPauses[step]
	entry.step = step
	entry.pausedUntil = now.Add(pause)
	entry.quotaAtPause = quota
	entry.suppressed = 0
	common.SysLog(common.LogText("balance refusal throttle: user #%d was refused %d times for its balance; its API submissions are answered locally for %s",
		userId, entry.count, pause))
}

// onLadder reports whether a pause starting now follows the last one closely
// enough to take the next, longer step.
func (t *balanceRefusalThrottle) onLadder(entry *balanceRefusals, now time.Time) bool {
	return !entry.lastPauseEnd.IsZero() && now.Sub(entry.lastPauseEnd) < balanceRefusalLadderReset
}

// paused reports whether the user is paused, ending the pause when it ran out
// or the user's balance went up since it began. A top-up also ends the ladder.
func (t *balanceRefusalThrottle) paused(userId int) bool {
	t.mu.Lock()
	entry := t.users[userId]
	if entry == nil || entry.pausedUntil.IsZero() {
		t.mu.Unlock()
		return false
	}
	now := t.now()
	if !now.Before(entry.pausedUntil) {
		entry.lastPauseEnd = entry.pausedUntil
		entry.pausedUntil = time.Time{}
		entry.windowStart, entry.count = now, 0
		suppressed := entry.suppressed
		t.mu.Unlock()
		t.logPauseEnd(userId, suppressed, "it ran out")
		return false
	}
	quotaAtPause := entry.quotaAtPause
	t.mu.Unlock()

	// Read outside the lock: the quota may come from the database.
	if quota, err := t.quota(userId); err == nil && quota > quotaAtPause {
		t.mu.Lock()
		suppressed := entry.suppressed
		if t.users[userId] == entry {
			delete(t.users, userId)
		}
		t.mu.Unlock()
		t.logPauseEnd(userId, suppressed, "the balance went up")
		return false
	}
	t.mu.Lock()
	entry.suppressed++
	t.mu.Unlock()
	return true
}

func (t *balanceRefusalThrottle) secondsLeft(userId int) int {
	t.mu.Lock()
	defer t.mu.Unlock()
	entry := t.users[userId]
	if entry == nil {
		return 0
	}
	left := entry.pausedUntil.Sub(t.now())
	if left <= 0 {
		return 0
	}
	return int((left + time.Second - 1) / time.Second)
}

func (t *balanceRefusalThrottle) logPauseEnd(userId int, suppressed int, reason string) {
	common.SysLog(common.LogText("balance refusal throttle: user #%d pause ended (%s); %d submissions were answered locally",
		userId, reason, suppressed))
}
