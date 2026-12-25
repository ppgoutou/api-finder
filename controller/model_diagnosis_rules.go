package controller

import (
	"cmp"
	"fmt"
	"maps"
	"math"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/billingexpr"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/pkg/usererror"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
)

// Topics of the model diagnosis: what exactly is wrong inside a kind.
const (
	diagnosisSlow            = "slow"
	diagnosisUnrecognized    = "unrecognized"
	diagnosisCustomerError   = "customer_error"
	diagnosisMargin          = "margin"
	diagnosisCardMargin      = "card_margin"
	diagnosisUpstreamDown    = "upstream_down"
	diagnosisUpstreamGone    = "upstream_gone"
	diagnosisCostRise        = "cost_rise"
	diagnosisPriceShape      = "price_shape"
	diagnosisNoLine          = "no_line"
	diagnosisSingleLine      = "single_line"
	diagnosisNoCost          = "no_cost"
	diagnosisMarginRefusal   = "margin_refusal"
	diagnosisSlowerMain      = "slower_main"
	diagnosisReasonLimit     = 5
	diagnosisSampleLimit     = 5
	diagnosisFewRequests     = 10
	diagnosisMinTimed        = 5
	diagnosisSlowTimes       = 2
	diagnosisSlowSeconds     = 60
	diagnosisUnknownWarn     = 3
	diagnosisRefusalWarn     = 5
	diagnosisReasonTextLimit = 300
)

// lineAttempt is one request a supplier line answered, or failed, that says
// something about the line.
type lineAttempt struct {
	At int64
	OK bool
	// Seconds is a finished task's generation time, 0 for other requests.
	Seconds int64
	UserID  int
	// Failure, Raw and the two references describe a failed attempt: our
	// task or request id, and the supplier's.
	Failure     usererror.Result
	Raw         string
	Ref         string
	SupplierRef string
}

type diagnosisHour struct {
	Ts        int64 `json:"ts"`
	Successes int64 `json:"successes"`
	Total     int64 `json:"total"`
}

type diagnosisReason struct {
	Text  string `json:"text"`
	Count int    `json:"count"`
	// Ours marks a failure on our side, such as an empty supplier wallet.
	Ours bool `json:"ours,omitempty"`
}

type diagnosisLine struct {
	ChannelID     int    `json:"channel_id"`
	ChannelName   string `json:"channel_name"`
	Successes     int    `json:"successes"`
	Total         int    `json:"total"`
	MedianSeconds int64  `json:"median_seconds"`
	Paused        bool   `json:"paused,omitempty"`
	Enabled       bool   `json:"enabled"`
}

type diagnosisPrice struct {
	Tier   string   `json:"tier"`
	Field  string   `json:"field"`
	Before *float64 `json:"before"`
	After  *float64 `json:"after"`
}

type diagnosisMarginRow struct {
	Group string `json:"group"`
	// Spec is the option the margin is lowest at.
	Spec   string  `json:"spec"`
	Margin float64 `json:"margin"`
}

// diagnosisCardRow is what one video paid with video cards keeps at one
// option of a card pool model.
type diagnosisCardRow struct {
	Spec   string  `json:"spec"`
	Cards  int     `json:"cards"`
	Margin float64 `json:"margin"`
}

// diagnosisEvidence is the figures an issue was judged on. Each topic fills
// its own part.
type diagnosisEvidence struct {
	Successes int `json:"successes"`
	Failures  int `json:"failures"`
	// Excluded counts the failures the customers caused, Refused the requests
	// that found no usable line.
	Excluded int `json:"excluded"`
	Refused  int `json:"refused"`
	Users    int `json:"users"`
	// Recent is the last requests, oldest first, "1" for a success; State is
	// how the two windows compare.
	Recent        string            `json:"recent,omitempty"`
	RecentMinutes int64             `json:"recent_minutes,omitempty"`
	State         string            `json:"state,omitempty"`
	Hours         []diagnosisHour   `json:"hours,omitempty"`
	Reasons       []diagnosisReason `json:"reasons,omitempty"`
	// Samples are the latest failed requests by our id, SupplierSamples by
	// the supplier's.
	Samples         []string             `json:"samples,omitempty"`
	SupplierSamples []string             `json:"supplier_samples,omitempty"`
	WalletCause     bool                 `json:"wallet_cause,omitempty"`
	Lines           []diagnosisLine      `json:"lines,omitempty"`
	MedianSeconds   int64                `json:"median_seconds,omitempty"`
	UsualSeconds    int64                `json:"usual_seconds,omitempty"`
	UpstreamModel   string               `json:"upstream_model,omitempty"`
	UpstreamState   string               `json:"upstream_state,omitempty"`
	OtherLines      int                  `json:"other_lines"`
	Prices          []diagnosisPrice     `json:"prices,omitempty"`
	Margins         []diagnosisMarginRow `json:"margins,omitempty"`
	// CardMargins are the margins of a card pool model on its cards, lowest
	// last; StopsAtLoss tells that orders under the floor are refused.
	CardMargins []diagnosisCardRow `json:"card_margins,omitempty"`
	StopsAtLoss bool               `json:"stops_at_loss,omitempty"`
	Floor       float64            `json:"floor,omitempty"`
	// Routed models have their floor enforced on every request; AssumedCost
	// marks a model with no supply price on record, taken to be charged its
	// supplier price before the group ratio.
	Routed      bool            `json:"routed,omitempty"`
	AssumedCost bool            `json:"assumed_cost,omitempty"`
	CanReprice  bool            `json:"can_reprice,omitempty"`
	MaxRaise    float64         `json:"max_raise,omitempty"`
	UserText    *common.Message `json:"user_text,omitempty"`
	Count       int             `json:"count,omitempty"`
}

