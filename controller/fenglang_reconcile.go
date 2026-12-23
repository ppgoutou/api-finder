package controller

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/system_setting"
)

// Fenglang reconciliation compares the orders fenglang lists for our keys with
// the tasks we saved. An order without a task is one we may pay for while no
// customer can see it: a submission lost between the two systems. The account
// also holds the orders of other projects' keys and the list does not name the
// key, so an order counts only when one of our submissions got no order ID back
// around the time it was placed.

const (
	fenglangReconcileListLimit  = 200
	fenglangReconcileMaxListed  = 20
	fenglangReconcileErrorEvery = 6 * time.Hour
	// fenglangReconcileMaxCatchUp bounds how far back a run reaches for hours
	// that earlier failed runs left unchecked.
	fenglangReconcileMaxCatchUp = 12 * time.Hour
	// fenglangLostSubmissionMargin allows for clock differences between the
	// two systems when an order is compared with a submission of ours.
	fenglangLostSubmissionMargin = 2 * time.Minute
	// fenglangModelSuffix ends the public names of models only fenglang serves.
	fenglangModelSuffix = "-YH"
)

// fenglangModelAliases are the fenglang ids of public names that neither carry
// the id nor are declared in the plugin's meta.upstreamModels.
var fenglangModelAliases = map[string]string{"happywan-YH": "wan4"}

// fenglangOrder is one row of fenglang's GET /tasks, read field by field
// because the list shape is not documented.
type fenglangOrder struct {
	ID       string
	Status   string
	Model    string
	KeyName  string
	Created  time.Time
	Refunded bool
}

func (o fenglangOrder) failed() bool {
	status := strings.ToLower(o.Status)
	return o.Refunded || status == "failed" || status == "cancelled" || status == "canceled"
}

func anyString(item map[string]any, names ...string) string {
	for _, name := range names {
		switch value := item[name].(type) {
		case string:
			if trimmed := strings.TrimSpace(value); trimmed != "" {
				return trimmed
			}
		case float64:
			return strconv.FormatFloat(value, 'f', -1, 64)
		case map[string]any:
			if nested := anyString(value, "name"); nested != "" {
				return nested
			}
		}
	}
	return ""
}

func anyTime(item map[string]any, names ...string) (time.Time, bool) {
	for _, name := range names {
		switch value := item[name].(type) {
		case float64:
			if value <= 0 {
				continue
			}
			if value > 1e12 {
				return time.UnixMilli(int64(value)), true
			}
			return time.Unix(int64(value), 0), true
		case string:
			if parsed, err := time.Parse(time.RFC3339, strings.TrimSpace(value)); err == nil {
				return parsed, true
			}
			if parsed, err := time.ParseInLocation("2006-01-02 15:04:05", strings.TrimSpace(value), time.Local); err == nil {
				return parsed, true
			}
			if number, err := strconv.ParseFloat(strings.TrimSpace(value), 64); err == nil && number > 0 {
				if number > 1e12 {
					return time.UnixMilli(int64(number)), true
				}
				return time.Unix(int64(number), 0), true
			}
		}
	}
	return time.Time{}, false
}

