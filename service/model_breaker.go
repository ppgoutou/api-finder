package service

import (
	"fmt"
	"maps"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/usererror"
	"github.com/QuantumNous/new-api/setting/system_setting"

	"github.com/bytedance/gopkg/util/gopool"
	"github.com/gin-gonic/gin"
)

// ModelBreakerReason is the text shown on a model the breaker marked
// unavailable. Recovery clears the mark only while this text is still there,
// so a reason an administrator wrote over it is never undone.
const ModelBreakerReason = "上游缺货，恢复后自动上线 / Temporarily out of stock upstream"

// modelBreakerProbeTTL frees a test slot whose request never reported back,
// for example one refused for the customer's balance before it was sent.
const modelBreakerProbeTTL = 5 * time.Minute

// outOfStockMarkers are the supplier answers that mean "nothing can serve this
// model right now". Generic 502/503/504 and timeouts are left out on purpose:
// they pass on their own and must not pause a model.
var outOfStockMarkers = []string{
	"no available listing sources",
	"no available channel",
	"model_not_found",
	"无可用渠道",
}

// IsUpstreamOutOfStock tells whether a supplier error says it has no source
// for the model.
func IsUpstreamOutOfStock(raw string) bool {
	lower := strings.ToLower(raw)
	for _, marker := range outOfStockMarkers {
		if strings.Contains(lower, marker) {
			return true
		}
	}
	return false
}

// ModelBreakerOutcome is what one attempt on a channel ended with.
type ModelBreakerOutcome int

const (
	// ModelBreakerSuccess is a finished result: a reply, or a task that
	// ended with its output. It clears every count of the line.
	ModelBreakerSuccess ModelBreakerOutcome = iota
	ModelBreakerOutOfStock
	// ModelBreakerOther is any other failure: it neither counts toward a
	// trip nor resets the count.
	ModelBreakerOther
	// ModelBreakerAccepted is a task the supplier took: proof of stock, but
	// not yet of a result, so it leaves the generation failure count alone.
	ModelBreakerAccepted
	// ModelBreakerGenerationFailed is a task the supplier took and then
	// failed for a reason that is not the customer's own.
	ModelBreakerGenerationFailed
)

// modelBreakerCause is what tripped a line or paused a model.
type modelBreakerCause int

const (
	modelBreakerCauseStock modelBreakerCause = iota
	modelBreakerCauseGeneration
)

type modelBreakerKey struct {
	channelID int
	model     string
}

// modelBreakerPair is one model on one channel. It counts "no source"
// answers and generation failures apart: each kind trips on its own.
type modelBreakerPair struct {
	failures int
	firstAt  time.Time
	lastAt   time.Time

	genFailures int
	genFirstAt  time.Time
	genLastAt   time.Time

	users map[int]struct{}
	cause modelBreakerCause
	// openUntil is set while the pair is tripped; after it one request may
	// test the channel again.
	openUntil time.Time
	probeAt   time.Time
}

func (p *modelBreakerPair) open() bool { return !p.openUntil.IsZero() }

// modelBreakerPause is a model paused on every channel that serves it.
type modelBreakerPause struct {
	nextProbe time.Time
	probeAt   time.Time
	cause     modelBreakerCause
}

type modelBreakerAdmission struct {
	// Refuse answers the request locally; RetryAfter says when to come back.
	Refuse     bool
	RetryAfter time.Duration
	// Probe lets this request through a paused model to test it.
	Probe bool
	// Excluded lists the channels this model must not be sent to now.
	Excluded []int
}

type modelBreaker struct {
	mu     sync.Mutex
	pairs  map[modelBreakerKey]*modelBreakerPair
	paused map[string]*modelBreakerPause
	loaded bool

	now      func() time.Time
	settings func() *system_setting.ModelBreakerSettings
	// serving lists the enabled channels that serve a model.
	serving func(modelName string) []int
	// persist saves the paused models so a restart can recover them.
	persist func(paused map[string]int64)
	// mark and unmark change the model's catalog status.
	mark   func(modelName string)
	unmark func(modelName string)
	notify func(text string)
}

var defaultModelBreaker = newModelBreaker()

func newModelBreaker() *modelBreaker {
	return &modelBreaker{
		pairs:    map[modelBreakerKey]*modelBreakerPair{},
		paused:   map[string]*modelBreakerPause{},
		now:      time.Now,
		settings: system_setting.GetModelBreakerSettings,
		serving:  enabledChannelsServingModel,
		persist:  persistModelBreakerPaused,
		mark:     markModelOutOfStock,
		unmark:   unmarkModelOutOfStock,
		notify:   notifyModelBreaker,
	}
}