// failing reports whether a run of attempts is bad enough to act on.
func failing(attempts []lineAttempt, rules *system_setting.ModelDiagnosisSettings) bool {
	failed := 0
	for _, attempt := range attempts {
		if !attempt.OK {
			failed++
		}
	}
	return failed >= rules.MinFailures && (len(attempts)-failed)*100 < rules.SuccessPercent*len(attempts)
}

// judgeStability compares a line's last 24 hours with its last requests
// inside them, both oldest first and without the customers' own failures. The
// day tells whether the problem is worth acting on, the last requests whether
// it still goes on. severity is empty for a line that is fine.
func judgeStability(day []lineAttempt, rules *system_setting.ModelDiagnosisSettings) (severity string, state string) {
	failed := 0
	for _, attempt := range day {
		if !attempt.OK {
			failed++
		}
	}
	if len(day) < diagnosisFewRequests {
		// Too few requests for a rate: only at least as many failures as
		// successes.
		if failed >= rules.MinFailures && failed*2 >= len(day) {
			return model.ModelIssueWarning, "few"
		}
		return "", ""
	}
	recent := day[max(0, len(day)-rules.RecentRequests):]
	dayFailing, recentFailing := failing(day, rules), failing(recent, rules)
	if !dayFailing && !recentFailing {
		return "", ""
	}
	run := day[max(0, len(day)-rules.RecoveredRun):]
	recovered := len(run) == rules.RecoveredRun && !slices.ContainsFunc(run, func(attempt lineAttempt) bool { return !attempt.OK })
	switch {
	case recovered || !recentFailing:
		return model.ModelIssueRecovering, "recovering"
	case dayFailing:
		return model.ModelIssueCritical, "ongoing"
	}
	return model.ModelIssueWarning, "new"
}

func medianSeconds(attempts []lineAttempt) (median int64, timed int) {
	seconds := make([]int64, 0, len(attempts))
	for _, attempt := range attempts {
		if attempt.OK && attempt.Seconds > 0 {
			seconds = append(seconds, attempt.Seconds)
		}
	}
	if len(seconds) == 0 {
		return 0, 0
	}
	slices.Sort(seconds)
	return seconds[len(seconds)/2], len(seconds)
}

// diagnosisLineKey names one supplier line of a model.
type diagnosisLineKey struct {
	Model     string
	ChannelID int
}

// diagnosisInput is everything one check judges.
type diagnosisInput struct {
	Now      int64
	Rules    *system_setting.ModelDiagnosisSettings
	Channels []*model.Channel
	Attempts map[diagnosisLineKey][]lineAttempt
	// Customer holds the failures the customers caused, Refused those that
	// found no line, both by model.
	Customer map[diagnosisLineKey][]lineAttempt
	Refused  map[string][]lineAttempt
	Statuses map[string]int
	Routes   map[string]model.ModelRoute
	// Week is the last 7 days of hourly results by model and channel,
	// Refusals the margin floor's refusals of the last 24 hours.
	Week          map[string]map[int][]model.RouteLineHour
	Refusals      map[string]int64
	Costs         map[string]map[int]float64
	Exprs         map[string]map[int]string
	UpstreamLines map[string][]upstreamModelLine
	Snapshots     map[string]upstreamPriceSnapshot
}