// parseFenglangOrders reads the order list out of a GET /tasks answer.
func parseFenglangOrders(body map[string]any) ([]fenglangOrder, error) {
	var rows []any
	for _, name := range []string{"tasks", "items", "list", "data"} {
		switch value := body[name].(type) {
		case []any:
			rows = value
		case map[string]any:
			for _, inner := range []string{"tasks", "items", "list"} {
				if list, ok := value[inner].([]any); ok {
					rows = list
					break
				}
			}
		}
		if rows != nil {
			break
		}
	}
	if rows == nil {
		keys := make([]string, 0, len(body))
		for key := range body {
			keys = append(keys, key)
		}
		sort.Strings(keys)
		return nil, fmt.Errorf("fenglang task list has no task array (fields: %s)", strings.Join(keys, ", "))
	}
	orders := make([]fenglangOrder, 0, len(rows))
	for _, row := range rows {
		item, ok := row.(map[string]any)
		if !ok {
			continue
		}
		order := fenglangOrder{
			ID:      anyString(item, "id", "taskId", "task_id"),
			Status:  anyString(item, "status", "state"),
			Model:   anyString(item, "model", "modelName", "model_name"),
			KeyName: anyString(item, "keyName", "key_name", "apiKeyName", "api_key_name", "apiKey", "key"),
		}
		refunded, _ := item["refunded"].(bool)
		order.Refunded = refunded
		created, ok := anyTime(item, "createdAt", "created_at", "created", "createTime", "create_time", "submittedAt", "submitted_at")
		if order.ID == "" || !ok {
			return nil, fmt.Errorf("fenglang task list row without id or creation time (fields: %s)", strings.Join(mapKeys(item), ", "))
		}
		order.Created = created
		orders = append(orders, order)
	}
	return orders, nil
}

