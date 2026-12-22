package model

import (
	"crypto/sha256"
	"encoding/hex"
	"strconv"

	"gorm.io/gorm"
)

// Severities of a model issue, from the one that hurts customers now to the
// one that is going away on its own.
const (
	ModelIssueCritical   = "critical"
	ModelIssueWarning    = "warning"
	ModelIssueNotice     = "notice"
	ModelIssueRecovering = "recovering"
)

// Statuses of a model issue.
const (
	ModelIssueOpen     = "open"
	ModelIssueIgnored  = "ignored"
	ModelIssueResolved = "resolved"
)

// Kinds of a model issue, the filters of the diagnosis page.
const (
	ModelIssueKindUnstable = "unstable"
	ModelIssueKindError    = "error"
	ModelIssueKindMargin   = "margin"
	ModelIssueKindUpstream = "upstream"
	ModelIssueKindRoute    = "route"
)

// ModelIssueTopicUnstable is the one topic that stays listed for a while
// after its last trigger, so a line that fails on and off is not reported as
// new each time.
const ModelIssueTopicUnstable = "unstable"

// modelIssueSettleSeconds is how long an unstable line must not trigger
// before its issue closes, and modelIssueKeepSeconds how long a closed issue
// is kept.
const (
	modelIssueSettleSeconds = 2 * 3600
	modelIssueKeepSeconds   = 30 * 86400
)

// ModelIssue is one problem the model diagnosis found on a model, or on one
// supplier line of it. The same problem keeps its row while it lasts.
type ModelIssue struct {
	Id int `json:"id" gorm:"primaryKey"`
	// IssueKey is the hash of what the issue is about: its topic, detail,
	// model and channel. A hash keeps names that differ only in case apart
	// on a case-insensitive database.
	IssueKey    string `json:"-" gorm:"type:varchar(64);uniqueIndex"`
	Kind        string `json:"kind" gorm:"type:varchar(32)"`
	Topic       string `json:"topic" gorm:"type:varchar(64)"`
	Detail      string `json:"detail" gorm:"type:varchar(128)"`
	ModelName   string `json:"model_name" gorm:"type:varchar(191)"`
	ChannelId   int    `json:"channel_id"`
	ChannelName string `json:"channel_name" gorm:"type:varchar(191)"`
	Severity    string `json:"severity" gorm:"type:varchar(16)"`
	// Evidence is the JSON of the figures the judgement rests on.
	Evidence string `json:"-" gorm:"type:text"`
	// Fingerprint changes when the figures change enough to show an issue
	// ignored "until the data changes" again.
	Fingerprint string `json:"-" gorm:"type:varchar(191)"`
	Status      string `json:"status" gorm:"type:varchar(16);index"`
	FirstSeenAt int64  `json:"first_seen_at" gorm:"bigint"`
	LastSeenAt  int64  `json:"last_seen_at" gorm:"bigint"`
	// IgnoredUntil ends a timed ignore; 0 waits for the fingerprint to
	// change. IgnoredSeverity is the severity it was ignored at.
	IgnoredUntil    int64  `json:"ignored_until" gorm:"bigint"`
	IgnoredSeverity string `json:"-" gorm:"type:varchar(16)"`
	IgnoredPrint    string `json:"-" gorm:"type:varchar(191)"`
	ResolvedAt      int64  `json:"resolved_at" gorm:"bigint"`
}

func (issue *ModelIssue) setKey() {
	sum := sha256.Sum256([]byte(issue.Topic + "\x00" + issue.Detail + "\x00" + issue.ModelName + "\x00" + strconv.Itoa(issue.ChannelId)))
	issue.IssueKey = hex.EncodeToString(sum[:])
}

// ModelIssueSeverityRank orders severities, the most urgent highest.
func ModelIssueSeverityRank(severity string) int {
	switch severity {
	case ModelIssueCritical:
		return 3
	case ModelIssueWarning:
		return 2
	case ModelIssueNotice:
		return 1
	}
	return 0
}

// stillIgnored reports whether an ignored issue stays hidden with what a new
// check found: it shows again when its time is up, when it got more urgent,
// or, ignored until the data changes, when the data changed.
func (issue *ModelIssue) stillIgnored(found ModelIssue, now int64) bool {
	if ModelIssueSeverityRank(found.Severity) > ModelIssueSeverityRank(issue.IgnoredSeverity) {
		return false
	}
	if issue.IgnoredUntil > 0 {
		return now < issue.IgnoredUntil
	}
	return found.Fingerprint == issue.IgnoredPrint
}

