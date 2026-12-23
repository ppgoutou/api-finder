package model

import (
	"cmp"
	"slices"
	"strconv"
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/pkg/usererror"
)

// The live board shows the present moment to administrators and is polled
// every few seconds, so each reader here is a handful of grouped queries and
// never the business dashboard's full statistics.

const (
	// liveOverdueSeconds is how long a task may run before the board flags it.
	liveOverdueSeconds int64 = 5 * 60
	// liveTaskScanLimit bounds one read of unfinished or failed tasks.
	liveTaskScanLimit   = 5000
	liveHourSeconds     = int64(60 * 60)
	liveTrendHours      = 24
	liveModelNameChunk  = 500
	liveUnknownModelKey = ""
)

var liveUnfinishedStatuses = []string{TaskStatusInProgress, string(TaskStatusNotStart), TaskStatusSubmitted, TaskStatusQueued}

// LiveProgressCount is how many running tasks of a model report one progress.
type LiveProgressCount struct {
	Progress int   `json:"progress"`
	Count    int64 `json:"count"`
	// Overdue of them have run longer than five minutes.
	Overdue int64 `json:"overdue"`
}

// LiveTaskModel is one model's unfinished tasks.
type LiveTaskModel struct {
	ModelName string              `json:"model_name"`
	Queued    int64               `json:"queued"`
	Running   int64               `json:"running"`
	Overdue   int64               `json:"overdue"`
	Progress  []LiveProgressCount `json:"progress"`
}

// LiveTasks is the task state right now, plus today's finished counts.
type LiveTasks struct {
	Now                  int64 `json:"now"`
	Queued               int64 `json:"queued"`
	Running              int64 `json:"running"`
	Overdue              int64 `json:"overdue"`
	QueuedLongestSeconds int64 `json:"queued_longest_seconds"`
	// Success and Failure count the tasks created since the day began.
	Success int64           `json:"success"`
	Failure int64           `json:"failure"`
	Models  []LiveTaskModel `json:"models"`
	// Hours are the last 24 hours, oldest first, by the hour a task was created.
	Hours []LiveTaskHour `json:"hours"`
}

// LiveTaskHour is the results of the tasks created in the hour that starts
// at Start.
type LiveTaskHour struct {
	Start   int64 `json:"start"`
	Success int64 `json:"success"`
	Failure int64 `json:"failure"`
}

// liveTaskModelNames remembers each unfinished task's model. The name sits in
// the properties JSON beside the prompt, so it is read once per task rather
// than on every poll.
var liveTaskModelNames = struct {
	sync.Mutex
	byId map[int64]string
}{byId: map[int64]string{}}

