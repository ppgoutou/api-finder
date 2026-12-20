package service

import (
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/system_setting"

	"github.com/bytedance/gopkg/util/gopool"
)

// The Feishu group gets two kinds of messages: what someone has to act on,
// sent at once with the conclusion and the action on its first line, and
// everything that was handled on its own, collected here and sent in the
// run digest every few hours.

// feishuDigestNoteLimit bounds the notes kept between two digests; a burst
// beyond it only loses the oldest lines.
const feishuDigestNoteLimit = 200

var feishuDigestNotes = struct {
	sync.Mutex
	order  []string
	counts map[string]int
}{counts: map[string]int{}}

// AddFeishuDigestNote keeps one line for the next run digest. The same line
// added again is shown once with its count. Notes live in memory: a restart
// drops the ones not sent yet.
func AddFeishuDigestNote(line string) {
	line = strings.TrimSpace(line)
	if line == "" {
		return
	}
	feishuDigestNotes.Lock()
	defer feishuDigestNotes.Unlock()
	if _, ok := feishuDigestNotes.counts[line]; !ok {
		feishuDigestNotes.order = append(feishuDigestNotes.order, line)
		if len(feishuDigestNotes.order) > feishuDigestNoteLimit {
			delete(feishuDigestNotes.counts, feishuDigestNotes.order[0])
			feishuDigestNotes.order = feishuDigestNotes.order[1:]
		}
	}
	feishuDigestNotes.counts[line]++
}

// TakeFeishuDigestNotes returns the notes kept since the last digest, oldest
// first, and forgets them.
func TakeFeishuDigestNotes() []string {
	feishuDigestNotes.Lock()
	defer feishuDigestNotes.Unlock()
	lines := make([]string, 0, len(feishuDigestNotes.order))
	for _, line := range feishuDigestNotes.order {
		if count := feishuDigestNotes.counts[line]; count > 1 {
			line = fmt.Sprintf("%s ×%d", line, count)
		}
		lines = append(lines, line)
	}
	feishuDigestNotes.order = nil
	feishuDigestNotes.counts = map[string]int{}
	return lines
}

// NotifyFeishu sends text through the Feishu bot of the upstream balance
// alert in the background; without a bot it does nothing. what names the
// message in the server log when sending fails.
func NotifyFeishu(what string, text string) {
	bot := system_setting.GetBalanceAlertSettings()
	webhook, secret := strings.TrimSpace(bot.FeishuWebhookURL), bot.FeishuSignSecret
	if webhook == "" {
		return
	}
	gopool.Go(func() {
		if err := SendFeishuText(webhook, secret, text); err != nil {
			common.SysLog(common.LogText("failed to send Feishu %s: %s", what, err.Error()))
		}
	})
}

// FeishuDigestWindow is the digest period that ended last at now: periods of
// every hours start at Beijing midnight.
func FeishuDigestWindow(now time.Time, every time.Duration) (time.Time, time.Time) {
	local := now.In(feishuMessageZone)
	midnight := time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, feishuMessageZone)
	end := midnight.Add(local.Sub(midnight).Truncate(every))
	return end.Add(-every), end
}

// FeishuClock formats t on the Beijing clock the group reads.
func FeishuClock(t time.Time, layout string) string {
	return t.In(feishuMessageZone).Format(layout)
}