// AdmitModelBreaker decides, before a channel is picked, whether a request for
// modelName is refused because the model is paused, lets it through as the
// test of a paused model, or keeps it off the channels paused for the model.
// It reports whether the request is such a test, so the caller skips the
// catalog's unavailable check for it.
func AdmitModelBreaker(c *gin.Context, modelName string) (refuse bool, retryAfter time.Duration, probe bool) {
	admission := defaultModelBreaker.admit(modelName)
	if len(admission.Excluded) > 0 {
		GetChannelConstraints(c).AddFilter(dto.ChannelFilter{Kind: dto.FilterModelBreaker, ExcludedChannelIds: admission.Excluded})
	}
	return admission.Refuse, admission.RetryAfter, admission.Probe
}

// RecordModelBreakerOutcome feeds the result of one attempt on channelID.
func RecordModelBreakerOutcome(channelID int, modelName string, userID int, outcome ModelBreakerOutcome) {
	defaultModelBreaker.record(channelID, modelName, userID, outcome)
}

// ClassifyModelBreakerOutcome maps a failed attempt to a breaker outcome. A
// local error never reached the supplier and says nothing about its stock.
func ClassifyModelBreakerOutcome(raw string, local bool) ModelBreakerOutcome {
	if !local && IsUpstreamOutOfStock(raw) {
		return ModelBreakerOutOfStock
	}
	return ModelBreakerOther
}

// ClassifyTaskFailureOutcome maps the fail reason of a task that ended in
// failure to a breaker outcome: the customer's own prompt, assets or
// parameters say nothing about the line, anything else counts against it.
func ClassifyTaskFailureOutcome(reason string, elapsedSeconds int64) ModelBreakerOutcome {
	result := usererror.ClassifyTaskFailure(reason, elapsedSeconds)
	if !result.Unrecognized() && result.AlertSeverity() == usererror.SeverityUser {
		return ModelBreakerOther
	}
	return ModelBreakerGenerationFailed
}

// ClearModelBreaker forgets every pause of modelName, after an administrator
// set its status by hand: their choice wins over the breaker's.
func ClearModelBreaker(modelName string) {
	defaultModelBreaker.clear(modelName)
}

func (b *modelBreaker) load() {
	if b.loaded {
		return
	}
	b.loaded = true
	now := b.now()
	for name := range b.settings().AutoPaused {
		// After a restart the first request tests the model at once.
		b.paused[name] = &modelBreakerPause{nextProbe: now}
	}
}

func (b *modelBreaker) admit(modelName string) modelBreakerAdmission {
	settings := b.settings()
	if !settings.Enabled || modelName == "" {
		return modelBreakerAdmission{}
	}
	now := b.now()
	b.mu.Lock()
	defer b.mu.Unlock()
	b.load()

	if pause, ok := b.paused[modelName]; ok {
		if now.Before(pause.nextProbe) || (!pause.probeAt.IsZero() && now.Sub(pause.probeAt) < modelBreakerProbeTTL) {
			retryAfter := max(pause.nextProbe.Sub(now), time.Minute)
			return modelBreakerAdmission{Refuse: true, RetryAfter: retryAfter}
		}
		pause.probeAt = now
		return modelBreakerAdmission{Probe: true}
	}

	var excluded []int
	for key, pair := range b.pairs {
		if key.model != modelName || !pair.open() {
			continue
		}
		probing := !pair.probeAt.IsZero() && now.Sub(pair.probeAt) < modelBreakerProbeTTL
		if now.Before(pair.openUntil) || probing {
			excluded = append(excluded, key.channelID)
			continue
		}
		// The pause is over and nobody is testing: this request does.
		pair.probeAt = now
	}
	return modelBreakerAdmission{Excluded: excluded}
}

