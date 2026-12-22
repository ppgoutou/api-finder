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
	stat.Total += change.Total
	stat.Successes += change.Successes
	stat.Refusals += change.Refusals
	routeLineStatPending.counts[key] = stat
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
		err := DB.Clauses(clause.OnConflict{
			Columns: []clause.Column{{Name: "channel_id"}, {Name: "model_name"}, {Name: "bucket_ts"}},
			DoUpdates: clause.Assignments(map[string]any{
				"total":     gorm.Expr("route_line_stats.total + ?", stat.Total),
				"successes": gorm.Expr("route_line_stats.successes + ?", stat.Successes),
				"refusals":  gorm.Expr("route_line_stats.refusals + ?", stat.Refusals),
			}),
		}).Create(&RouteLineStat{ChannelId: key.channelID, ModelName: key.model, BucketTs: key.bucketTs,
			Total: stat.Total, Successes: stat.Successes, Refusals: stat.Refusals}).Error
		if err == nil {
			continue
		}
		common.SysError(common.LogText("failed to write route line stats of %s on channel %d: %s", key.model, key.channelID, err.Error()))
		routeLineStatPending.Lock()
		kept := routeLineStatPending.counts[key]
		kept.Total += stat.Total
		kept.Successes += stat.Successes
		kept.Refusals += stat.Refusals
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
			rows = append(rows, RouteLineStat{ChannelId: key.channelID, ModelName: key.model, BucketTs: key.bucketTs,
				Total: stat.Total, Successes: stat.Successes, Refusals: stat.Refusals})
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
		if row.ChannelId == 0 || row.Total == 0 {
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

	counts := map[routeLineStatKey]RouteLineStat{}
	var tasks []Task
	err := DB.Select("id", "channel_id", "status", "finish_time", "properties", "private_data").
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
				key := routeLineStatKey{channelID: task.ChannelId, model: name, bucketTs: task.FinishTime / routeLineStatHour * routeLineStatHour}
				stat := counts[key]
				stat.Total++
				if task.Status == TaskStatusSuccess {
					stat.Successes++
				}
				counts[key] = stat
			}
			return nil
		}).Error
	if err != nil {
		return 0, err
	}
	rows := make([]RouteLineStat, 0, len(counts))
	for key, stat := range counts {
		rows = append(rows, RouteLineStat{ChannelId: key.channelID, ModelName: key.model, BucketTs: key.bucketTs,
			Total: stat.Total, Successes: stat.Successes})
	}
	if len(rows) == 0 {
		return 0, nil
	}
	result := DB.Clauses(clause.OnConflict{DoNothing: true}).CreateInBatches(&rows, 200)
	return int(result.RowsAffected), result.Error
}
