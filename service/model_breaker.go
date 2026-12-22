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
	// ModelBreakerOutOfStock is a supplier answer that it has no source for
	// the model.
	ModelBreakerOutOfStock
	// ModelBreakerSubmitFailed is any other request the supplier failed for a
	// reason that is not the customer's own: unavailable, busy, connection
	// failed, an answer no rule recognizes.
	ModelBreakerSubmitFailed
	// ModelBreakerOther is any other failure: the customer's own request, our
	// wallet or key at the supplier (the wallet breaker's job), or a line
	// that cannot take this kind of request. It neither counts toward a trip
	// nor resets the count.
	ModelBreakerOther
	// ModelBreakerAccepted is a task the supplier took: proof that the line
	// takes requests, but not yet of a result.
	ModelBreakerAccepted
	// ModelBreakerGenerationFailed is a task the supplier took and then
	// failed for a reason that is not the customer's own.
	ModelBreakerGenerationFailed
)

// modelBreakerCause is what tripped a line or paused a model.
type modelBreakerCause int

const (
	// modelBreakerCauseSubmit: the supplier refused or failed requests, so a
	// task it takes again ends the pause.
	modelBreakerCauseSubmit modelBreakerCause = iota
	// modelBreakerCauseGeneration: the supplier took tasks and failed them,
	// so only a task that ends well ends the pause.
	modelBreakerCauseGeneration
)

type modelBreakerKey struct {
	channelID int
	model     string
}

type modelBreakerFailure struct {
	at     time.Time
	userID int
}

// modelBreakerMaxFailures bounds the failures kept per line; the oldest go
// first, which only shortens the span the slow rule sees.
const modelBreakerMaxFailures = 200

// modelBreakerPair is one model on one channel.
type modelBreakerPair struct {
	// failures since the last success, oldest first.
	failures []modelBreakerFailure
	// trip is what the failures added up to when the pair tripped, for the
	// notice.
	trip  modelBreakerTrip
	cause modelBreakerCause
	// openUntil is set while the pair is tripped; after it one request may
	// test the channel again.
	openUntil time.Time
	probeAt   time.Time
	// failedTests counts the tests of this pause that failed; each one
	// lengthens the wait for the next.
	failedTests int
}

func (p *modelBreakerPair) open() bool { return !p.openUntil.IsZero() }

// modelBreakerTrip is the run of failures that met a rule.
type modelBreakerTrip struct {
	slow     bool
	failures int
	span     time.Duration
	users    int
}

// modelBreakerTripOf checks the failures of a line, oldest first, against
// the fast rule and then the slow rule.
func modelBreakerTripOf(failures []modelBreakerFailure, settings *system_setting.ModelBreakerSettings) (modelBreakerTrip, bool) {
	if len(failures) == 0 {
		return modelBreakerTrip{}, false
	}
	// The fast rule sees the failures since the last gap longer than its
	// reset gap.
	first := len(failures) - 1
	for first > 0 && failures[first].at.Sub(failures[first-1].at) <= settings.ResetGap() {
		first--
	}
	fast := modelBreakerRun(failures[first:], false)
	minUsers := settings.MinUsers
	if fast.failures >= settings.Threshold() && fast.span >= settings.MinSpan() && (minUsers <= 1 || fast.users >= minUsers) {
		return fast, true
	}
	if threshold := settings.SlowThreshold(); threshold > 0 {
		slow := modelBreakerRun(failures, true)
		if slow.failures >= threshold && slow.span >= settings.SlowMinSpan() && slow.users >= settings.SlowMinUsers {
			return slow, true
		}
	}
	return modelBreakerTrip{}, false
}

func modelBreakerRun(failures []modelBreakerFailure, slow bool) modelBreakerTrip {
	users := map[int]struct{}{}
	for _, failure := range failures {
		if failure.userID > 0 {
			users[failure.userID] = struct{}{}
		}
	}
	return modelBreakerTrip{
		slow:     slow,
		failures: len(failures),
		span:     failures[len(failures)-1].at.Sub(failures[0].at),
		users:    len(users),
	}
}

