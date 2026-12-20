package service

import (
	"context"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/types"

	"github.com/bytedance/gopkg/util/gopool"
)

// Public log fields of a balance refusal error log. A client that keeps
// submitting with too low a balance gets one log row per model, counting its
// refusals, instead of one row per request.
const (
	LogOtherBalanceRefusalKey       = "balance_refusal"
	LogOtherBalanceRefusalCountKey  = "balance_refusal_count"
	LogOtherBalanceRefusalLastAtKey = "balance_refusal_last_at"
)

const (
	// A refusal joins the row of the user's last refusal of the same model
	// when it comes within this long of it and the balance did not go up.
	balanceRefusalLogWindow = 30 * time.Minute
	// How often the counts gathered in memory are written to their rows.
	balanceRefusalLogFlushInterval = 20 * time.Second
)

type balanceRefusalLogKey struct {
	userId    int
	modelName string
}

// balanceRefusalEpisode is one log row and the refusals counted into it.
type balanceRefusalEpisode struct {
	logId   int
	other   *model.LogOther
	count   int
	written int
	lastAt  time.Time
	quota   int
}

type balanceRefusalLog struct {
	mu       sync.Mutex
	episodes map[balanceRefusalLogKey]*balanceRefusalEpisode
	// Rows a newer row replaced while they still had counts to write.
	retired []*balanceRefusalEpisode
	now     func() time.Time
	quota   func(userId int) (int, error)
	update  func(id int, other string) error
	enabled func() bool
}

var defaultBalanceRefusalLog = &balanceRefusalLog{
	episodes: map[balanceRefusalLogKey]*balanceRefusalEpisode{},
	now:      time.Now,
	quota:    func(userId int) (int, error) { return model.GetUserQuota(userId, false) },
	update:   model.UpdateErrorLogOther,
	enabled:  model.LogRowsUpdatable,
}

var balanceRefusalLogOnce sync.Once

// StartBalanceRefusalLogFlush writes the refusal counts gathered in memory to
// their log rows. Every node runs it: each counts the requests it served.
func StartBalanceRefusalLogFlush() {
	balanceRefusalLogOnce.Do(func() {
		gopool.Go(func() {
			ticker := time.NewTicker(balanceRefusalLogFlushInterval)
			defer ticker.Stop()
			for range ticker.C {
				defaultBalanceRefusalLog.flush()
			}
		})
	})
}

func isBalanceRefusalError(err *types.NewAPIError) bool {
	return err != nil && err.GetErrorCode() == types.ErrorCodeInsufficientUserQuota
}

// countBalanceRefusal counts a refusal into the user's open row for the model
// and reports whether it did. A refusal it did not count needs a row of its
// own, which recordBalanceRefusalRow then opens.
func (l *balanceRefusalLog) countBalanceRefusal(userId int, modelName string) bool {
	if userId == 0 || !l.enabled() {
		return false
	}
	quota, quotaErr := l.quota(userId)
	key := balanceRefusalLogKey{userId: userId, modelName: modelName}
	now := l.now()
	l.mu.Lock()
	defer l.mu.Unlock()
	episode := l.episodes[key]
	if episode == nil {
		return false
	}
	if now.Sub(episode.lastAt) >= balanceRefusalLogWindow || (quotaErr == nil && quota > episode.quota) {
		// A top-up or a long quiet spell starts a new row; the old one keeps
		// its last count until the next flush writes it.
		return false
	}
	episode.count++
	episode.lastAt = now
	if quotaErr == nil {
		episode.quota = quota
	}
	return true
}

// markBalanceRefusalRow sets the public fields of a row about to be written.
func (l *balanceRefusalLog) markBalanceRefusalRow(other *model.LogOther) {
	other.SetPublic(LogOtherBalanceRefusalKey, true)
	other.SetPublic(LogOtherBalanceRefusalCountKey, 1)
	other.SetPublic(LogOtherBalanceRefusalLastAtKey, l.now().Unix())
}

// recordBalanceRefusalRow opens the row later refusals are counted into.
func (l *balanceRefusalLog) recordBalanceRefusalRow(userId int, modelName string, logId int, other *model.LogOther) {
	if userId == 0 || logId == 0 || !l.enabled() {
		return
	}
	quota, err := l.quota(userId)
	if err != nil {
		quota = 0
	}
	key := balanceRefusalLogKey{userId: userId, modelName: modelName}
	l.mu.Lock()
	defer l.mu.Unlock()
	if previous := l.episodes[key]; previous != nil && previous.count > previous.written {
		l.retired = append(l.retired, previous)
	}
	l.episodes[key] = &balanceRefusalEpisode{
		logId:   logId,
		other:   other,
		count:   1,
		written: 1,
		lastAt:  l.now(),
		quota:   quota,
	}
}

type balanceRefusalRowUpdate struct {
	episode *balanceRefusalEpisode
	count   int
	other   string
}

// flush writes counts that changed since the last flush and forgets rows no
// refusal can join any more.
func (l *balanceRefusalLog) flush() {
	now := l.now()
	var updates []balanceRefusalRowUpdate
	l.mu.Lock()
	pending := l.retired
	l.retired = nil
	for key, episode := range l.episodes {
		pending = append(pending, episode)
		if now.Sub(episode.lastAt) >= balanceRefusalLogWindow {
			delete(l.episodes, key)
		}
	}
	for _, episode := range pending {
		if episode.count <= episode.written {
			continue
		}
		episode.other.SetPublic(LogOtherBalanceRefusalCountKey, episode.count)
		episode.other.SetPublic(LogOtherBalanceRefusalLastAtKey, episode.lastAt.Unix())
		updates = append(updates, balanceRefusalRowUpdate{episode: episode, count: episode.count, other: episode.other.JSONString()})
	}
	l.mu.Unlock()

	for _, update := range updates {
		if err := l.update(update.episode.logId, update.other); err != nil {
			logger.LogWarn(context.Background(), common.LogText("balance refusal log: failed to update log #%d: %s", update.episode.logId, err.Error()))
			continue
		}
		l.mu.Lock()
		update.episode.written = max(update.episode.written, update.count)
		l.mu.Unlock()
	}
}