// GetLiveTasks reads the unfinished tasks and the results of the tasks
// created since dayStart.
func GetLiveTasks(now, dayStart int64) (*LiveTasks, error) {
	var unfinished []struct {
		Id        int64
		Status    string
		Progress  string
		CreatedAt int64
	}
	err := DB.Model(&Task{}).
		Select("id, status, progress, created_at").
		Where("status IN ?", liveUnfinishedStatuses).
		Order("id DESC").
		Limit(liveTaskScanLimit).
		Scan(&unfinished).Error
	if err != nil {
		return nil, err
	}

	liveTaskModelNames.Lock()
	defer liveTaskModelNames.Unlock()
	names := make(map[int64]string, len(unfinished))
	var unknown []int64
	for _, task := range unfinished {
		name, ok := liveTaskModelNames.byId[task.Id]
		if !ok {
			unknown = append(unknown, task.Id)
			continue
		}
		names[task.Id] = name
	}
	for chunk := range slices.Chunk(unknown, liveModelNameChunk) {
		var rows []struct {
			Id         int64
			Properties Properties
		}
		if err = DB.Model(&Task{}).Select("id, properties").Where("id IN ?", chunk).Scan(&rows).Error; err != nil {
			return nil, err
		}
		for _, row := range rows {
			names[row.Id] = cmp.Or(row.Properties.OriginModelName, row.Properties.UpstreamModelName, liveUnknownModelKey)
		}
	}
	// Finished tasks leave the memory with this swap.
	liveTaskModelNames.byId = names

	result := &LiveTasks{Now: now, Models: []LiveTaskModel{}}
	byModel := make(map[string]*LiveTaskModel)
	progress := make(map[string]map[int]*LiveProgressCount)
	for _, task := range unfinished {
		name := names[task.Id]
		row, ok := byModel[name]
		if !ok {
			row = &LiveTaskModel{ModelName: name}
			byModel[name] = row
			progress[name] = make(map[int]*LiveProgressCount)
		}
		elapsed := max(now-task.CreatedAt, 0)
		if task.Status != TaskStatusInProgress {
			row.Queued++
			result.Queued++
			result.QueuedLongestSeconds = max(result.QueuedLongestSeconds, elapsed)
			continue
		}
		percent, _ := strconv.Atoi(strings.TrimSuffix(strings.TrimSpace(task.Progress), "%"))
		percent = min(max(percent, 0), 99)
		bucket, ok := progress[name][percent]
		if !ok {
			bucket = &LiveProgressCount{Progress: percent}
			progress[name][percent] = bucket
		}
		bucket.Count++
		row.Running++
		result.Running++
		if elapsed > liveOverdueSeconds {
			bucket.Overdue++
			row.Overdue++
			result.Overdue++
		}
	}
	for name, row := range byModel {
		row.Progress = make([]LiveProgressCount, 0, len(progress[name]))
		for _, bucket := range progress[name] {
			row.Progress = append(row.Progress, *bucket)
		}
		slices.SortFunc(row.Progress, func(a, b LiveProgressCount) int { return a.Progress - b.Progress })
		result.Models = append(result.Models, *row)
	}
	slices.SortFunc(result.Models, func(a, b LiveTaskModel) int {
		return cmp.Or(cmp.Compare(b.Queued+b.Running, a.Queued+a.Running), cmp.Compare(a.ModelName, b.ModelName))
	})

	var finished []struct {
		Status string
		Total  int64
	}
	err = DB.Model(&Task{}).
		Select("status, count(*) as total").
		Where("created_at >= ? AND created_at <= ? AND status IN ?", dayStart, now, []string{TaskStatusSuccess, TaskStatusFailure}).
		Group("status").
		Scan(&finished).Error
	if err != nil {
		return nil, err
	}
	for _, row := range finished {
		if row.Status == TaskStatusSuccess {
			result.Success = row.Total
		} else {
			result.Failure = row.Total
		}
	}

	firstHour := now - now%liveHourSeconds - (liveTrendHours-1)*liveHourSeconds
	var hourly []struct {
		HourStart int64
		Status    string
		Total     int64
	}
	err = DB.Model(&Task{}).
		Select("created_at - created_at % 3600 as hour_start, status, count(*) as total").
		Where("created_at >= ? AND created_at <= ? AND status IN ?", firstHour, now, []string{TaskStatusSuccess, TaskStatusFailure}).
		Group("created_at - created_at % 3600, status").
		Scan(&hourly).Error
	if err != nil {
		return nil, err
	}
	result.Hours = make([]LiveTaskHour, liveTrendHours)
	for i := range result.Hours {
		result.Hours[i].Start = firstHour + int64(i)*liveHourSeconds
	}
	for _, row := range hourly {
		index := (row.HourStart - firstHour) / liveHourSeconds
		if index < 0 || index >= liveTrendHours {
			continue
		}
		if row.Status == TaskStatusSuccess {
			result.Hours[index].Success = row.Total
		} else {
			result.Hours[index].Failure = row.Total
		}
	}
	return result, nil
}

// LiveUsageRow is the calls and net charge of one model or one channel.
type LiveUsageRow struct {
	Name      string `json:"name"`
	ChannelId int    `json:"channel_id,omitempty"`
	Count     int64  `json:"count"`
	Quota     int64  `json:"quota"`
}

// LiveHour is the calls billed in the hour that starts at Start.
type LiveHour struct {
	Start int64 `json:"start"`
	Count int64 `json:"count"`
}

// LiveUsage is what users were billed since the day began, net of refunds,
// and how busy the last minute and the last 24 hours were.
type LiveUsage struct {
	Now      int64          `json:"now"`
	Quota    int64          `json:"quota"`
	Count    int64          `json:"count"`
	Rpm      int64          `json:"rpm"`
	Tpm      int64          `json:"tpm"`
	Models   []LiveUsageRow `json:"models"`
	Channels []LiveUsageRow `json:"channels"`
	Hours    []LiveHour     `json:"hours"`
}

