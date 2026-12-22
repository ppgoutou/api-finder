package model

import (
	"context"
	"regexp"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

// Statuses and kinds a user's call records can be narrowed to.
const (
	CallStatusRunning = "running"
	CallStatusSuccess = "success"
	CallStatusFailed  = "failed"

	CallKindVideo = "video"
	CallKindImage = "image"
	CallKindChat  = "chat"
)

// callTaskSubmitSlack is how long before its log a task may have been
// submitted: the log is written once the upstream accepted the task.
const callTaskSubmitSlack = 30 * 60

const callExportBatch = 500

// CallFilter narrows a user's call records.
type CallFilter struct {
	Status    string
	Kind      string
	ModelName string
	TokenName string
	// Studio keeps only calls made on the site's own pages, without an API key.
	Studio bool
	// ID is a task ID or a request ID.
	ID             string
	StartTimestamp int64
	EndTimestamp   int64
}

// CallRecord is one request a user made: the log of its charge or of its
// failure, with the task it started, if any.
type CallRecord struct {
	*Log
	CallKind string
	Task     *Task
}

// CallSummary counts a user's call records by status and lists what the
// period's records can be narrowed to.
type CallSummary struct {
	Total   int64    `json:"total"`
	Running int64    `json:"running"`
	Success int64    `json:"success"`
	Failed  int64    `json:"failed"`
	Models  []string `json:"models"`
	Tokens  []string `json:"tokens"`
	Studio  bool     `json:"studio"`
}

const callOther = "COALESCE(logs.other, '')"

// The kind is matched in the stored text, so records written before this list
// existed are covered. callKind applies the same rules to a loaded log.
const (
	callIsImage = "(" + callOther + ` LIKE '%"image_count":%' OR ` + callOther + ` LIKE '%/images/%'` +
		" OR logs.content LIKE '%text_to_image%' OR logs.content LIKE '%image_to_image%')"
	callIsVideo = "(" + callOther + ` LIKE '%"is_task":true%' OR ` + callOther + ` LIKE '%"request_path":"%video%')`
)

func callKind(log *Log, task *Task) string {
	if task != nil {
		for _, action := range imageTaskActions {
			if task.Action == action {
				return CallKindImage
			}
		}
		return CallKindVideo
	}
	values := parseLogOtherValues(log.Other)
	path, _ := values["request_path"].(string)
	_, hasImageCount := values["image_count"]
	isTask, _ := values["is_task"].(bool)
	switch {
	case hasImageCount || strings.Contains(path, "/images/") ||
		strings.Contains(log.Content, "text_to_image") || strings.Contains(log.Content, "image_to_image"):
		return CallKindImage
	case isTask || strings.Contains(path, "video"):
		return CallKindVideo
	default:
		return CallKindChat
	}
}

var callIDPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{1,191}$`)

// callTaskRequestIDs lists the submit request IDs of the user's tasks in any of
// statuses. A log carries that ID, so it can be matched to its task even when
// the logs live in another database.
func callTaskRequestIDs(userId int, filter CallFilter, where func(*gorm.DB) *gorm.DB) ([]string, error) {
	query := where(DB.Model(&Task{}).Select("id, private_data").Where("user_id = ?", userId))
	if filter.StartTimestamp != 0 {
		query = query.Where("submit_time >= ?", filter.StartTimestamp-callTaskSubmitSlack)
	}
	if filter.EndTimestamp != 0 {
		query = query.Where("submit_time <= ?", filter.EndTimestamp)
	}
	var tasks []*Task
	if err := query.Order("id desc").Limit(logSearchCountLimit).Find(&tasks).Error; err != nil {
		return nil, err
	}
	ids := make([]string, 0, len(tasks))
	for _, task := range tasks {
		if execution := task.PrivateData.Execution; execution != nil && execution.RequestID != "" {
			ids = append(ids, execution.RequestID)
		}
	}
	return ids, nil
}

type callTasks struct {
	running []string
	failed  []string
}

func loadCallTasks(userId int, filter CallFilter) (callTasks, error) {
	var tasks callTasks
	var err error
	tasks.failed, err = callTaskRequestIDs(userId, filter, func(tx *gorm.DB) *gorm.DB {
		return tx.Where("status = ?", TaskStatusFailure)
	})
	if err != nil {
		return tasks, err
	}
	tasks.running, err = callTaskRequestIDs(userId, filter, func(tx *gorm.DB) *gorm.DB {
		return tx.Where("status NOT IN ?", []TaskStatus{TaskStatusFailure, TaskStatusSuccess})
	})
	return tasks, err
}

// callLogs selects the logs that stand for one call each: the charge of a
// request or the failure it was answered with. Charges settled later and
// violation fees belong to a call that is already listed.
func callLogs(ctx context.Context, userId int, filter CallFilter) *gorm.DB {
	tx := excludeRetriedAttemptErrors(LOG_DB.WithContext(ctx).Model(&Log{}).
		Where("logs.user_id = ? AND logs.type IN ?", userId, []int{LogTypeConsume, LogTypeError})).
		Where(callOther + ` NOT LIKE '%"pre_consumed_quota":%' AND ` + callOther + ` NOT LIKE '%"violation_fee":true%'`)
	if filter.StartTimestamp != 0 {
		tx = tx.Where("logs.created_at >= ?", filter.StartTimestamp)
	}
	if filter.EndTimestamp != 0 {
		tx = tx.Where("logs.created_at <= ?", filter.EndTimestamp)
	}
	switch filter.Kind {
	case CallKindImage:
		tx = tx.Where(callIsImage)
	case CallKindVideo:
		tx = tx.Where("NOT " + callIsImage + " AND " + callIsVideo)
	case CallKindChat:
		tx = tx.Where("NOT " + callIsImage + " AND NOT " + callIsVideo)
	}
	if filter.ModelName != "" {
		tx = tx.Where("logs.model_name = ?", filter.ModelName)
	}
	if filter.Studio {
		tx = tx.Where("logs.token_id = 0")
	} else if filter.TokenName != "" {
		tx = tx.Where("logs.token_id <> 0 AND logs.token_name = ?", filter.TokenName)
	}
	if filter.ID != "" {
		if !callIDPattern.MatchString(filter.ID) {
			return tx.Where("1 = 0")
		}
		// An underscore in the pattern matches any character, which only
		// widens the text match to IDs that do not exist.
		tx = tx.Where("(logs.request_id = ? OR "+callOther+" LIKE ?)", filter.ID, `%"task_id":"`+filter.ID+`"%`)
	}
	return tx
}

func whereCallStatus(tx *gorm.DB, status string, tasks callTasks) *gorm.DB {
	switch status {
	case CallStatusRunning:
		if len(tasks.running) == 0 {
			return tx.Where("1 = 0")
		}
		return tx.Where("logs.type = ? AND logs.request_id IN ?", LogTypeConsume, tasks.running)
	case CallStatusFailed:
		if len(tasks.failed) == 0 {
			return tx.Where("logs.type = ?", LogTypeError)
		}
		return tx.Where("(logs.type = ? OR logs.request_id IN ?)", LogTypeError, tasks.failed)
	case CallStatusSuccess:
		tx = tx.Where("logs.type = ?", LogTypeConsume)
		if unfinished := append(append([]string{}, tasks.running...), tasks.failed...); len(unfinished) > 0 {
			tx = tx.Where("logs.request_id NOT IN ?", unfinished)
		}
	}
	return tx
}

func callOrder() string {
	if common.UsingLogDatabase(common.DatabaseTypeClickHouse) {
		return clickHouseLogOrder("logs.")
	}
	return "logs.id desc"
}

func callQueryFailed(err error) error {
	common.SysError(common.LogText("failed to query call records: %s", err.Error()))
	return common.NewMessage("Failed to query logs")
}

// GetUserCalls lists a user's call records, newest first.
func GetUserCalls(ctx context.Context, userId int, filter CallFilter, startIdx int, num int) ([]*CallRecord, int64, error) {
	var tasks callTasks
	var err error
	if filter.Status != "" {
		if tasks, err = loadCallTasks(userId, filter); err != nil {
			return nil, 0, callQueryFailed(err)
		}
	}
	var total int64
	if err = whereCallStatus(callLogs(ctx, userId, filter), filter.Status, tasks).Count(&total).Error; err != nil {
		return nil, 0, callQueryFailed(err)
	}
	var logs []*Log
	err = whereCallStatus(callLogs(ctx, userId, filter), filter.Status, tasks).
		Order(callOrder()).Limit(num).Offset(startIdx).Find(&logs).Error
	if err != nil {
		return nil, 0, callQueryFailed(err)
	}
	records, err := callRecords(userId, logs)
	if err != nil {
		return nil, 0, callQueryFailed(err)
	}
	return records, total, nil
}

// StreamUserCalls calls fn with each of the user's call records matching
// filter, newest first, reading them in batches.
func StreamUserCalls(ctx context.Context, userId int, filter CallFilter, fn func(*CallRecord) error) error {
	var tasks callTasks
	var err error
	if filter.Status != "" {
		if tasks, err = loadCallTasks(userId, filter); err != nil {
			return err
		}
	}
	clickHouse := common.UsingLogDatabase(common.DatabaseTypeClickHouse)
	lastID := 0
	for read := 0; ; {
		query := whereCallStatus(callLogs(ctx, userId, filter), filter.Status, tasks).Order(callOrder()).Limit(callExportBatch)
		if clickHouse {
			// ClickHouse rows have no usable ID to continue from.
			query = query.Offset(read)
		} else if lastID != 0 {
			query = query.Where("logs.id < ?", lastID)
		}
		var logs []*Log
		if err := query.Find(&logs).Error; err != nil {
			return err
		}
		if len(logs) == 0 {
			return nil
		}
		read += len(logs)
		lastID = logs[len(logs)-1].Id
		records, err := callRecords(userId, logs)
		if err != nil {
			return err
		}
		for _, record := range records {
			if err := fn(record); err != nil {
				return err
			}
		}
		if len(logs) < callExportBatch {
			return nil
		}
	}
}

// GetUserCallSummary counts the calls matching filter by status, whatever
// status filter asks for. The filter choices cover the whole period.
func GetUserCallSummary(ctx context.Context, userId int, filter CallFilter) (CallSummary, error) {
	summary := CallSummary{Models: []string{}, Tokens: []string{}}
	tasks, err := loadCallTasks(userId, filter)
	if err != nil {
		return summary, callQueryFailed(err)
	}
	for _, count := range []struct {
		status string
		into   *int64
	}{
		{"", &summary.Total},
		{CallStatusRunning, &summary.Running},
		{CallStatusFailed, &summary.Failed},
	} {
		if err := whereCallStatus(callLogs(ctx, userId, filter), count.status, tasks).Count(count.into).Error; err != nil {
			return summary, callQueryFailed(err)
		}
	}
	summary.Success = summary.Total - summary.Running - summary.Failed

	period := CallFilter{StartTimestamp: filter.StartTimestamp, EndTimestamp: filter.EndTimestamp}
	if err := callLogs(ctx, userId, period).Where("logs.model_name <> ''").
		Distinct("logs.model_name").Order("logs.model_name").Pluck("logs.model_name", &summary.Models).Error; err != nil {
		return summary, callQueryFailed(err)
	}
	if err := callLogs(ctx, userId, period).Where("logs.token_id <> 0 AND logs.token_name <> ''").
		Distinct("logs.token_name").Order("logs.token_name").Pluck("logs.token_name", &summary.Tokens).Error; err != nil {
		return summary, callQueryFailed(err)
	}
	period.Studio = true
	var studio int64
	if err := callLogs(ctx, userId, period).Count(&studio).Error; err != nil {
		return summary, callQueryFailed(err)
	}
	summary.Studio = studio > 0
	return summary, nil
}

// callRecords pairs logs with the tasks they started and shapes the logs for
// their owner.
func callRecords(userId int, logs []*Log) ([]*CallRecord, error) {
	taskIDs := make(map[*Log]string)
	var ids []string
	for _, log := range logs {
		if log.Type != LogTypeConsume || !strings.Contains(log.Other, "task_id") {
			continue
		}
		if id, _ := parseLogOtherValues(log.Other)["task_id"].(string); id != "" {
			taskIDs[log] = id
			ids = append(ids, id)
		}
	}
	tasks := make(map[string]*Task, len(ids))
	if len(ids) > 0 {
		var rows []*Task
		err := DB.Where("user_id = ? AND task_id IN ?", userId, ids).
			Omit("channel_id", "data").Find(&rows).Error
		if err != nil {
			return nil, err
		}
		for _, task := range rows {
			tasks[task.TaskID] = task
		}
	}
	records := make([]*CallRecord, len(logs))
	for i, log := range logs {
		task := tasks[taskIDs[log]]
		kind := callKind(log, task)
		formatUserLog(log)
		log.Id = 0
		records[i] = &CallRecord{Log: log, CallKind: kind, Task: task}
	}
	return records, nil
}