func mapKeys(item map[string]any) []string {
	keys := make([]string, 0, len(item))
	for key := range item {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	return keys
}

// fenglangKeyName is the name /me gives the key the request used, or "" when
// the answer does not say.
func fenglangKeyName(me map[string]any) string {
	for _, name := range []string{"key", "apiKey", "api_key"} {
		if nested, ok := me[name].(map[string]any); ok {
			if value := anyString(nested, "name"); value != "" {
				return value
			}
		}
	}
	return anyString(me, "keyName", "key_name", "apiKeyName")
}

type fenglangReconcileChannel struct {
	ID      int
	BaseURL string
	Key     string
}

func fenglangReconcileChannels() ([]fenglangReconcileChannel, []int, error) {
	channels, err := upstreamPriceChannels()
	if err != nil {
		return nil, nil, err
	}
	var result []fenglangReconcileChannel
	var ids []int
	for _, channel := range channels {
		var binding dto.ChannelSettings
		if channel.Setting != nil && *channel.Setting != "" {
			_ = common.UnmarshalJsonStr(*channel.Setting, &binding)
		}
		if binding.TaskPluginKey != fenglangPluginKey {
			continue
		}
		ids = append(ids, channel.Id)
		full, err := model.GetChannelById(channel.Id, true)
		if err != nil {
			return nil, nil, err
		}
		keys := full.GetKeys()
		if len(keys) == 0 || strings.TrimSpace(keys[0]) == "" {
			continue
		}
		result = append(result, fenglangReconcileChannel{ID: channel.Id, BaseURL: channel.GetBaseURL(), Key: strings.TrimSpace(keys[0])})
	}
	return result, ids, nil
}

// lostFenglangSubmission is one of our submissions that ended without an order
// ID although fenglang may have taken the order between From and To.
type lostFenglangSubmission struct {
	Model string // fenglang's id; empty when the record names no model
	From  time.Time
	To    time.Time
}

func (s lostFenglangSubmission) mayHavePlaced(order fenglangOrder) bool {
	if s.Model != "" && !strings.EqualFold(s.Model, order.Model) {
		return false
	}
	return !order.Created.Before(s.From.Add(-fenglangLostSubmissionMargin)) &&
		!order.Created.After(s.To.Add(fenglangLostSubmissionMargin))
}

// fenglangOrderModel is the fenglang id a public model name is ordered under.
func fenglangOrderModel(name string) string {
	name = strings.TrimSpace(name)
	if plugin, ok := jsplugin.DefaultRegistry.Get(fenglangPluginKey); ok {
		if upstream := plugin.Meta.UpstreamModels[name]; upstream != "" {
			return upstream
		}
	}
	if upstream := fenglangModelAliases[name]; upstream != "" {
		return upstream
	}
	return strings.TrimSuffix(name, fenglangModelSuffix)
}

// fenglangSubmissions returns the upstream IDs of our tasks on channels and the
// submissions that got none, for orders created in [from, to).
func fenglangSubmissions(channelIDs []int, from, to time.Time) (map[string]bool, []lostFenglangSubmission, error) {
	known := map[string]bool{}
	if len(channelIDs) == 0 {
		return known, nil, nil
	}
	var tasks []*model.Task
	// Allow for clock differences and submissions that started earlier.
	err := model.DB.Select("id", "task_id", "submit_time", "finish_time", "properties", "private_data").
		Where("channel_id IN ? AND submit_time >= ?", channelIDs, from.Add(-2*time.Hour).Unix()).
		Find(&tasks).Error
	if err != nil {
		return nil, nil, err
	}
	submitBound := int64(max(constant.TaskSubmitTimeoutSeconds, 600))
	var lost []lostFenglangSubmission
	for _, task := range tasks {
		known[task.GetUpstreamTaskID()] = true
		if task.PrivateData.UpstreamTaskID != "" {
			continue
		}
		end := task.SubmitTime + submitBound
		if task.FinishTime > 0 {
			end = min(end, task.FinishTime)
		}
		lost = append(lost, lostFenglangSubmission{
			Model: fenglangOrderModel(task.Properties.OriginModelName),
			From:  time.Unix(task.SubmitTime, 0),
			To:    time.Unix(end, 0),
		})
	}
	logs, err := model.GetChannelErrorLogs(channelIDs, from.Add(-fenglangLostSubmissionMargin).Unix(),
		to.Add(time.Duration(submitBound)*time.Second+fenglangLostSubmissionMargin).Unix())
	if err != nil {
		return nil, nil, err
	}
	for _, log := range logs {
		var other struct {
			StatusCode int `json:"status_code"`
		}
		_ = common.UnmarshalJsonStr(log.Other, &other)
		// A 4xx answer is a refusal: no order was placed. Only a timeout
		// leaves that open.
		if other.StatusCode >= 400 && other.StatusCode < 500 && other.StatusCode != http.StatusRequestTimeout {
			continue
		}
		lost = append(lost, lostFenglangSubmission{
			Model: fenglangOrderModel(log.ModelName),
			From:  time.Unix(log.CreatedAt-int64(log.UseTime), 0),
			To:    time.Unix(log.CreatedAt, 0),
		})
	}
	return known, lost, nil
}

type fenglangReconcileResult struct {
	Channels  int    `json:"channels"`
	Listed    int    `json:"listed"`
	InWindow  int    `json:"in_window"`
	Orphans   int    `json:"orphans"`
	Refunded  int    `json:"refunded_orphans"`
	OtherKeys int    `json:"other_keys"`
	Truncated bool   `json:"truncated"`
	From      int64  `json:"from"`
	To        int64  `json:"to"`
	Alert     string `json:"alert,omitempty"`
}

// reconcileFenglang checks the orders created in [from, to).
func reconcileFenglang(ctx context.Context, from, to time.Time) (fenglangReconcileResult, error) {
	result := fenglangReconcileResult{From: from.Unix(), To: to.Unix()}
	channels, channelIDs, err := fenglangReconcileChannels()
	if err != nil {
		return result, err
	}
	result.Channels = len(channels)
	known, lost, err := fenglangSubmissions(channelIDs, from, to)
	if err != nil {
		return result, err
	}
	seen := map[string]bool{}
	var orphans []fenglangOrder
	for _, channel := range channels {
		keyName := ""
		var me map[string]any
		if err := getFenglang(ctx, channel.BaseURL, "/me", channel.Key, &me); err == nil {
			keyName = fenglangKeyName(me)
		}
		var body map[string]any
		if err := getFenglang(ctx, channel.BaseURL, "/tasks?limit="+strconv.Itoa(fenglangReconcileListLimit), channel.Key, &body); err != nil {
			return result, fmt.Errorf("channel %d: %w", channel.ID, err)
		}
		orders, err := parseFenglangOrders(body)
		if err != nil {
			return result, fmt.Errorf("channel %d: %w", channel.ID, err)
		}
		result.Listed += len(orders)
		if len(orders) >= fenglangReconcileListLimit {
			oldest := orders[0].Created
			for _, order := range orders {
				if order.Created.Before(oldest) {
					oldest = order.Created
				}
			}
			if oldest.After(from) {
				result.Truncated = true
			}
		}
		for _, order := range orders {
			if order.Created.Before(from) || !order.Created.Before(to) || seen[order.ID] {
				continue
			}
			// The account lists every key's orders; keep this key's when the
			// rows say which key placed them.
			if keyName != "" && order.KeyName != "" && order.KeyName != keyName {
				continue
			}
			seen[order.ID] = true
			if known[order.ID] {
				result.InWindow++
				continue
			}
			// Without error logs most lost submissions leave no trace, so
			// every order without a task is reported.
			ours := keyName != "" && order.KeyName == keyName || !constant.ErrorLogEnabled ||
				slices.ContainsFunc(lost, func(s lostFenglangSubmission) bool { return s.mayHavePlaced(order) })
			if !ours {
				result.OtherKeys++
				continue
			}
			result.InWindow++
			orphans = append(orphans, order)
		}
	}
	result.Orphans = len(orphans)
	for _, order := range orphans {
		if order.failed() {
			result.Refunded++
		}
	}
	if result.Orphans > result.Refunded {
		result.Alert = fenglangReconcileText(result, orphans)
	}
	return result, nil
}

func fenglangReconcileText(result fenglangReconcileResult, orphans []fenglangOrder) string {
	sort.Slice(orphans, func(i, j int) bool { return orphans[i].Created.Before(orphans[j].Created) })
	location := time.FixedZone("CST", 8*3600)
	from := time.Unix(result.From, 0).In(location)
	to := time.Unix(result.To, 0).In(location)
	toText := to.Format("15:04")
	if from.Format("01-02") != to.Format("01-02") {
		toText = to.Format("01-02 15:04")
	}
	lines := []string{
		fmt.Sprintf("🔴 要处理：妖火对账发现 %d 单在妖火有、我们这边没有任务", result.Orphans-result.Refunded),
		"→ 到妖火后台核对这些单是不是本站密钥下的；是本站的、没给客户出结果的，找妖火退款",
		fmt.Sprintf("时间段：%s – %s（北京时间）", from.Format("01-02 15:04"), toText),
		fmt.Sprintf("妖火该时段 %d 单，其中 %d 单无对应任务（%d 单已失败退款，不计）", result.InWindow, result.Orphans, result.Refunded),
	}
	listed := 0
	for _, order := range orphans {
		if order.failed() {
			continue
		}
		if listed == fenglangReconcileMaxListed {
			lines = append(lines, "……")
			break
		}
		listed++
		line := fmt.Sprintf("· %s %s %s %s", order.Created.In(location).Format("01-02 15:04"), order.ID, order.Model, order.Status)
		if order.KeyName != "" {
			line += " 密钥:" + order.KeyName
		}
		lines = append(lines, strings.TrimSpace(line))
	}
	if result.OtherKeys > 0 {
		lines = append(lines, fmt.Sprintf("另有 %d 单对不上我们任何一次提交，按其他密钥的单处理，没有列出", result.OtherKeys))
	}
	if result.Truncated {
		lines = append(lines, fmt.Sprintf("注意：妖火列表只取了最近 %d 单，这个时段可能没查全", fenglangReconcileListLimit))
	}
	lines = append(lines, "处理：到妖火后台核对这些单，已完成的把成片交给对应客户或找妖火退款")
	return strings.Join(lines, "\n")
}

// fenglangReconcileHandler checks, every hour, the hour that ended an hour ago,
// so every submission has had time to save its task, plus any earlier hours a
// failed run left unchecked.
type fenglangReconcileHandler struct{}

var fenglangReconcileErrors struct {
	mu   sync.Mutex
	last time.Time
}

func (fenglangReconcileHandler) Type() string { return model.SystemTaskTypeFenglangReconcile }

func (fenglangReconcileHandler) Enabled() bool {
	return system_setting.GetTaskSubmitGuardSettings().ReconcileEnabled &&
		strings.TrimSpace(system_setting.GetBalanceAlertSettings().FeishuWebhookURL) != ""
}

func (fenglangReconcileHandler) Interval() time.Duration { return time.Hour }

func (fenglangReconcileHandler) NewPayload() any { return nil }

// fenglangReconcileWindow is the hour that ended an hour ago, reaching back to
// checkedUntil (the end of the last successful check, 0 when unknown) so hours
// left by failed runs are checked too, at most fenglangReconcileMaxCatchUp.
func fenglangReconcileWindow(now time.Time, checkedUntil int64) (time.Time, time.Time) {
	to := now.Truncate(time.Hour).Add(-time.Hour)
	from := to.Add(-time.Hour)
	if checkedUntil > 0 && checkedUntil < from.Unix() {
		from = time.Unix(checkedUntil, 0).In(now.Location())
		if earliest := to.Add(-fenglangReconcileMaxCatchUp); from.Before(earliest) {
			from = earliest
		}
	}
	return from, to
}

// fenglangReconcileCheckedUntil is the end of the latest window a recent run
// checked successfully, or 0 when there is none.
func fenglangReconcileCheckedUntil(now time.Time) int64 {
	since := now.Add(-fenglangReconcileMaxCatchUp - 2*time.Hour).Unix()
	results, err := model.GetSystemTaskResultsSince(model.SystemTaskTypeFenglangReconcile, since)
	if err != nil {
		common.SysLog(common.LogText("failed to read fenglang reconcile history: %s", err.Error()))
		return 0
	}
	var checkedUntil int64
	for _, raw := range results {
		var result fenglangReconcileResult
		if common.UnmarshalJsonStr(raw, &result) == nil {
			checkedUntil = max(checkedUntil, result.To)
		}
	}
	return checkedUntil
}

func (fenglangReconcileHandler) Run(ctx context.Context, task *model.SystemTask, runnerID string) {
	now := time.Now()
	from, to := fenglangReconcileWindow(now, fenglangReconcileCheckedUntil(now))
	result, err := reconcileFenglang(ctx, from, to)
	bot := system_setting.GetBalanceAlertSettings()
	if err != nil {
		fenglangReconcileErrors.mu.Lock()
		notify := time.Since(fenglangReconcileErrors.last) >= fenglangReconcileErrorEvery
		if notify {
			fenglangReconcileErrors.last = time.Now()
		}
		fenglangReconcileErrors.mu.Unlock()
		if notify {
			text := fmt.Sprintf("🟠 要检查：妖火对账没能完成\n→ 看下面的错误，必要时手动对账\n错误：%s", truncateAlertText(err.Error(), 300))
			if sendErr := service.SendFeishuText(bot.FeishuWebhookURL, bot.FeishuSignSecret, text); sendErr != nil {
				common.SysLog(common.LogText("failed to send fenglang reconcile error: %s", sendErr.Error()))
			}
		}
		finishSystemTaskHandler(task, runnerID, model.SystemTaskStatusFailed, result, err)
		return
	}
	if result.Alert != "" {
		if sendErr := service.SendFeishuText(bot.FeishuWebhookURL, bot.FeishuSignSecret, result.Alert); sendErr != nil {
			finishSystemTaskHandler(task, runnerID, model.SystemTaskStatusFailed, result, sendErr)
			return
		}
	}
	finishSystemTaskHandler(task, runnerID, model.SystemTaskStatusSucceeded, result, nil)
}