// readDiagnosisAttempts sorts the last 24 hours of requests into what the
// lines did, what the customers caused and what found no line. A request
// counts once on each line it reached, by its last result there: a retry that
// worked on the same line is a success, and a failure stays with its line
// also when another line then served the request.
func readDiagnosisAttempts(input *diagnosisInput) error {
	since := input.Now - 86400
	input.Attempts = map[diagnosisLineKey][]lineAttempt{}
	input.Customer = map[diagnosisLineKey][]lineAttempt{}
	input.Refused = map[string][]lineAttempt{}
	place := func(name string, channelID int, attempt lineAttempt) {
		key := diagnosisLineKey{Model: name, ChannelID: channelID}
		if name == "" || attempt.At < since || attempt.At > input.Now {
			return
		}
		if attempt.OK {
			input.Attempts[key] = append(input.Attempts[key], attempt)
			return
		}
		category := attempt.Failure.AlertCategory()
		switch severity := attempt.Failure.AlertSeverity(); {
		case severity == usererror.SeverityIgnore:
		case attempt.Failure.Unrecognized() && channelID > 0:
			input.Attempts[key] = append(input.Attempts[key], attempt)
		case severity == usererror.SeverityUser || category == usererror.AlertCategoryMaterial:
			input.Customer[key] = append(input.Customer[key], attempt)
		case channelID == 0:
			if category == usererror.AlertCategoryNoLine {
				input.Refused[name] = append(input.Refused[name], attempt)
			}
		default:
			input.Attempts[key] = append(input.Attempts[key], attempt)
		}
	}

	type visit struct {
		request   string
		channelID int
	}
	settled := map[visit]bool{}
	tasks, err := model.GetTasksFinishedBetween(since, input.Now)
	if err != nil {
		return err
	}
	for _, task := range tasks {
		at := task.FinishTime
		if at > 1e11 {
			at /= 1000
		}
		if task.PrivateData.Execution != nil {
			settled[visit{task.PrivateData.Execution.RequestID, task.ChannelId}] = true
		}
		attempt := lineAttempt{At: at, OK: task.Status == model.TaskStatusSuccess, UserID: task.UserId, Ref: task.TaskID, SupplierRef: task.PrivateData.UpstreamTaskID}
		if attempt.OK {
			attempt.Seconds, _ = task.GenerationSeconds()
		} else {
			attempt.Failure, attempt.Raw = task.UserFailure(), task.FailReason
		}
		place(task.Properties.OriginModelName, task.ChannelId, attempt)
	}
	served, err := model.GetSyncConsumeLogsSince(since)
	if err != nil {
		return err
	}
	for _, log := range served {
		settled[visit{log.RequestId, log.ChannelId}] = true
		place(log.ModelName, log.ChannelId, lineAttempt{At: log.CreatedAt, OK: true, UserID: log.UserId})
	}
	failed, err := model.GetErrorLogsSince(since, diagnosisErrorLogLimit)
	if err != nil {
		return err
	}
	for _, log := range slices.Backward(failed) {
		at := visit{log.RequestId, log.ChannelId}
		if log.RequestId != "" && settled[at] {
			continue
		}
		settled[at] = true
		event := taskErrorEventOfLog(log)
		place(log.ModelName, log.ChannelId, lineAttempt{At: log.CreatedAt, UserID: log.UserId, Failure: event.Result, Raw: log.Content, Ref: log.RequestId, SupplierRef: log.UpstreamRequestId})
	}
	for _, groups := range []map[diagnosisLineKey][]lineAttempt{input.Attempts, input.Customer} {
		for _, attempts := range groups {
			slices.SortStableFunc(attempts, func(a, b lineAttempt) int { return cmp.Compare(a.At, b.At) })
		}
	}
	return nil
}

func (input *diagnosisInput) channel(id int) *model.Channel {
	at := slices.IndexFunc(input.Channels, func(channel *model.Channel) bool { return channel.Id == id })
	if at < 0 {
		return nil
	}
	return input.Channels[at]
}

func (input *diagnosisInput) paused(name string, channelID int) bool {
	return slices.ContainsFunc(input.Routes[name].Lines, func(line model.ModelRouteLine) bool { return line.ChannelID == channelID && line.Off })
}

// activeLines are the enabled channels that take the model's requests.
func (input *diagnosisInput) activeLines(name string) []*model.Channel {
	active := make([]*model.Channel, 0)
	for _, channel := range input.Channels {
		if channel.Status == common.ChannelStatusEnabled && slices.Contains(servedModels(channel), name) && !input.paused(name, channel.Id) {
			active = append(active, channel)
		}
	}
	return active
}

func (input *diagnosisInput) active(name string, channelID int) bool {
	return slices.ContainsFunc(input.activeLines(name), func(channel *model.Channel) bool { return channel.Id == channelID })
}

func (input *diagnosisInput) lineViews(name string) []diagnosisLine {
	views := make([]diagnosisLine, 0)
	for _, channel := range input.Channels {
		if !slices.Contains(servedModels(channel), name) {
			continue
		}
		attempts := input.Attempts[diagnosisLineKey{name, channel.Id}]
		view := diagnosisLine{ChannelID: channel.Id, ChannelName: channel.Name, Total: len(attempts),
			Paused: input.paused(name, channel.Id), Enabled: channel.Status == common.ChannelStatusEnabled}
		for _, attempt := range attempts {
			if attempt.OK {
				view.Successes++
			}
		}
		view.MedianSeconds, _ = medianSeconds(attempts)
		views = append(views, view)
	}
	return views
}

func sortedLineKeys(attempts map[diagnosisLineKey][]lineAttempt) []diagnosisLineKey {
	return slices.SortedFunc(maps.Keys(attempts), func(a, b diagnosisLineKey) int {
		return cmp.Or(strings.Compare(a.Model, b.Model), cmp.Compare(a.ChannelID, b.ChannelID))
	})
}