func (b *modelBreaker) record(channelID int, modelName string, userID int, outcome ModelBreakerOutcome) {
	settings := b.settings()
	if !settings.Enabled || modelName == "" || channelID <= 0 {
		return
	}
	now := b.now()
	key := modelBreakerKey{channelID: channelID, model: modelName}

	var notices []string
	var markModel, unmarkModel bool
	var snapshot map[string]int64

	b.mu.Lock()
	b.load()
	pair := b.pairs[key]
	pause := b.paused[modelName]

	if outcome == ModelBreakerGenerationFailed && settings.GenerationThreshold() == 0 {
		outcome = ModelBreakerOther
	}
	if outcome == ModelBreakerAccepted {
		// Stock is back for a line or model that was out of it; a line paused
		// for failed generations waits for a task that ends well.
		if (pause != nil && pause.cause == modelBreakerCauseStock) ||
			(pause == nil && pair != nil && pair.open() && pair.cause == modelBreakerCauseStock) {
			outcome = ModelBreakerSuccess
		}
	}

	switch outcome {
	case ModelBreakerSuccess:
		delete(b.pairs, key)
		if pause != nil {
			delete(b.paused, modelName)
			snapshot = b.pausedSnapshot()
			unmarkModel = true
			notices = append(notices, modelBreakerRecoveredText(channelID, modelName))
		} else if pair != nil && pair.open() {
			notices = append(notices, modelBreakerChannelRecoveredText(channelID, modelName))
		}

	case ModelBreakerAccepted:
		if pair == nil || pair.open() {
			break
		}
		pair.failures = 0
		if pair.genFailures == 0 {
			delete(b.pairs, key)
		}

	case ModelBreakerOther:
		// Neither proof of stock nor of its absence: free a test slot so the
		// next request tests instead.
		if pair != nil {
			pair.probeAt = time.Time{}
		}
		if pause != nil {
			pause.probeAt = time.Time{}
		}

	case ModelBreakerOutOfStock, ModelBreakerGenerationFailed:
		cause := modelBreakerCauseStock
		if outcome == ModelBreakerGenerationFailed {
			cause = modelBreakerCauseGeneration
		}
		if pause != nil {
			pause.probeAt = time.Time{}
			pause.nextProbe = now.Add(settings.Pause())
		}
		if pair == nil {
			pair = &modelBreakerPair{users: map[int]struct{}{}}
			b.pairs[key] = pair
		}
		var count int
		var since time.Time
		if cause == modelBreakerCauseStock {
			if pair.failures > 0 && !pair.open() && now.Sub(pair.lastAt) > settings.ResetGap() {
				pair.failures = 0
			}
			if pair.failures == 0 {
				pair.firstAt = now
			}
			pair.failures++
			pair.lastAt = now
			count, since = pair.failures, pair.firstAt
		} else {
			if pair.genFailures > 0 && !pair.open() && now.Sub(pair.genLastAt) > settings.ResetGap() {
				pair.genFailures = 0
			}
			if pair.genFailures == 0 {
				pair.genFirstAt = now
			}
			pair.genFailures++
			pair.genLastAt = now
			count, since = pair.genFailures, pair.genFirstAt
		}
		if userID > 0 {
			pair.users[userID] = struct{}{}
		}
		if pair.open() {
			// A test failed: pause again.
			pair.probeAt = time.Time{}
			pair.openUntil = now.Add(settings.Pause())
			break
		}
		if settings.MinUsers > 1 && len(pair.users) < settings.MinUsers {
			break
		}
		// Failed generations already take minutes each, so they need no
		// minimum span; "no source" answers come in bursts and do.
		if cause == modelBreakerCauseStock && (count < settings.Threshold() || now.Sub(since) < settings.MinSpan()) {
			break
		}
		if cause == modelBreakerCauseGeneration && count < settings.GenerationThreshold() {
			break
		}
		pair.openUntil = now.Add(settings.Pause())
		pair.cause = cause
		if pause == nil && b.allServingOpen(modelName) {
			b.paused[modelName] = &modelBreakerPause{nextProbe: now.Add(settings.Pause()), cause: cause}
			snapshot = b.pausedSnapshot()
			markModel = true
			notices = append(notices, modelBreakerPausedText(channelID, modelName, pair, settings))
		} else if pause == nil {
			notices = append(notices, modelBreakerChannelPausedText(channelID, modelName, pair, settings))
		}
	}
	b.mu.Unlock()

	if snapshot != nil {
		b.persist(snapshot)
	}
	if markModel {
		b.mark(modelName)
	}
	if unmarkModel {
		b.unmark(modelName)
	}
	if settings.NotifyEnabled {
		for _, text := range notices {
			b.notify(text)
		}
	}
}

// allServingOpen reports whether every enabled channel serving modelName is
// tripped for it. Caller holds b.mu.
func (b *modelBreaker) allServingOpen(modelName string) bool {
	for _, channelID := range b.serving(modelName) {
		pair := b.pairs[modelBreakerKey{channelID: channelID, model: modelName}]
		if pair == nil || !pair.open() {
			return false
		}
	}
	return true
}

func (b *modelBreaker) pausedSnapshot() map[string]int64 {
	snapshot := make(map[string]int64, len(b.paused))
	for name := range b.paused {
		snapshot[name] = b.now().Unix()
	}
	if previous := b.settings().AutoPaused; previous != nil {
		for name, since := range previous {
			if _, still := snapshot[name]; still {
				snapshot[name] = since
			}
		}
	}
	return snapshot
}

func (b *modelBreaker) clear(modelName string) {
	b.mu.Lock()
	b.load()
	for key := range b.pairs {
		if key.model == modelName {
			delete(b.pairs, key)
		}
	}
	_, wasPaused := b.paused[modelName]
	delete(b.paused, modelName)
	var snapshot map[string]int64
	if wasPaused {
		snapshot = b.pausedSnapshot()
	}
	b.mu.Unlock()
	if snapshot != nil {
		b.persist(snapshot)
	}
}