// GetLiveUsage reads the billing logs since dayStart. A refund lowers the
// charge of its model and channel and never their call count.
func GetLiveUsage(now, dayStart int64) (*LiveUsage, error) {
	var billed []struct {
		ModelName string
		ChannelId int
		Type      int
		Total     int64
		Quota     int64
	}
	err := LOG_DB.Table("logs").
		Select("model_name, channel_id, type, count(*) as total, coalesce(sum(quota), 0) as quota").
		Where("type IN ? AND created_at >= ? AND created_at <= ?", []int{LogTypeConsume, LogTypeRefund}, dayStart, now).
		Group("model_name, channel_id, type").
		Scan(&billed).Error
	if err != nil {
		return nil, err
	}
	result := &LiveUsage{Now: now}
	models := make(map[string]*LiveUsageRow)
	channels := make(map[int]*LiveUsageRow)
	for _, row := range billed {
		model, ok := models[row.ModelName]
		if !ok {
			model = &LiveUsageRow{Name: row.ModelName}
			models[row.ModelName] = model
		}
		channel, ok := channels[row.ChannelId]
		if !ok {
			channel = &LiveUsageRow{ChannelId: row.ChannelId}
			channels[row.ChannelId] = channel
		}
		if row.Type == LogTypeRefund {
			model.Quota -= row.Quota
			channel.Quota -= row.Quota
			result.Quota -= row.Quota
			continue
		}
		model.Quota += row.Quota
		model.Count += row.Total
		channel.Quota += row.Quota
		channel.Count += row.Total
		result.Quota += row.Quota
		result.Count += row.Total
	}
	result.Quota = max(result.Quota, 0)

	var named []struct {
		Id   int
		Name string
	}
	if len(channels) > 0 {
		ids := make([]int, 0, len(channels))
		for id := range channels {
			ids = append(ids, id)
		}
		if err = DB.Model(&Channel{}).Select("id, name").Where("id IN ?", ids).Scan(&named).Error; err != nil {
			return nil, err
		}
	}
	for _, channel := range named {
		channels[channel.Id].Name = channel.Name
	}
	byUsage := func(a, b LiveUsageRow) int {
		return cmp.Or(cmp.Compare(b.Count, a.Count), cmp.Compare(b.Quota, a.Quota), cmp.Compare(a.Name, b.Name), cmp.Compare(a.ChannelId, b.ChannelId))
	}
	result.Models = make([]LiveUsageRow, 0, len(models))
	for _, model := range models {
		model.Quota = max(model.Quota, 0)
		result.Models = append(result.Models, *model)
	}
	slices.SortFunc(result.Models, byUsage)
	result.Channels = make([]LiveUsageRow, 0, len(channels))
	for _, channel := range channels {
		// A refund alone, for a call billed on an earlier day, is not usage.
		if channel.Count == 0 {
			continue
		}
		channel.Quota = max(channel.Quota, 0)
		if channel.Name == "" {
			channel.Name = "#" + strconv.Itoa(channel.ChannelId)
		}
		result.Channels = append(result.Channels, *channel)
	}
	slices.SortFunc(result.Channels, byUsage)

	var minute struct {
		Rpm int64
		Tpm int64
	}
	err = LOG_DB.Table("logs").
		Select("count(*) as rpm, coalesce(sum(prompt_tokens), 0) + coalesce(sum(completion_tokens), 0) as tpm").
		Where("type = ? AND created_at > ? AND created_at <= ?", LogTypeConsume, now-60, now).
		Scan(&minute).Error
	if err != nil {
		return nil, err
	}
	result.Rpm, result.Tpm = minute.Rpm, minute.Tpm

	// Hours are cut with integer arithmetic, which every supported database
	// spells the same way, rather than with date functions.
	firstHour := now - now%liveHourSeconds - (liveTrendHours-1)*liveHourSeconds
	var hours []struct {
		HourStart int64
		Total     int64
	}
	err = LOG_DB.Table("logs").
		Select("created_at - created_at % 3600 as hour_start, count(*) as total").
		Where("type = ? AND created_at >= ? AND created_at <= ?", LogTypeConsume, firstHour, now).
		Group("created_at - created_at % 3600").
		Scan(&hours).Error
	if err != nil {
		return nil, err
	}
	result.Hours = make([]LiveHour, liveTrendHours)
	for i := range result.Hours {
		result.Hours[i].Start = firstHour + int64(i)*liveHourSeconds
	}
	for _, hour := range hours {
		index := (hour.HourStart - firstHour) / liveHourSeconds
		if index >= 0 && index < liveTrendHours {
			result.Hours[index].Count = hour.Total
		}
	}
	return result, nil
}