// modelBreakerPause is a model paused on every channel that serves it.
type modelBreakerPause struct {
	since     time.Time
	nextProbe time.Time
	probeAt   time.Time
	cause     modelBreakerCause
	// failedTests counts the tests of this pause that failed.
	failedTests int
	// hinted is set once the takedown notice went out.
	hinted bool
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
	// digest keeps a line for the Feishu run digest: what was handled on
	// its own, like one channel paused while others serve the model.
	digest func(text string)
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
		digest:   AddFeishuDigestNote,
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

// RecordModelBreakerAttempt is RecordModelBreakerOutcome for an attempt of a
// customer request: a request retried on the same channel counts as one
// failure there, however many times it was tried.
func RecordModelBreakerAttempt(c *gin.Context, channelID int, modelName string, userID int, outcome ModelBreakerOutcome) {
	if outcome.LineFault() {
		counted, _ := c.Get(modelBreakerCountedKey)
		channels, _ := counted.(map[int]struct{})
		if _, done := channels[channelID]; done {
			return
		}
		if channels == nil {
			channels = map[int]struct{}{}
			c.Set(modelBreakerCountedKey, channels)
		}
		channels[channelID] = struct{}{}
	}
	defaultModelBreaker.record(channelID, modelName, userID, outcome)
}

const modelBreakerCountedKey = "model_breaker_counted_channels"

// LineFault tells whether the outcome is the line's own failure, which counts
// against it in the breaker and in its route's success rate.
func (outcome ModelBreakerOutcome) LineFault() bool {
	return outcome == ModelBreakerOutOfStock || outcome == ModelBreakerSubmitFailed || outcome == ModelBreakerGenerationFailed
}

// ClassifyModelBreakerOutcome maps a failed attempt to a breaker outcome by
// the error rules customers' messages come from. A local error never reached
// the supplier and says nothing about the line.
func ClassifyModelBreakerOutcome(raw string, statusCode int, code string, local bool) ModelBreakerOutcome {
	if local {
		return ModelBreakerOther
	}
	if IsUpstreamOutOfStock(raw) {
		return ModelBreakerOutOfStock
	}
	result := usererror.Classify(usererror.Input{Raw: raw, StatusCode: statusCode, ErrorCode: code})
	if !modelBreakerLineFault(result) {
		return ModelBreakerOther
	}
	if result.Code == usererror.CodeModelUnavailable {
		return ModelBreakerOutOfStock
	}
	return ModelBreakerSubmitFailed
}

// ClassifyTaskFailureOutcome maps the fail reason of a task that ended in
// failure to a breaker outcome: the customer's own prompt, assets or
// parameters say nothing about the line, a supplier failure counts against it.
func ClassifyTaskFailureOutcome(reason string, elapsedSeconds int64) ModelBreakerOutcome {
	if !modelBreakerLineFault(usererror.ClassifyTaskFailure(reason, elapsedSeconds)) {
		return ModelBreakerOther
	}
	return ModelBreakerGenerationFailed
}

// modelBreakerLineFault tells whether an error is the line failing a request
// it should serve. Left out: the customer's own request; our wallet or key at
// the supplier, which stops every model of the channel and has its own
// breaker; cancellations; and a line that cannot take this kind of request
// (first and last frames, reference video, a material it cannot process),
// which says nothing about the requests it can take.
func modelBreakerLineFault(result usererror.Result) bool {
	if result.Unrecognized() {
		return true
	}
	if result.AlertSeverity() != usererror.SeverityUpstream {
		return false
	}
	switch result.AlertCategory() {
	case usererror.AlertCategoryNoLine:
		return result.Code == usererror.CodeModelUnavailable
	case usererror.AlertCategoryMaterial:
		return false
	}
	return true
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
	for name, since := range b.settings().AutoPaused {
		// After a restart the first request tests the model at once.
		b.paused[name] = &modelBreakerPause{since: time.Unix(since, 0), nextProbe: now}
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

	var notices, digestNotes []string
	var markModel, unmarkModel bool
	var snapshot map[string]int64

	b.mu.Lock()
	b.load()
	pair := b.pairs[key]
	pause := b.paused[modelName]

	if outcome == ModelBreakerAccepted {
		// The line takes requests again after refusing them; a line paused
		// for failed generations waits for a task that ends well.
		if (pause != nil && pause.cause == modelBreakerCauseSubmit) ||
			(pause == nil && pair != nil && pair.open() && pair.cause == modelBreakerCauseSubmit) {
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
			digestNotes = append(digestNotes, modelBreakerChannelRecoveredText(channelID, modelName))
		}

	case ModelBreakerAccepted:
		// Taken but not finished: the task's end reports to the breaker.

	case ModelBreakerOther:
		// Neither proof that the line works nor that it fails: free a test
		// slot so the next request tests instead.
		if pair != nil {
			pair.probeAt = time.Time{}
		}
		if pause != nil {
			pause.probeAt = time.Time{}
		}

	case ModelBreakerOutOfStock, ModelBreakerSubmitFailed, ModelBreakerGenerationFailed:
		cause := modelBreakerCauseSubmit
		if outcome == ModelBreakerGenerationFailed {
			cause = modelBreakerCauseGeneration
		}
		if pause != nil {
			// Only a failed test lengthens the wait, not a request that
			// was already under way when the model was paused.
			if !pause.probeAt.IsZero() {
				pause.failedTests++
			}
			pause.probeAt = time.Time{}
			pause.nextProbe = now.Add(settings.RetestAfter(pause.failedTests))
			if hint := settings.TakedownHint(); hint > 0 && !pause.hinted && now.Sub(pause.since) >= hint {
				pause.hinted = true
				notices = append(notices, modelBreakerTakedownHintText(channelID, modelName, now.Sub(pause.since)))
			}
		}
		if pair == nil {
			pair = &modelBreakerPair{}
			b.pairs[key] = pair
		}
		if n := len(pair.failures); n > 0 && now.Sub(pair.failures[n-1].at) > settings.SlowResetGap() {
			pair.failures = pair.failures[:0]
		}
		pair.failures = append(pair.failures, modelBreakerFailure{at: now, userID: userID})
		if len(pair.failures) > modelBreakerMaxFailures {
			pair.failures = pair.failures[len(pair.failures)-modelBreakerMaxFailures:]
		}
		if pair.open() {
			// A test failed: pause again, for longer.
			if !pair.probeAt.IsZero() {
				pair.failedTests++
			}
			pair.probeAt = time.Time{}
			pair.openUntil = now.Add(settings.RetestAfter(pair.failedTests))
			break
		}
		trip, tripped := modelBreakerTripOf(pair.failures, settings)
		if !tripped {
			break
		}
		pair.openUntil = now.Add(settings.RetestAfter(0))
		pair.failedTests = 0
		pair.cause = cause
		pair.trip = trip
		if pause == nil && b.allServingOpen(modelName) {
			b.paused[modelName] = &modelBreakerPause{since: now, nextProbe: now.Add(settings.RetestAfter(0)), cause: cause}
			snapshot = b.pausedSnapshot()
			markModel = true
			notices = append(notices, modelBreakerPausedText(channelID, modelName, pair, settings))
		} else if pause == nil {
			digestNotes = append(digestNotes, modelBreakerChannelPausedText(channelID, modelName, pair, settings))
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
		for _, text := range digestNotes {
			b.digest(text)
		}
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
		"Pause":   int(settings.RetestAfter(0) / time.Minute),
		"Longest": int(settings.Retest() / time.Minute),
	}
	if pair != nil {
		args["Failures"] = pair.trip.failures
		args["Minutes"] = max(int(pair.trip.span/time.Minute), 1)
		args["Users"] = pair.trip.users
	}
	return args
}

// modelBreakerPausedKey picks the notice for a pause by what failed: tasks
// the supplier took, or the requests themselves.
func modelBreakerPausedKey(pair *modelBreakerPair, modelKey, generationKey string) string {
	if pair.cause == modelBreakerCauseGeneration {
		return generationKey
	}
	return modelKey
}

func modelBreakerPausedText(channelID int, modelName string, pair *modelBreakerPair, settings *system_setting.ModelBreakerSettings) string {
	key := modelBreakerPausedKey(pair, i18n.MsgModelBreakerPaused, i18n.MsgModelBreakerPausedGeneration)
	return i18n.Translate(modelBreakerNoticeLanguage, key, modelBreakerArgs(channelID, modelName, pair, settings))
}

func modelBreakerChannelPausedText(channelID int, modelName string, pair *modelBreakerPair, settings *system_setting.ModelBreakerSettings) string {
	key := modelBreakerPausedKey(pair, i18n.MsgModelBreakerChannelPaused, i18n.MsgModelBreakerChannelPausedGeneration)
	return i18n.Translate(modelBreakerNoticeLanguage, key, modelBreakerArgs(channelID, modelName, pair, settings))
}

func modelBreakerTakedownHintText(channelID int, modelName string, paused time.Duration) string {
	args := modelBreakerArgs(channelID, modelName, nil, system_setting.GetModelBreakerSettings())
	args["Hours"] = int(paused / time.Hour)
	return i18n.Translate(modelBreakerNoticeLanguage, i18n.MsgModelBreakerTakedownHint, args)
}

func modelBreakerRecoveredText(channelID int, modelName string) string {
	return i18n.Translate(modelBreakerNoticeLanguage, i18n.MsgModelBreakerRecovered, modelBreakerArgs(channelID, modelName, nil, system_setting.GetModelBreakerSettings()))
}

func modelBreakerChannelRecoveredText(channelID int, modelName string) string {
	return i18n.Translate(modelBreakerNoticeLanguage, i18n.MsgModelBreakerChannelRecovered, modelBreakerArgs(channelID, modelName, nil, system_setting.GetModelBreakerSettings()))
}