func enabledChannelsServingModel(modelName string) []int {
	seen := map[int]struct{}{}
	var ids []int
	for _, ability := range model.GetAllEnableAbilities() {
		if ability.Model != modelName {
			continue
		}
		if _, dup := seen[ability.ChannelId]; dup {
			continue
		}
		seen[ability.ChannelId] = struct{}{}
		ids = append(ids, ability.ChannelId)
	}
	return ids
}

func persistModelBreakerPaused(paused map[string]int64) {
	raw, err := common.Marshal(maps.Clone(paused))
	if err != nil {
		return
	}
	if err := model.UpdateOption("model_breaker_setting.auto_paused", string(raw)); err != nil {
		common.SysLog(common.LogText("model breaker: failed to save paused models: %s", err.Error()))
	}
}

func markModelOutOfStock(modelName string) {
	if err := model.SetModelOutOfStock(modelName, ModelBreakerReason); err != nil {
		common.SysLog(common.LogText("model breaker: failed to mark %s unavailable: %s", modelName, err.Error()))
		return
	}
	common.SysLog(common.LogText("model breaker: %s paused on every channel; marked unavailable", modelName))
}

func unmarkModelOutOfStock(modelName string) {
	if err := model.ClearModelOutOfStock(modelName, ModelBreakerReason); err != nil {
		common.SysLog(common.LogText("model breaker: failed to clear unavailable mark of %s: %s", modelName, err.Error()))
		return
	}
	common.SysLog(common.LogText("model breaker: %s served again; unavailable mark cleared", modelName))
}

func notifyModelBreaker(text string) {
	bot := system_setting.GetBalanceAlertSettings()
	if strings.TrimSpace(bot.FeishuWebhookURL) == "" {
		return
	}
	gopool.Go(func() {
		if err := SendFeishuText(bot.FeishuWebhookURL, bot.FeishuSignSecret, text); err != nil {
			common.SysLog(common.LogText("model breaker: failed to send Feishu notice: %s", err.Error()))
		}
	})
}

const modelBreakerNoticeLanguage = "zh-CN"

func modelBreakerChannelName(channelID int) string {
	if found, err := model.CacheGetChannel(channelID); err == nil && found != nil {
		return fmt.Sprintf("%s (#%d)", found.Name, channelID)
	}
	return fmt.Sprintf("#%d", channelID)
}

func modelBreakerArgs(channelID int, modelName string, pair *modelBreakerPair, settings *system_setting.ModelBreakerSettings) map[string]any {
	args := map[string]any{
		"System":  common.SystemName,
		"Model":   modelName,
		"Channel": modelBreakerChannelName(channelID),
		"Pause":   int(settings.Pause() / time.Minute),
	}
	if pair != nil {
		args["Failures"] = pair.failures
		args["Minutes"] = max(int(pair.lastAt.Sub(pair.firstAt)/time.Minute), 1)
		if pair.cause == modelBreakerCauseGeneration {
			args["Failures"] = pair.genFailures
			args["Minutes"] = max(int(pair.genLastAt.Sub(pair.genFirstAt)/time.Minute), 1)
		}
		args["Users"] = len(pair.users)
	}
	return args
}

func modelBreakerPausedText(channelID int, modelName string, pair *modelBreakerPair, settings *system_setting.ModelBreakerSettings) string {
	key := i18n.MsgModelBreakerPaused
	if pair.cause == modelBreakerCauseGeneration {
		key = i18n.MsgModelBreakerPausedGeneration
	}
	return i18n.Translate(modelBreakerNoticeLanguage, key, modelBreakerArgs(channelID, modelName, pair, settings))
}

func modelBreakerChannelPausedText(channelID int, modelName string, pair *modelBreakerPair, settings *system_setting.ModelBreakerSettings) string {
	key := i18n.MsgModelBreakerChannelPaused
	if pair.cause == modelBreakerCauseGeneration {
		key = i18n.MsgModelBreakerChannelPausedGeneration
	}
	return i18n.Translate(modelBreakerNoticeLanguage, key, modelBreakerArgs(channelID, modelName, pair, settings))
}

func modelBreakerRecoveredText(channelID int, modelName string) string {
	return i18n.Translate(modelBreakerNoticeLanguage, i18n.MsgModelBreakerRecovered, modelBreakerArgs(channelID, modelName, nil, system_setting.GetModelBreakerSettings()))
}

func modelBreakerChannelRecoveredText(channelID int, modelName string) string {
	return i18n.Translate(modelBreakerNoticeLanguage, i18n.MsgModelBreakerChannelRecovered, modelBreakerArgs(channelID, modelName, nil, system_setting.GetModelBreakerSettings()))
}