// addFailures counts the supplier's own words of failed attempts, most
// frequent first, and keeps the latest requests as samples.
func (evidence *diagnosisEvidence) addFailures(attempts []lineAttempt) {
	reasons := make([]diagnosisReason, 0)
	seen := map[int]bool{}
	for _, attempt := range slices.Backward(attempts) {
		if attempt.OK {
			continue
		}
		seen[attempt.UserID] = true
		if attempt.Ref != "" && len(evidence.Samples) < diagnosisSampleLimit {
			evidence.Samples = append(evidence.Samples, attempt.Ref)
		}
		if attempt.SupplierRef != "" && len(evidence.SupplierSamples) < diagnosisSampleLimit {
			evidence.SupplierSamples = append(evidence.SupplierSamples, attempt.SupplierRef)
		}
		text := truncateAlertText(attempt.Raw, diagnosisReasonTextLimit)
		ours := attempt.Failure.AlertSeverity() == usererror.SeverityCritical
		at := slices.IndexFunc(reasons, func(reason diagnosisReason) bool { return reason.Text == text })
		if at < 0 {
			reasons = append(reasons, diagnosisReason{Text: text, Ours: ours})
			at = len(reasons) - 1
		}
		reasons[at].Count++
	}
	slices.SortStableFunc(reasons, func(a, b diagnosisReason) int { return b.Count - a.Count })
	evidence.Reasons, evidence.Users = reasons[:min(len(reasons), diagnosisReasonLimit)], len(seen)
}

type diagnosisFinding struct {
	issue    model.ModelIssue
	evidence diagnosisEvidence
}

func (input *diagnosisInput) finding(kind, topic, severity, name string, channelID int, fingerprint string, evidence diagnosisEvidence) diagnosisFinding {
	issue := model.ModelIssue{Kind: kind, Topic: topic, Severity: severity, ModelName: name, ChannelId: channelID, Fingerprint: fingerprint}
	if channel := input.channel(channelID); channel != nil {
		issue.ChannelName = channel.Name
	}
	return diagnosisFinding{issue: issue, evidence: evidence}
}

// diagnoseLines judges every line that takes requests by its results: how
// often it fails, how long it takes, and the errors no rule recognizes. A
// paused line is handled already.
func (input *diagnosisInput) diagnoseLines() []diagnosisFinding {
	findings := make([]diagnosisFinding, 0)
	generation := jsplugin.DefaultRegistry.Generation()
	for _, key := range sortedLineKeys(input.Attempts) {
		channel := input.channel(key.ChannelID)
		if channel == nil || !input.active(key.Model, key.ChannelID) {
			continue
		}
		attempts := input.Attempts[key]
		if severity, state := judgeStability(attempts, input.Rules); severity != "" {
			recent := attempts[max(0, len(attempts)-input.Rules.RecentRequests):]
			evidence := diagnosisEvidence{State: state, Excluded: len(input.Customer[key]), Refused: len(input.Refused[key.Model]),
				Hours: make([]diagnosisHour, 24), Lines: input.lineViews(key.Model),
				RecentMinutes: (input.Now - recent[0].At) / 60, UpstreamModel: upstreamModelName(generation, channel, key.Model)}
			start := input.Now - 86400
			for i := range evidence.Hours {
				evidence.Hours[i].Ts = start + int64(i)*3600
			}
			wallet := 0
			for _, attempt := range attempts {
				hour := &evidence.Hours[min(int((attempt.At-start)/3600), 23)]
				hour.Total++
				if attempt.OK {
					hour.Successes++
					evidence.Successes++
					continue
				}
				evidence.Failures++
				if attempt.Failure.AlertCategory() == usererror.AlertCategoryUpstreamWallet {
					wallet++
				}
			}
			for _, attempt := range recent {
				if attempt.OK {
					evidence.Recent += "1"
				} else {
					evidence.Recent += "0"
				}
			}
			evidence.WalletCause = wallet*2 > evidence.Failures
			evidence.addFailures(attempts)
			evidence.MedianSeconds, _ = medianSeconds(attempts)
			findings = append(findings, input.finding(model.ModelIssueKindUnstable, model.ModelIssueTopicUnstable, severity, key.Model, key.ChannelID, state, evidence))
		}

		recent := attempts[max(0, len(attempts)-input.Rules.RecentRequests):]
		median, timed := medianSeconds(recent)
		var usualTimed, usualSeconds int64
		for _, hour := range input.Week[key.Model][key.ChannelID] {
			// The last day is what is judged, so it is not its own yardstick.
			if hour.Ts < input.Now-86400 {
				usualTimed += hour.Timed
				usualSeconds += hour.Seconds
			}
		}
		if timed >= diagnosisFewRequests && usualTimed >= diagnosisFewRequests {
			usual := usualSeconds / usualTimed
			if median >= usual*diagnosisSlowTimes && median-usual >= diagnosisSlowSeconds {
				findings = append(findings, input.finding(model.ModelIssueKindUnstable, diagnosisSlow, model.ModelIssueNotice, key.Model, key.ChannelID, "",
					diagnosisEvidence{MedianSeconds: median, UsualSeconds: usual, Count: timed, Lines: input.lineViews(key.Model)}))
			}
		}

		unknown := slices.DeleteFunc(slices.Clone(attempts), func(attempt lineAttempt) bool { return attempt.OK || !attempt.Failure.Unrecognized() })
		if len(unknown) > 0 {
			severity := model.ModelIssueNotice
			if len(unknown) >= diagnosisUnknownWarn {
				severity = model.ModelIssueWarning
			}
			evidence := diagnosisEvidence{Count: len(unknown), UserText: unknown[len(unknown)-1].Failure.Message()}
			evidence.addFailures(unknown)
			findings = append(findings, input.finding(model.ModelIssueKindError, diagnosisUnrecognized, severity, key.Model, key.ChannelID, truncateAlertText(evidence.Reasons[0].Text, 60), evidence))
		}
	}
	return findings
}

