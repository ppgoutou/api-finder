package model

import (
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// RouteLineStatRetentionDays is how long hourly line results are kept.
const RouteLineStatRetentionDays = 7

const routeLineStatHour = int64(3600)

// RouteLineStat is one hour of a model's results on one supplier line, kept
// for the admin's routing page: the in-memory window routes rank by is short
// and empties on restart. The row of channel 0 holds the requests of the
// model the margin floor refused that hour, which reached no line.
type RouteLineStat struct {
	Id        int    `json:"-" gorm:"primaryKey"`
	ChannelId int    `json:"channel_id" gorm:"uniqueIndex:idx_route_line_stat,priority:1"`
	ModelName string `json:"model_name" gorm:"size:128;uniqueIndex:idx_route_line_stat,priority:2"`
	BucketTs  int64  `json:"bucket_ts" gorm:"uniqueIndex:idx_route_line_stat,priority:3;index:idx_route_line_stat_bucket"`
	Total     int64  `json:"total"`
	Successes int64  `json:"successes"`
	Refusals  int64  `json:"refusals"`
	// Timed is how many of the successes came with a generation time,
	// Seconds their generation times added up and Slowest the longest one.
	// A task has one, from submit to finish; a request answered at once
	// does not.
	// The default fills the rows kept before these columns were added.
	Timed   int64 `json:"timed" gorm:"default:0"`
	Seconds int64 `json:"seconds" gorm:"default:0"`
	Slowest int64 `json:"slowest" gorm:"default:0"`
}

// add sums another count of the same line and hour into this one.
func (s *RouteLineStat) add(other RouteLineStat) {
	s.Total += other.Total
	s.Successes += other.Successes
	s.Refusals += other.Refusals
	s.Timed += other.Timed
	s.Seconds += other.Seconds
	s.Slowest = max(s.Slowest, other.Slowest)
}

func (RouteLineStat) TableName() string {
	return "route_line_stats"
}

type routeLineStatKey struct {
	channelID int
	model     string
	bucketTs  int64
}

// routeLineStatPending holds the counts this node has not written yet.
var routeLineStatPending = struct {
	sync.Mutex
	counts map[routeLineStatKey]RouteLineStat
}{counts: map[routeLineStatKey]RouteLineStat{}}

func addRouteLineStat(channelID int, modelName string, change RouteLineStat) {
	key := routeLineStatKey{channelID: channelID, model: modelName, bucketTs: time.Now().Unix() / routeLineStatHour * routeLineStatHour}
	routeLineStatPending.Lock()
	defer routeLineStatPending.Unlock()
	stat := routeLineStatPending.counts[key]
	stat.add(change)
	routeLineStatPending.counts[key] = stat
}

// RecordRouteLineGenerationTime adds the generation time of a task that
// succeeded on the line, which RecordModelRouteOutcome counts apart.
func RecordRouteLineGenerationTime(task *Task, modelName string) {
	seconds, ok := task.GenerationSeconds()
	if !ok || task.ChannelId <= 0 || modelName == "" {
		return
	}
	addRouteLineStat(task.ChannelId, modelName, RouteLineStat{Timed: 1, Seconds: seconds, Slowest: seconds})
}

// RecordRouteMarginRefusalStat counts one request of the model the margin
// floor refused.
func RecordRouteMarginRefusalStat(modelName string) {
	if modelName != "" {
		addRouteLineStat(0, modelName, RouteLineStat{Refusals: 1})
	}
}

// FlushRouteLineStats adds the counts gathered in memory to their hourly
// rows and drops the rows past retention. Counts that fail to write stay in
// memory for the next flush.
func FlushRouteLineStats() {
	routeLineStatPending.Lock()
	pending := routeLineStatPending.counts
	routeLineStatPending.counts = map[routeLineStatKey]RouteLineStat{}
	routeLineStatPending.Unlock()
	for key, stat := range pending {
		row := stat
		row.ChannelId, row.ModelName, row.BucketTs = key.channelID, key.model, key.bucketTs
		err := DB.Clauses(clause.OnConflict{
			Columns: []clause.Column{{Name: "channel_id"}, {Name: "model_name"}, {Name: "bucket_ts"}},
			DoUpdates: clause.Assignments(map[string]any{
				"total":     gorm.Expr("route_line_stats.total + ?", stat.Total),
				"successes": gorm.Expr("route_line_stats.successes + ?", stat.Successes),
				"refusals":  gorm.Expr("route_line_stats.refusals + ?", stat.Refusals),
				"timed":     gorm.Expr("route_line_stats.timed + ?", stat.Timed),
				"seconds":   gorm.Expr("route_line_stats.seconds + ?", stat.Seconds),
				// CASE is the greater of the two on every database.
				"slowest": gorm.Expr("CASE WHEN route_line_stats.slowest < ? THEN ? ELSE route_line_stats.slowest END", stat.Slowest, stat.Slowest),
			}),
		}).Create(&row).Error
		if err == nil {
			continue
		}
		common.SysError(common.LogText("failed to write route line stats of %s on channel %d: %s", key.model, key.channelID, err.Error()))
		routeLineStatPending.Lock()
		kept := routeLineStatPending.counts[key]
		kept.add(stat)
		routeLineStatPending.counts[key] = kept
		routeLineStatPending.Unlock()
	}
	cutoff := time.Now().Unix() - RouteLineStatRetentionDays*24*routeLineStatHour
	if err := DB.Where("bucket_ts < ?", cutoff).Delete(&RouteLineStat{}).Error; err != nil {
		common.SysError(common.LogText("failed to drop old route line stats: %s", err.Error()))
	}
}

// RouteLineHour is one clock hour of results, Ts its start.
type RouteLineHour struct {
	Ts        int64 `json:"ts"`
	Successes int64 `json:"successes"`
	Total     int64 `json:"total"`
	// Timed, Seconds and Slowest are the generation times of the hour's
	// successes that have one: how many, their sum and the longest.
	Timed   int64 `json:"timed"`
	Seconds int64 `json:"seconds"`
	Slowest int64 `json:"slowest"`
}

// RouteLineHours is the last hours of results per model and channel, oldest
// first with every hour present, and each model's margin refusals over them.
// It counts what every node wrote plus what this node still holds in memory.
func RouteLineHours(hours int) (lines map[string]map[int][]RouteLineHour, refusals map[string]int64, err error) {
	latest := time.Now().Unix() / routeLineStatHour * routeLineStatHour
	oldest := latest - int64(hours-1)*routeLineStatHour
	var rows []RouteLineStat
	if err = DB.Where("bucket_ts >= ?", oldest).Find(&rows).Error; err != nil {
		return nil, nil, err
	}
	routeLineStatPending.Lock()
	for key, stat := range routeLineStatPending.counts {
		if key.bucketTs >= oldest {
			stat.ChannelId, stat.ModelName, stat.BucketTs = key.channelID, key.model, key.bucketTs
			rows = append(rows, stat)
		}
	}
	routeLineStatPending.Unlock()

	lines = map[string]map[int][]RouteLineHour{}
	refusals = map[string]int64{}
	for _, row := range rows {
		index := int((row.BucketTs - oldest) / routeLineStatHour)
		if index < 0 || index >= hours {
			continue
		}
		refusals[row.ModelName] += row.Refusals
		if row.ChannelId == 0 || (row.Total == 0 && row.Timed == 0) {
			continue
		}
		if lines[row.ModelName] == nil {
			lines[row.ModelName] = map[int][]RouteLineHour{}
		}
		series := lines[row.ModelName][row.ChannelId]
		if series == nil {
			series = make([]RouteLineHour, hours)
			for i := range series {
				series[i].Ts = oldest + int64(i)*routeLineStatHour
			}
			lines[row.ModelName][row.ChannelId] = series
		}
		series[index].Successes += row.Successes
		series[index].Total += row.Total
		series[index].Timed += row.Timed
		series[index].Seconds += row.Seconds
		series[index].Slowest = max(series[index].Slowest, row.Slowest)
	}
	return lines, refusals, nil
}

// BackfillRouteLineStats fills the hours before line results were kept from
// the finished tasks of the retention window, and returns the rows it wrote.
// It only writes hours older than the oldest hour already kept, so a second
// run, on this node or another, adds nothing. A task that failed before it
// was stored and a request the margin floor refused left no task, so neither
// is in what it writes.
func BackfillRouteLineStats() (int, error) {
	now := time.Now().Unix()
	until := now / routeLineStatHour * routeLineStatHour
	var oldest []int64
	if err := DB.Model(&RouteLineStat{}).Order("bucket_ts").Limit(1).Pluck("bucket_ts", &oldest).Error; err != nil {
		return 0, err
	}
	if len(oldest) > 0 && oldest[0] < until {
		until = oldest[0]
	}
	// The first whole hour inside retention: an older one would be dropped
	// by the next flush.
	from := (now-RouteLineStatRetentionDays*24*routeLineStatHour)/routeLineStatHour*routeLineStatHour + routeLineStatHour
	if from >= until {
		return 0, nil
	}

	counts, err := routeLineStatsOfTasks(from, until)
	if err != nil {
		return 0, err
	}
	rows := make([]RouteLineStat, 0, len(counts))
	for key, stat := range counts {
		stat.ChannelId, stat.ModelName, stat.BucketTs = key.channelID, key.model, key.bucketTs
		rows = append(rows, stat)
	}
	if len(rows) == 0 {
		return 0, nil
	}
	result := DB.Clauses(clause.OnConflict{DoNothing: true}).CreateInBatches(&rows, 200)
	return int(result.RowsAffected), result.Error
}

// routeLineStatsOfTasks counts the tasks that finished in [from, until) by
// line, model the customer asked for and clock hour, with the generation
// times of the ones that succeeded.
func routeLineStatsOfTasks(from, until int64) (map[routeLineStatKey]RouteLineStat, error) {
	counts := map[routeLineStatKey]RouteLineStat{}
	var tasks []Task
	err := DB.Select("id", "channel_id", "status", "submit_time", "finish_time", "properties", "private_data").
		Where("finish_time >= ? AND finish_time < ? AND status IN ?", from, until, []TaskStatus{TaskStatusSuccess, TaskStatusFailure}).
		FindInBatches(&tasks, 500, func(*gorm.DB, int) error {
			for _, task := range tasks {
				name := task.Properties.OriginModelName
				if context := task.PrivateData.BillingContext; context != nil && context.OriginModelName != "" {
					name = context.OriginModelName
				}
				if task.ChannelId <= 0 || name == "" {
					continue
				}
				change := RouteLineStat{Total: 1}
				if task.Status == TaskStatusSuccess {
					change.Successes = 1
					if seconds, ok := task.GenerationSeconds(); ok {
						change.Timed, change.Seconds, change.Slowest = 1, seconds, seconds
					}
				}
				key := routeLineStatKey{channelID: task.ChannelId, model: name, bucketTs: task.FinishTime / routeLineStatHour * routeLineStatHour}
				stat := counts[key]
				stat.add(change)
				counts[key] = stat
			}
			return nil
		}).Error
	return counts, err
}

// BackfillRouteLineGenerationTimes fills the generation times of the last
// day's hours that were kept before generation times were, from the tasks
// that succeeded in them, and returns the rows it changed. It only writes a
// row that has none and only counts tasks that finished before it started:
// the master node runs it once at start, before it has times of its own to
// write.
func BackfillRouteLineGenerationTimes() (int, error) {
	now := time.Now().Unix()
	from := now/routeLineStatHour*routeLineStatHour - 24*routeLineStatHour
	var missing []RouteLineStat
	if err := DB.Where("bucket_ts >= ? AND channel_id > 0 AND successes > 0 AND timed = 0", from).Find(&missing).Error; err != nil || len(missing) == 0 {
		return 0, err
	}
	counts, err := routeLineStatsOfTasks(from, now)
	if err != nil {
		return 0, err
	}
	changed := 0
	for _, row := range missing {
		stat := counts[routeLineStatKey{channelID: row.ChannelId, model: row.ModelName, bucketTs: row.BucketTs}]
		if stat.Timed == 0 {
			continue
		}
		result := DB.Model(&RouteLineStat{}).Where("id = ? AND timed = 0", row.Id).
			Updates(map[string]any{"timed": stat.Timed, "seconds": stat.Seconds, "slowest": stat.Slowest})
		if result.Error != nil {
			return changed, result.Error
		}
		changed += int(result.RowsAffected)
	}
	return changed, nil
}