// SaveModelIssues stores what one full check found: new problems open, known
// ones are updated, and those not found any more are resolved. active tells
// whether a line still takes the model's requests: only then does an unstable
// line stay listed for a while, as one paused or taken down is handled.
func SaveModelIssues(found []ModelIssue, now int64, active func(modelName string, channelID int) bool) error {
	return DB.Transaction(func(tx *gorm.DB) error {
		var stored []ModelIssue
		if err := lockForUpdate(tx).Find(&stored).Error; err != nil {
			return err
		}
		byKey := make(map[string]*ModelIssue, len(stored))
		for i := range stored {
			byKey[stored[i].IssueKey] = &stored[i]
		}
		seen := make(map[string]bool, len(found))
		for _, issue := range found {
			issue.setKey()
			if seen[issue.IssueKey] {
				continue
			}
			seen[issue.IssueKey] = true
			issue.Status, issue.FirstSeenAt, issue.LastSeenAt = ModelIssueOpen, now, now
			if known := byKey[issue.IssueKey]; known != nil {
				issue.Id = known.Id
				if known.Status != ModelIssueResolved {
					issue.FirstSeenAt = known.FirstSeenAt
				}
				if known.Status == ModelIssueIgnored && known.stillIgnored(issue, now) {
					issue.Status = ModelIssueIgnored
					issue.IgnoredUntil, issue.IgnoredSeverity, issue.IgnoredPrint = known.IgnoredUntil, known.IgnoredSeverity, known.IgnoredPrint
				}
			}
			if err := tx.Save(&issue).Error; err != nil {
				return err
			}
		}
		for i := range stored {
			issue := &stored[i]
			if seen[issue.IssueKey] || issue.Status == ModelIssueResolved {
				continue
			}
			changes := map[string]any{"status": ModelIssueResolved, "resolved_at": now}
			if issue.Topic == ModelIssueTopicUnstable && now-issue.LastSeenAt < modelIssueSettleSeconds && active(issue.ModelName, issue.ChannelId) {
				changes = map[string]any{"severity": ModelIssueRecovering}
			}
			if err := tx.Model(&ModelIssue{}).Where("id = ?", issue.Id).Updates(changes).Error; err != nil {
				return err
			}
		}
		return tx.Where("status = ? AND resolved_at < ?", ModelIssueResolved, now-modelIssueKeepSeconds).Delete(&ModelIssue{}).Error
	})
}

// GetModelIssues lists the issues not resolved yet.
func GetModelIssues() ([]ModelIssue, error) {
	issues := make([]ModelIssue, 0)
	err := DB.Where("status <> ?", ModelIssueResolved).Order("id").Find(&issues).Error
	return issues, err
}

func GetModelIssue(id int) (*ModelIssue, error) {
	var issue ModelIssue
	if err := DB.First(&issue, id).Error; err != nil {
		return nil, err
	}
	return &issue, nil
}

// IgnoreModelIssue hides an open issue until the given time, or with 0 until
// its data changes.
func IgnoreModelIssue(issue *ModelIssue, until int64) error {
	return DB.Model(&ModelIssue{}).Where("id = ? AND status <> ?", issue.Id, ModelIssueResolved).Updates(map[string]any{
		"status": ModelIssueIgnored, "ignored_until": until,
		"ignored_severity": issue.Severity, "ignored_print": issue.Fingerprint,
	}).Error
}

// ReopenModelIssue shows an ignored issue again.
func ReopenModelIssue(id int) error {
	return DB.Model(&ModelIssue{}).Where("id = ? AND status = ?", id, ModelIssueIgnored).
		Updates(map[string]any{"status": ModelIssueOpen, "ignored_until": 0}).Error
}

// GetTasksFinishedBetween lists the ended tasks of a window with the fields
// that tell how their line did, oldest first.
func GetTasksFinishedBetween(from, until int64) ([]*Task, error) {
	var tasks []*Task
	// Some plugins report times in milliseconds; those rows are read by
	// their creation time and left to the caller to place.
	err := DB.Select("id", "task_id", "user_id", "channel_id", "status", "fail_reason", "submit_time", "finish_time", "properties", "private_data").
		Where("status IN ?", []TaskStatus{TaskStatusSuccess, TaskStatusFailure}).
		Where("(finish_time >= ? AND finish_time <= ?) OR (finish_time > ? AND created_at >= ?)", from, until, int64(100_000_000_000), from-86400).
		Order("finish_time asc").Find(&tasks).Error
	return tasks, err
}

// GetSyncConsumeLogsSince lists the requests answered at once, not through a
// task, since the given time: only the fields that tell which line served.
func GetSyncConsumeLogsSince(since int64) ([]*Log, error) {
	var logs []*Log
	err := LOG_DB.Select("created_at", "user_id", "model_name", "channel_id", "request_id", "other").
		Where("type = ?", LogTypeConsume).Where("created_at >= ?", since).
		Order("created_at asc").Find(&logs).Error
	if err != nil {
		return nil, err
	}
	sync := make([]*Log, 0, len(logs))
	for _, log := range logs {
		values := parseLogOtherValues(log.Other)
		isTask, _ := values["is_task"].(bool)
		taskID, _ := values["task_id"].(string)
		if !isTask && taskID == "" && log.ChannelId > 0 {
			sync = append(sync, log)
		}
	}
	return sync, nil
}

// GetModelStatuses reads the catalog status of the given models; a model
// without metadata is absent.
func GetModelStatuses(names []string) (map[string]int, error) {
	var rows []Model
	statuses := make(map[string]int)
	if len(names) == 0 {
		return statuses, nil
	}
	if err := DB.Select("model_name", "status").Where("model_name IN ?", names).Find(&rows).Error; err != nil {
		return nil, err
	}
	for _, row := range rows {
		statuses[row.ModelName] = row.Status
	}
	return statuses, nil
}