// diagnoseCustomerErrors finds the requests customers keep getting wrong the
// same way on one model: a check or a clearer text can spare them.
func (input *diagnosisInput) diagnoseCustomerErrors() []diagnosisFinding {
	type errorKey struct{ model, code string }
	byCode := map[errorKey][]lineAttempt{}
	for key, attempts := range input.Customer {
		for _, attempt := range attempts {
			switch attempt.Failure.AlertCategory() {
			case usererror.AlertCategoryParameter, usererror.AlertCategoryMaterial:
				at := errorKey{key.Model, attempt.Failure.Code}
				byCode[at] = append(byCode[at], attempt)
			}
		}
	}
	findings := make([]diagnosisFinding, 0)
	for key, attempts := range byCode {
		if len(attempts) < input.Rules.CustomerErrors {
			continue
		}
		slices.SortStableFunc(attempts, func(a, b lineAttempt) int { return cmp.Compare(a.At, b.At) })
		evidence := diagnosisEvidence{Count: len(attempts), UserText: attempts[len(attempts)-1].Failure.Message()}
		evidence.addFailures(attempts)
		found := input.finding(model.ModelIssueKindError, diagnosisCustomerError, model.ModelIssueNotice, key.model, 0, key.code, evidence)
		found.issue.Detail = key.code
		findings = append(findings, found)
	}
	return findings
}

// diagnoseUpstream reports what the last supplier price check left to handle:
// models a supplier cannot serve or dropped, higher costs, and prices whose
// tiers changed, which nothing else announces.
func (input *diagnosisInput) diagnoseUpstream() ([]diagnosisFinding, error) {
	findings := make([]diagnosisFinding, 0)
	down, err := upstreamUnavailableLines(input.UpstreamLines)
	if err != nil {
		return nil, err
	}
	for _, line := range down {
		findings = append(findings, input.finding(model.ModelIssueKindUpstream, diagnosisUpstreamDown, model.ModelIssueWarning, line.ModelName, line.ChannelID, line.State,
			diagnosisEvidence{UpstreamState: line.State, OtherLines: line.OtherLines, Lines: input.lineViews(line.ModelName)}))
	}
	for _, line := range upstreamGoneLines(input.UpstreamLines, input.Snapshots) {
		findings = append(findings, input.finding(model.ModelIssueKindUpstream, diagnosisUpstreamGone, model.ModelIssueWarning, line.ModelName, line.ChannelID, "",
			diagnosisEvidence{OtherLines: line.OtherLines, Lines: input.lineViews(line.ModelName)}))
	}
	for _, name := range slices.Sorted(maps.Keys(input.UpstreamLines)) {
		for _, line := range input.UpstreamLines[name] {
			if !line.Serving || line.Gone || !line.Changed || input.paused(name, line.ChannelID) || len(line.Baseline) == 0 || len(line.Latest) == 0 {
				continue
			}
			topic := diagnosisCostRise
			_, up, maxRise, comparable := upstreamCostMove(line.Baseline, line.Latest)
			if !comparable {
				topic = diagnosisPriceShape
			} else if !up {
				// A cost that only fell is taken over by the price check.
				continue
			}
			prices := comparePrices(line.Baseline, line.Latest)
			fingerprint := common.Sha1([]byte(fmt.Sprint(line.Latest["billing_setting.billing_expr"], line.Latest["ModelPrice"])))
			evidence := diagnosisEvidence{Prices: prices, MaxRaise: maxRise, Lines: input.lineViews(name)}
			if operation_setting.GetVideoCardSetting().SoldForCardsAlone(name) {
				// Its price is not what it earns: the new cost is set against
				// its cards.
				evidence.CardMargins, evidence.Floor = input.cardMargins(name, line.ChannelID), model.VideoCardMinMargin(name)
			}
			findings = append(findings, input.finding(model.ModelIssueKindUpstream, topic, model.ModelIssueWarning, name, line.ChannelID, fingerprint, evidence))
		}
	}
	return findings, nil
}

