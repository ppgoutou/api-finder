package service

import (
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	taskdto "github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/pkg/usererror"

	"github.com/gin-gonic/gin"
)

// UpstreamWalletEmptyCode is the task error code of a submission refused
// without calling the supplier, because our wallet there ran out moments ago.
const UpstreamWalletEmptyCode = "upstream_wallet_empty"

// upstreamWalletPause is how long a channel whose supplier refused us for our
// own wallet takes no new submissions. When it ends, the next submission goes
// to the supplier again: if the wallet was topped up it succeeds, otherwise the
// refusal starts a new pause.
const upstreamWalletPause = 3 * time.Minute

// upstreamWalletBreaker remembers, per channel, until when submissions are
// answered locally. A customer's client that retries every few seconds then
// costs the supplier one request per pause instead of three per retry.
type upstreamWalletBreaker struct {
	mu    sync.Mutex
	until map[int]time.Time
	now   func() time.Time
}

var defaultUpstreamWalletBreaker = &upstreamWalletBreaker{until: map[int]time.Time{}, now: time.Now}

// IsUpstreamWalletRefusal tells whether a submission failed because our own
// wallet at the supplier is empty.
func IsUpstreamWalletRefusal(taskErr *taskdto.TaskError) bool {
	// Only the supplier's own answer counts: the customer's balance refusal
	// is raised before the request leaves, with another code.
	if taskErr == nil || taskErr.LocalError || taskErr.Code != "fail_to_fetch_task" {
		return false
	}
	result := usererror.Classify(usererror.Input{Raw: taskErr.Message, StatusCode: taskErr.StatusCode})
	return result.Code == usererror.CodeServiceCannotProcess
}

// TripUpstreamWalletBreaker pauses submissions to channelId.
func TripUpstreamWalletBreaker(channelId int) {
	defaultUpstreamWalletBreaker.trip(channelId)
}

// CheckUpstreamWalletBreaker refuses a submission to a paused channel with the
// same customer message the supplier's refusal gets, without calling it.
func CheckUpstreamWalletBreaker(channelId int) *taskdto.TaskError {
	return defaultUpstreamWalletBreaker.check(channelId)
}

// ClearUpstreamWalletBreaker ends a channel's pause, for example when the
// balance monitor reads a topped-up wallet.
func ClearUpstreamWalletBreaker(channelId int) {
	b := defaultUpstreamWalletBreaker
	b.mu.Lock()
	defer b.mu.Unlock()
	delete(b.until, channelId)
}

func (b *upstreamWalletBreaker) trip(channelId int) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if until, ok := b.until[channelId]; ok && b.now().Before(until) {
		return
	}
	b.until[channelId] = b.now().Add(upstreamWalletPause)
	common.SysLog(common.LogText("upstream wallet breaker: channel #%d refused for our wallet; new submissions are answered locally for %s", channelId, upstreamWalletPause))
}

func (b *upstreamWalletBreaker) check(channelId int) *taskdto.TaskError {
	b.mu.Lock()
	until, ok := b.until[channelId]
	if ok && !b.now().Before(until) {
		delete(b.until, channelId)
		ok = false
	}
	b.mu.Unlock()
	if !ok {
		return nil
	}
	raw := fmt.Sprintf("our wallet at the supplier of channel #%d is empty; the request was not sent (paused until %s)", channelId, until.Format(time.RFC3339))
	taskErr := TaskErrorWrapperLocal(errors.New(usererror.Declare(usererror.CodeServiceCannotProcess, raw)), UpstreamWalletEmptyCode, http.StatusServiceUnavailable)
	taskErr.NoRetry = true
	return taskErr
}

// SetUpstreamWalletRetryAfter tells a client refused for our supplier wallet
// when to try again, so it backs off instead of retrying every few seconds.
func SetUpstreamWalletRetryAfter(c *gin.Context, taskErr *taskdto.TaskError) {
	if taskErr == nil || (taskErr.Code != UpstreamWalletEmptyCode && !IsUpstreamWalletRefusal(taskErr)) {
		return
	}
	c.Header("Retry-After", strconv.Itoa(int(upstreamWalletPause/time.Second)))
}
