package controller

import (
	"strconv"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

const (
	liveTasksCacheTTL    = 5 * time.Second
	liveUsageCacheTTL    = 30 * time.Second
	liveFailuresCacheTTL = 30 * time.Second
	liveDaySeconds       = int64(24 * 60 * 60)
)

// liveBoardCache keeps one answer of a live board reader for a few seconds,
// so several open boards cost one set of queries. The day start is the key,
// since administrators in different time zones read different days.
type liveBoardCache[T any] struct {
	sync.Mutex
	dayStart int64
	expires  time.Time
	value    T
}

// get holds the lock while loading, so concurrent readers wait for one load.
func (cache *liveBoardCache[T]) get(dayStart int64, ttl time.Duration, load func() (T, error)) (T, error) {
	cache.Lock()
	defer cache.Unlock()
	if cache.dayStart == dayStart && time.Now().Before(cache.expires) {
		return cache.value, nil
	}
	value, err := load()
	if err != nil {
		return value, err
	}
	cache.dayStart, cache.value, cache.expires = dayStart, value, time.Now().Add(ttl)
	return value, nil
}

var (
	liveTasksCache    liveBoardCache[*model.LiveTasks]
	liveUsageCache    liveBoardCache[*model.LiveUsage]
	liveFailuresCache liveBoardCache[*model.LiveFailures]
)

// liveBoardDay returns now and the start of the administrator's calendar day.
func liveBoardDay(c *gin.Context) (now int64, dayStart int64, ok bool) {
	offsetMinutes := 0
	if raw := c.Query("tz_offset_minutes"); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed < -opsDashboardMaxTZOffsetMinutes || parsed > opsDashboardMaxTZOffsetMinutes {
			common.ApiErrorT(c, "Invalid parameters")
			return 0, 0, false
		}
		offsetMinutes = parsed
	}
	now = common.GetTimestamp()
	local := now + int64(offsetMinutes)*60
	return now, now - local%liveDaySeconds, true
}

// GetLiveTasks serves the live board's task state.
func GetLiveTasks(c *gin.Context) {
	now, dayStart, ok := liveBoardDay(c)
	if !ok {
		return
	}
	tasks, err := liveTasksCache.get(dayStart, liveTasksCacheTTL, func() (*model.LiveTasks, error) {
		return model.GetLiveTasks(now, dayStart)
	})
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, tasks)
}

// GetLiveUsage serves the live board's usage of the day.
func GetLiveUsage(c *gin.Context) {
	now, dayStart, ok := liveBoardDay(c)
	if !ok {
		return
	}
	usage, err := liveUsageCache.get(dayStart, liveUsageCacheTTL, func() (*model.LiveUsage, error) {
		return model.GetLiveUsage(now, dayStart)
	})
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, usage)
}

// GetLiveFailures serves the summary behind the live board's failed count.
func GetLiveFailures(c *gin.Context) {
	now, dayStart, ok := liveBoardDay(c)
	if !ok {
		return
	}
	failures, err := liveFailuresCache.get(dayStart, liveFailuresCacheTTL, func() (*model.LiveFailures, error) {
		return model.GetLiveFailures(now, dayStart)
	})
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, failures)
}

// GetLiveUpstream serves each channel's usage and cost of the day and its
// recent spending, priced the way the business dashboard prices them. The
// board asks for it once in ten minutes, with the supplier balances.
func GetLiveUpstream(c *gin.Context) {
	now, dayStart, ok := liveBoardDay(c)
	if !ok {
		return
	}
	upstream, err := model.GetLiveUpstream(model.OpsDashboardQuery{Start: dayStart, End: now, Now: now})
	if err != nil {
		common.ApiError(c, err)
		return
	}
	applySupplierCosts(c.Request.Context(), upstream, dayStart, now, now)
	applySupplyPriceCosts(upstream)
	common.ApiSuccess(c, upstream)
}