// supplyUnitPrices are the unit prices of a pricing draft by tier and usage
// field; a fixed price is one entry without a tier. Token prices are shown
// per million, as suppliers quote them.
func supplyUnitPrices(pricing model.PricingValues) map[[2]string]float64 {
	prices := map[[2]string]float64{}
	if fixed := supplierFixedPrice(pricing); fixed > 0 {
		prices[[2]string{"", ""}] = fixed
		return prices
	}
	expression, _ := pricing["billing_setting.billing_expr"].(string)
	tiers, err := billingexpr.TierTermPrices(expression)
	if err != nil {
		return prices
	}
	for tier, terms := range tiers {
		for field, price := range terms {
			prices[[2]string{tier, field}] = price.InexactFloat64()
		}
	}
	return prices
}

func comparePrices(baseline, latest model.PricingValues) []diagnosisPrice {
	before, after := supplyUnitPrices(baseline), supplyUnitPrices(latest)
	all := maps.Clone(before)
	maps.Copy(all, after)
	rows := make([]diagnosisPrice, 0)
	for _, key := range slices.SortedFunc(maps.Keys(all), func(a, b [2]string) int {
		return cmp.Or(strings.Compare(a[0], b[0]), strings.Compare(a[1], b[1]))
	}) {
		row := diagnosisPrice{Tier: key[0], Field: key[1]}
		if price, ok := before[key]; ok {
			row.Before = &price
		}
		if price, ok := after[key]; ok {
			row.After = &price
		}
		if row.Before == nil || row.After == nil || *row.Before != *row.After {
			rows = append(rows, row)
		}
	}
	return rows
}

// sellingGroups are the standard and VIP groups a channel sells to, with what
// each pays. Partner groups have a floor of their own.
func sellingGroups(channel *model.Channel) map[string]float64 {
	paired := operation_setting.GetMembershipSetting().PairedGroups()
	groups := map[string]float64{}
	for _, group := range channel.GetGroups() {
		if ratio := ratio_setting.GetGroupRatio(group); ratio > 0 && slices.Contains(paired, group) && !operation_setting.IsPartnerGroup(group) {
			groups[group] = ratio
		}
	}
	return groups
}

// marginFloor is the least gross margin a model should earn, and whether the
// router enforces it.
func (input *diagnosisInput) marginFloor(name string) (floor float64, routed bool) {
	if floor, routed = model.ModelRouteMinMargin(name); routed {
		return floor, true
	}
	if percent, ok := input.Rules.MarginFloors[name]; ok {
		return float64(percent) / 100, false
	}
	return system_setting.GetModelRouteSettings().MinMargin(), false
}

// marginSeverity ranks a margin against its floor: a loss, under the floor,
// or only just above it. It is empty for a margin that is fine.
func (input *diagnosisInput) marginSeverity(margin float64, floor float64) string {
	// Rounded to a hundredth of a point, so a price set exactly to the floor
	// is not under it by a float's last digit.
	points := math.Round((margin-floor)*10000) / 100
	switch {
	case math.Round(margin*10000) < 0:
		return model.ModelIssueCritical
	case floor > 0 && points < -float64(input.Rules.MarginBelowPoints):
		return model.ModelIssueWarning
	case floor > 0 && points > 0 && points < float64(input.Rules.MarginNearPoints):
		return model.ModelIssueNotice
	}
	return ""
}

// servedModelNames are the models the enabled channels serve, in order.
func (input *diagnosisInput) servedModelNames() []string {
	names := map[string]bool{}
	for _, channel := range input.Channels {
		if channel.Status == common.ChannelStatusEnabled {
			for _, name := range servedModels(channel) {
				names[name] = true
			}
		}
	}
	return slices.Sorted(maps.Keys(names))
}

// cardMargins are what one video paid with cards keeps on the line at each
// option the card pool offers, each card at the least it is sold for; the
// lowest margin is last. It is empty for a model outside the pool, a line
// without a cost, and while no pack is on sale.
func (input *diagnosisInput) cardMargins(name string, channelID int) []diagnosisCardRow {
	rows := make([]diagnosisCardRow, 0)
	if len(input.Costs[name]) == 0 {
		return rows
	}
	for _, spec := range modelRouteSpecs(name, usageExampleFacts(name), input.Costs[name], input.Exprs[name]) {
		cost, costed := spec.Costs[channelID]
		charge, cards, offered := spec.cardCharge(name)
		if costed && offered && charge > 0 {
			rows = append(rows, diagnosisCardRow{Spec: spec.Label, Cards: cards, Margin: 1 - cost/charge})
		}
	}
	slices.SortStableFunc(rows, func(a, b diagnosisCardRow) int { return cmp.Compare(b.Margin, a.Margin) })
	return rows
}