// LiveFailureGroup is the failed tasks of one alert category or one channel.
type LiveFailureGroup struct {
	// Category is one of usererror.AlertCategories; empty in a channel row.
	Category  string `json:"category,omitempty"`
	ChannelId int    `json:"channel_id,omitempty"`
	Name      string `json:"name,omitempty"`
	Count     int64  `json:"count"`
}

// LiveFailures sums up the tasks created since the day began that failed.
type LiveFailures struct {
	Total      int64              `json:"total"`
	Categories []LiveFailureGroup `json:"categories"`
	Channels   []LiveFailureGroup `json:"channels"`
}

// GetLiveFailures groups the failed tasks created since dayStart by the
// operator's alert category and by channel.
func GetLiveFailures(now, dayStart int64) (*LiveFailures, error) {
	var failed []struct {
		ChannelId  int
		FailReason string
		SubmitTime int64
		FinishTime int64
	}
	err := DB.Model(&Task{}).
		Select("channel_id, fail_reason, submit_time, finish_time").
		Where("created_at >= ? AND created_at <= ? AND status = ?", dayStart, now, TaskStatusFailure).
		Order("id DESC").
		Limit(liveTaskScanLimit).
		Scan(&failed).Error
	if err != nil {
		return nil, err
	}
	result := &LiveFailures{Total: int64(len(failed))}
	categories := make(map[string]int64)
	channels := make(map[int]int64)
	for _, task := range failed {
		categories[usererror.ClassifyTaskFailure(task.FailReason, task.FinishTime-task.SubmitTime).AlertCategory()]++
		channels[task.ChannelId]++
	}
	byCount := func(a, b LiveFailureGroup) int {
		return cmp.Or(cmp.Compare(b.Count, a.Count), cmp.Compare(a.Category, b.Category), cmp.Compare(a.ChannelId, b.ChannelId))
	}
	result.Categories = make([]LiveFailureGroup, 0, len(categories))
	for category, count := range categories {
		result.Categories = append(result.Categories, LiveFailureGroup{Category: category, Count: count})
	}
	slices.SortFunc(result.Categories, byCount)

	var named []struct {
		Id   int
		Name string
	}
	if len(channels) > 0 {
		ids := make([]int, 0, len(channels))
		for id := range channels {
			ids = append(ids, id)
		}
		if err = DB.Model(&Channel{}).Select("id, name").Where("id IN ?", ids).Scan(&named).Error; err != nil {
			return nil, err
		}
	}
	nameById := make(map[int]string, len(named))
	for _, channel := range named {
		nameById[channel.Id] = channel.Name
	}
	result.Channels = make([]LiveFailureGroup, 0, len(channels))
	for id, count := range channels {
		result.Channels = append(result.Channels, LiveFailureGroup{ChannelId: id, Name: cmp.Or(nameById[id], "#"+strconv.Itoa(id)), Count: count})
	}
	slices.SortFunc(result.Channels, byCount)
	return result, nil
}

// GetLiveUpstream is the business dashboard's upstream table alone, for every
// user: what each channel was billed and cost in the period, and its recent
// spending, from which a supplier wallet's days left are estimated.
func GetLiveUpstream(query OpsDashboardQuery) ([]OpsUpstream, error) {
	scope := opsScope{}
	result := &OpsDashboard{}
	refunds, err := opsRefundLogs(scope, query.Start, query.End)
	if err != nil {
		return nil, err
	}
	if err = opsLoadUpstream(scope, query, result, refunds); err != nil {
		return nil, err
	}
	if err = opsLoadTaskCosts(scope, query, result); err != nil {
		return nil, err
	}
	if err = opsLoadSupplyCosts(scope, query, result); err != nil {
		return nil, err
	}
	return result.Upstream, nil
}
