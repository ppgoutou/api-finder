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
// locally because its token keeps being refused for a low balance.
const BalanceRefusalThrottledCode = "balance_refusal_throttled"

// An API client whose balance ran out can keep submitting every few seconds:
// one did 183 times in 24 minutes, each a pre-consume check and an error log
// row. After balanceRefusalLimit refusals within balanceRefusalWindow, the
// token's submissions are answered locally for balanceRefusalPause, with 429
// and Retry-After, and are not logged again. A top-up ends the pause early.
const (
	balanceRefusalLimit  = 5
	balanceRefusalWindow = 2 * time.Minute
	balanceRefusalPause  = 5 * time.Minute
	// Past this many tokens, notes that are neither counting nor paused are
	// dropped, so the map cannot grow without bound.
	balanceRefusalSweepSize = 1024
)

// balanceRefusals is one token's refusals in its current window and, once it
// reached the limit, its pause.
type balanceRefusals struct {
	userId       int
	windowStart  time.Time
	count        int
	pausedUntil  time.Time
	quotaAtPause int
	suppressed   int
}

type balanceRefusalThrottle struct {
	mu     sync.Mutex
	tokens map[int]*balanceRefusals
	now    func() time.Time
	quota  func(userId int) (int, error)
}

var defaultBalanceRefusalThrottle = &balanceRefusalThrottle{
	tokens: map[int]*balanceRefusals{},
	now:    time.Now,
	quota:  func(userId int) (int, error) { return model.GetUserQuota(userId, false) },
}

// throttledRelay reports whether a submission counts toward the throttle: API
// token submissions only, since the web console's own studio is not a loop.
func throttledRelay(relayInfo *relaycommon.RelayInfo) bool {
	return relayInfo != nil && relayInfo.TokenId > 0 && !relayInfo.IsPlayground
}

// NoteBalanceRefusal counts a submission refused for the customer's balance.
func NoteBalanceRefusal(relayInfo *relaycommon.RelayInfo) {
	if !throttledRelay(relayInfo) {
		return
	}
	defaultBalanceRefusalThrottle.note(relayInfo.TokenId, relayInfo.UserId)
}

// CheckBalanceRefusalThrottle answers a paused token's submission with the
// balance message, before anything is reserved or sent.
func CheckBalanceRefusalThrottle(c *gin.Context, relayInfo *relaycommon.RelayInfo) *taskdto.TaskError {
	if !throttledRelay(relayInfo) || !defaultBalanceRefusalThrottle.paused(relayInfo.TokenId) {
		return nil
	}
	taskErr := TaskErrorWrapperLocal(errors.New(i18n.T(c, i18n.MsgQuotaUserInsufficient, nil)), BalanceRefusalThrottledCode, http.StatusTooManyRequests)
	taskErr.NoRetry = true
	return taskErr
}

// SetBalanceRefusalRetryAfter tells a paused client when its pause ends.
func SetBalanceRefusalRetryAfter(c *gin.Context, taskErr *taskdto.TaskError) {
	if taskErr == nil || taskErr.Code != BalanceRefusalThrottledCode {
		return
	}
	if seconds := defaultBalanceRefusalThrottle.secondsLeft(c.GetInt("token_id")); seconds > 0 {
		c.Header("Retry-After", strconv.Itoa(seconds))
	}
}

func (t *balanceRefusalThrottle) note(tokenId int, userId int) {
	now := t.now()
	t.mu.Lock()
	defer t.mu.Unlock()
	if len(t.tokens) >= balanceRefusalSweepSize {
		for id, entry := range t.tokens {
			if now.Sub(entry.windowStart) >= balanceRefusalWindow && !now.Before(entry.pausedUntil) {
				delete(t.tokens, id)
			}
		}
	}
	entry := t.tokens[tokenId]
	if entry == nil || now.Sub(entry.windowStart) >= balanceRefusalWindow {
		entry = &balanceRefusals{userId: userId, windowStart: now}
		t.tokens[tokenId] = entry
	}
	entry.count++
	if entry.count < balanceRefusalLimit || now.Before(entry.pausedUntil) {
		return
	}
	quota, err := t.quota(userId)
	if err != nil {
		return
	}
	entry.pausedUntil = now.Add(balanceRefusalPause)
	entry.quotaAtPause = quota
	common.SysLog(common.LogText("balance refusal throttle: token #%d (user #%d) was refused %d times for its balance; its submissions are answered locally for %s",
		tokenId, userId, entry.count, balanceRefusalPause))
}

// paused reports whether the token is paused, ending the pause when it ran
// out or the user's balance went up since it began.
func (t *balanceRefusalThrottle) paused(tokenId int) bool {
	t.mu.Lock()
	entry := t.tokens[tokenId]
	if entry == nil || entry.pausedUntil.IsZero() {
		t.mu.Unlock()
		return false
	}
	now := t.now()
	if !now.Before(entry.pausedUntil) {
		delete(t.tokens, tokenId)
		t.mu.Unlock()
		t.logPauseEnd(tokenId, entry, "it ran out")
		return false
	}
	userId, quotaAtPause := entry.userId, entry.quotaAtPause
	t.mu.Unlock()

	// Read outside the lock: the quota may come from the database.
	if quota, err := t.quota(userId); err == nil && quota > quotaAtPause {
		t.mu.Lock()
		if t.tokens[tokenId] == entry {
			delete(t.tokens, tokenId)
		}
		t.mu.Unlock()
		t.logPauseEnd(tokenId, entry, "the balance went up")
		return false
	}
	t.mu.Lock()
	entry.suppressed++
	t.mu.Unlock()
	return true
}

func (t *balanceRefusalThrottle) secondsLeft(tokenId int) int {
	t.mu.Lock()
	defer t.mu.Unlock()
	entry := t.tokens[tokenId]
	if entry == nil {
		return 0
	}
	left := entry.pausedUntil.Sub(t.now())
	if left <= 0 {
		return 0
	}
	return int((left + time.Second - 1) / time.Second)
}

func (t *balanceRefusalThrottle) logPauseEnd(tokenId int, entry *balanceRefusals, reason string) {
	t.mu.Lock()
	suppressed := entry.suppressed
	t.mu.Unlock()
	common.SysLog(common.LogText("balance refusal throttle: token #%d pause ended (%s); %d submissions were answered locally",
		tokenId, reason, suppressed))
}