// diagnoseCardMargins compares what the cards of a card pool model bring in
// with today's supply cost, for every line that takes requests. The cards are
// worth the same to every user group, so there is one margin per option.
func (input *diagnosisInput) diagnoseCardMargins() []diagnosisFinding {
	findings := make([]diagnosisFinding, 0)
	cards := operation_setting.GetVideoCardSetting()
	for _, name := range input.servedModelNames() {
		if _, inPool := cards.Pool[name]; !inPool {
			continue
		}
		floor := model.VideoCardMinMargin(name)
		for _, channel := range input.activeLines(name) {
			rows := input.cardMargins(name, channel.Id)
			if len(rows) == 0 {
				continue
			}
			lowest := rows[len(rows)-1].Margin
			severity := input.marginSeverity(lowest, floor)
			if severity == "" {
				continue
			}
			findings = append(findings, input.finding(model.ModelIssueKindMargin, diagnosisCardMargin, severity, name, channel.Id, fmt.Sprintf("%.1f", lowest*100),
				diagnosisEvidence{CardMargins: rows, Floor: floor, StopsAtLoss: cards.StopAtLoss, Lines: input.lineViews(name)}))
		}
	}
	return findings
}

// diagnoseMargins compares today's price with today's supply cost for every
// line that takes requests, group by group, at the option that earns least.
// A model sold for video cards alone is left to diagnoseCardMargins: nobody
// pays its wallet price.
func (input *diagnosisInput) diagnoseMargins() []diagnosisFinding {
	findings := make([]diagnosisFinding, 0)
	for _, name := range input.servedModelNames() {
		if operation_setting.GetVideoCardSetting().SoldForCardsAlone(name) {
			continue
		}
		specs := []modelRouteSpec{}
		if len(input.Costs[name]) > 0 {
			specs = modelRouteSpecs(name, usageExampleFacts(name), input.Costs[name], input.Exprs[name])
		}
		floor, routed := input.marginFloor(name)
		assumed := input.assumedCost(name) && input.soldThisWeek(name)
		for _, channel := range input.activeLines(name) {
			rows := make([]diagnosisMarginRow, 0)
			for group, ratio := range sellingGroups(channel) {
				if assumed {
					rows = append(rows, diagnosisMarginRow{Group: group, Margin: 1 - 1/ratio})
					continue
				}
				lowest := diagnosisMarginRow{Group: group, Margin: math.Inf(1)}
				for _, spec := range specs {
					cost, ok := spec.Costs[channel.Id]
					if !ok || spec.Price == nil || *spec.Price <= 0 {
						continue
					}
					if margin := 1 - cost/(*spec.Price*ratio); margin < lowest.Margin {
						lowest.Margin, lowest.Spec = margin, spec.Label
					}
				}
				if !math.IsInf(lowest.Margin, 1) {
					rows = append(rows, lowest)
				}
			}
			if len(rows) == 0 {
				continue
			}
			slices.SortFunc(rows, func(a, b diagnosisMarginRow) int {
				return cmp.Or(cmp.Compare(b.Margin, a.Margin), strings.Compare(a.Group, b.Group))
			})
			lowest := rows[len(rows)-1].Margin
			severity := input.marginSeverity(lowest, floor)
			if severity == "" {
				continue
			}
			evidence := diagnosisEvidence{Margins: rows, Floor: floor, Routed: routed, AssumedCost: assumed}
			if severity != model.ModelIssueNotice {
				_, err := input.repriceToFloor(name)
				evidence.CanReprice = err == nil
			}
			findings = append(findings, input.finding(model.ModelIssueKindMargin, diagnosisMargin, severity, name, channel.Id, fmt.Sprintf("%.1f", lowest*100), evidence))
			if assumed {
				// Every line reads the same without costs.
				break
			}
		}
	}
	return findings
}

// assumedCost reports a model with no supply price on record: it counts as
// charged its supplier price before the group ratio, as its logs count it.
func (input *diagnosisInput) assumedCost(name string) bool {
	_, marked := model.GetOnboardingSupplyPrice(name)
	return len(input.Costs[name]) == 0 && !marked
}

// usageExampleFacts are the quantities of the model's first usage example.
func usageExampleFacts(name string) map[string]any {
	if plugin, ok := jsplugin.DefaultRegistry.Generation().GetByModel(name); ok {
		if _, examples := plugin.Meta.UsageForModel(name); len(examples) > 0 {
			return examples[0].Facts
		}
	}
	return nil
}

func (input *diagnosisInput) soldThisWeek(name string) bool {
	for _, hours := range input.Week[name] {
		if slices.ContainsFunc(hours, func(hour model.RouteLineHour) bool { return hour.Successes > 0 }) {
			return true
		}
	}
	return false
}

// diagnoseRoutes finds models customers call that no line serves, and routes
// that cannot do their job.
func (input *diagnosisInput) diagnoseRoutes() []diagnosisFinding {
	findings := make([]diagnosisFinding, 0)
	for _, name := range slices.Sorted(maps.Keys(input.Refused)) {
		status, known := input.Statuses[name]
		// Unknown names are typos; an unavailable model refuses on purpose.
		if !known || status == model.ModelStatusUnavailable || len(input.activeLines(name)) > 0 {
			continue
		}
		evidence := diagnosisEvidence{Refused: len(input.Refused[name]), Lines: input.lineViews(name)}
		evidence.addFailures(input.Refused[name])
		findings = append(findings, input.finding(model.ModelIssueKindRoute, diagnosisNoLine, model.ModelIssueNotice, name, 0, "", evidence))
	}
	for _, name := range slices.Sorted(maps.Keys(input.Refusals)) {
		count := int(input.Refusals[name])
		if count == 0 {
			continue
		}
		severity := model.ModelIssueNotice
		if count >= diagnosisRefusalWarn {
			severity = model.ModelIssueWarning
		}
		floor, _ := input.marginFloor(name)
		findings = append(findings, input.finding(model.ModelIssueKindRoute, diagnosisMarginRefusal, severity, name, 0, "",
			diagnosisEvidence{Refused: count, Floor: floor, Lines: input.lineViews(name)}))
	}
	// Every model with competing lines is routed, by the default mode when no
	// route is stored for it.
	for _, name := range slices.Sorted(maps.Keys(competingRouteLines(input.Channels))) {
		active := input.activeLines(name)
		lines := input.lineViews(name)
		wanted := slices.DeleteFunc(slices.Clone(lines), func(line diagnosisLine) bool { return line.Paused })
		if len(active) == 1 && len(wanted) > 1 {
			findings = append(findings, input.finding(model.ModelIssueKindRoute, diagnosisSingleLine, model.ModelIssueNotice, name, active[0].Id, "", diagnosisEvidence{Lines: lines}))
		}
		if input.Routes[name].Mode == model.RouteModeCost && len(active) > 1 {
			for _, channel := range active {
				if _, priced := input.Costs[name][channel.Id]; !priced {
					findings = append(findings, input.finding(model.ModelIssueKindRoute, diagnosisNoCost, model.ModelIssueNotice, name, channel.Id, "", diagnosisEvidence{Lines: lines}))
				}
			}
		}
		if len(active) < 2 {
			continue
		}
		// The main line is the one that took most requests.
		main := slices.MaxFunc(active, func(a, b *model.Channel) int {
			return cmp.Compare(len(input.Attempts[diagnosisLineKey{name, a.Id}]), len(input.Attempts[diagnosisLineKey{name, b.Id}]))
		})
		mainMedian, timed := medianSeconds(input.Attempts[diagnosisLineKey{name, main.Id}])
		if timed < diagnosisMinTimed {
			continue
		}
		for _, backup := range active {
			median, timed := medianSeconds(input.Attempts[diagnosisLineKey{name, backup.Id}])
			if backup.Id != main.Id && timed >= diagnosisMinTimed && mainMedian >= median*diagnosisSlowTimes && mainMedian-median >= diagnosisSlowSeconds {
				findings = append(findings, input.finding(model.ModelIssueKindRoute, diagnosisSlowerMain, model.ModelIssueNotice, name, main.Id, "",
					diagnosisEvidence{MedianSeconds: mainMedian, UsualSeconds: median, Lines: lines}))
				break
			}
		}
	}
	return findings
}

// diagnosisErrorLogLimit bounds the error logs one check reads.
const diagnosisErrorLogLimit = 20000

// readDiagnosisInput gathers everything one check judges.
func readDiagnosisInput(now time.Time) (*diagnosisInput, error) {
	rules := *system_setting.GetModelDiagnosisSettings()
	input := &diagnosisInput{Now: now.Unix(), Rules: &rules, Routes: model.GetModelRoutes()}
	var err error
	if err = readDiagnosisAttempts(input); err != nil {
		return nil, err
	}
	if input.Week, _, err = model.RouteLineHours(24 * model.RouteLineStatRetentionDays); err != nil {
		return nil, err
	}
	if _, input.Refusals, err = model.RouteLineHours(24); err != nil {
		return nil, err
	}
	if input.Statuses, err = model.GetModelStatuses(slices.Collect(maps.Keys(input.Refused))); err != nil {
		return nil, err
	}
	return input, input.readSupply()
}

// readSupply reads the channels, what the last price check found on each
// line, and the supply cost of each line.
func (input *diagnosisInput) readSupply() error {
	var err error
	if input.Channels, err = lineChannels(); err != nil {
		return err
	}
	priceChannels, err := upstreamPriceChannels()
	if err != nil {
		return err
	}
	rows := upstreamPriceChannelRows(priceChannels)
	input.Snapshots = readOnboardingOption[map[string]upstreamPriceSnapshot](onboardingPriceSnapshotOption)
	changes := make([]upstreamPriceChange, 0)
	for _, row := range rows {
		changes = append(changes, snapshotChanges(row, input.Snapshots[strconv.Itoa(row.ID)])...)
	}
	input.UpstreamLines = upstreamModelLines(rows, input.Snapshots, changes)
	input.Costs, _, input.Exprs = modelRouteCosts(rows, input.Snapshots)
	return nil
}

// diagnose runs every check.
func (input *diagnosisInput) diagnose() ([]diagnosisFinding, error) {
	upstream, err := input.diagnoseUpstream()
	if err != nil {
		return nil, err
	}
	return slices.Concat(input.diagnoseLines(), upstream, input.diagnoseMargins(), input.diagnoseCardMargins(), input.diagnoseRoutes(), input.diagnoseCustomerErrors()), nil
}
