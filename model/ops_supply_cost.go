package model

import (
	"slices"

	"github.com/QuantumNous/new-api/common"
)

// opsTaskStatusChunk bounds the task ids of one status lookup.
const opsTaskStatusChunk = 500

type opsSupplyLogOther struct {
	TaskId        string `json:"task_id"`
	BillingSource string `json:"billing_source"`
	AdminInfo     struct {
		GrossMargin *struct {
			RevenueQuota int64 `json:"revenue_quota"`
			SupplyQuota  int64 `json:"supply_quota"`
		} `json:"gross_margin"`
	} `json:"admin_info"`
}

// opsSupplyEntry keeps calls paid with video cards apart: their logs charge no
// quota, so they must not set the ratio other revenue is estimated at.
type opsSupplyEntry struct {
	channelId   int
	revenue     int64
	supply      int64
	cardRevenue int64
	cardSupply  int64
}

// opsVideoCardBillingSource is the billing source of a log paid with cards.
const opsVideoCardBillingSource = "card"

// logOtherGrossMarginKey holds, under admin_info, a billing log's revenue and
// supply cost.
const logOtherGrossMarginKey = "gross_margin"

// taskUpstreamCharge is what a finished task earned and what its supplier
// reported it charged for it, both in quota.
type taskUpstreamCharge struct {
	userId  int
	revenue int
	supply  int
}

// taskUpstreamCharges returns, by task id, the supplier's reported charge of
// the tasks that succeeded with one.
func taskUpstreamCharges(taskIds []string) (map[string]taskUpstreamCharge, error) {
	slices.Sort(taskIds)
	charges := make(map[string]taskUpstreamCharge)
	for chunk := range slices.Chunk(taskIds, opsTaskStatusChunk) {
		var tasks []*Task
		err := DB.Model(&Task{}).Select("task_id, user_id, quota, private_data").
			Where("task_id IN ? AND status = ?", chunk, TaskStatusSuccess).Find(&tasks).Error
		if err != nil {
			return nil, err
		}
		for _, task := range tasks {
			if charge := task.PrivateData.UpstreamChargeQuota; charge != nil {
				charges[task.TaskID] = taskUpstreamCharge{userId: task.UserId, revenue: task.Quota, supply: *charge}
			}
		}
	}
	return charges, nil
}

// costFor is the supply cost of a channel's revenue: what the logs recorded, plus
// an estimate at the same ratio for the revenue they do not cover.
func (entry opsSupplyEntry) costFor(revenue int64) (cost int64, estimated int64) {
	if uncovered := revenue - entry.revenue; uncovered > 0 && entry.revenue > 0 {
		estimated = int64(common.QuotaRound(float64(uncovered) * float64(entry.supply) / float64(entry.revenue)))
	}
	return entry.supply + entry.cardSupply + estimated, estimated
}

// GetSupplyCost returns the supply price, in quota, of everything the channels
// were billed for in a period, administrators' calls included. It is not known
// when nothing was billed, or when a channel's billing logs carry no supply
// price.
func GetSupplyCost(channelIds []int, start, end int64) (cost int64, known bool, err error) {
	revenue, err := opsBilledRevenue(opsScope{}, start, end)
	if err != nil {
		return 0, false, err
	}
	covered, err := opsSupplyByChannel(opsScope{}, start, end)
	if err != nil {
		return 0, false, err
	}
	for _, channelId := range channelIds {
		total, ok := covered[channelId]
		if !ok || total.revenue <= 0 {
			if revenue[channelId] > 0 {
				return 0, false, nil
			}
			if ok && total.cardSupply > 0 {
				cost += total.cardSupply
				known = true
			}
			continue
		}
		channelCost, _ := total.costFor(revenue[channelId])
		cost += channelCost
		known = true
	}
	return cost, known, nil
}

// opsSupplyByChannel adds up, by channel, the revenue and supply price that
// billing logs record for admins since gross margins were introduced. A task
// writes one log when it is submitted and another, for its whole settled
// charge, when it settles, so only its latest log counts; a failed task is
// refunded by the supplier and costs nothing.
func opsSupplyByChannel(scope opsScope, start, end int64) (map[int]*opsSupplyEntry, error) {
	var logs []struct {
		ChannelId int
		Type      int
		Other     string
	}
	err := scope.excludeUsers(LOG_DB.Table("logs"), "user_id").
		Select("channel_id, type, other").
		Where("type IN ? AND created_at >= ? AND created_at <= ? AND channel_id > 0 AND other LIKE ?",
			[]int{LogTypeConsume, LogTypeRefund}, start, end, "%gross_margin%").
		Order("id").
		Scan(&logs).Error
	if err != nil {
		return nil, err
	}

	var entries []opsSupplyEntry
	latestByTask := make(map[string]opsSupplyEntry)
	cardPaid := make(map[string]bool)
	for _, log := range logs {
		var other opsSupplyLogOther
		if common.UnmarshalJsonStr(log.Other, &other) != nil || other.AdminInfo.GrossMargin == nil {
			continue
		}
		margin := other.AdminInfo.GrossMargin
		entry := opsSupplyEntry{channelId: log.ChannelId, revenue: margin.RevenueQuota, supply: margin.SupplyQuota}
		if other.BillingSource == opsVideoCardBillingSource {
			entry = opsSupplyEntry{channelId: log.ChannelId, cardRevenue: margin.RevenueQuota, cardSupply: margin.SupplyQuota}
		}
		if other.TaskId != "" {
			latestByTask[other.TaskId] = entry
			cardPaid[other.TaskId] = other.BillingSource == opsVideoCardBillingSource
			continue
		}
		// A relay refund returns part of a charge whose own log carries
		// the whole supply price; it does not stand for a cost of its own.
		if log.Type == LogTypeConsume {
			entries = append(entries, entry)
		}
	}

	taskIds := make([]string, 0, len(latestByTask))
	for taskId := range latestByTask {
		taskIds = append(taskIds, taskId)
	}
	slices.Sort(taskIds)
	failed := make(map[string]bool)
	for chunk := range slices.Chunk(taskIds, opsTaskStatusChunk) {
		var ids []string
		err = DB.Model(&Task{}).Where("task_id IN ? AND status = ?", chunk, TaskStatusFailure).Pluck("task_id", &ids).Error
		if err != nil {
			return nil, err
		}
		for _, id := range ids {
			failed[id] = true
		}
	}
	charges, err := taskUpstreamCharges(taskIds)
	if err != nil {
		return nil, err
	}
	for _, taskId := range taskIds {
		if failed[taskId] {
			continue
		}
		entry := latestByTask[taskId]
		// The supplier's own charge for the task replaces the estimate.
		if charge, reported := charges[taskId]; reported {
			if cardPaid[taskId] {
				entry.cardSupply = int64(charge.supply)
			} else {
				entry.revenue, entry.supply = int64(charge.revenue), int64(charge.supply)
			}
		}
		entries = append(entries, entry)
	}

	covered := make(map[int]*opsSupplyEntry)
	for _, entry := range entries {
		total, ok := covered[entry.channelId]
		if !ok {
			total = &opsSupplyEntry{channelId: entry.channelId}
			covered[entry.channelId] = total
		}
		total.revenue += max(entry.revenue, 0)
		total.supply += max(entry.supply, 0)
		total.cardRevenue += max(entry.cardRevenue, 0)
		total.cardSupply += max(entry.cardSupply, 0)
	}
	return covered, nil
}

// opsLoadSupplyCosts fills what each upstream channel cost at the supply
// price. Revenue that no billing log covers, from before the logs carried a
// supply price, is priced at the channel's own ratio. The price users paid for
// the video cards spent on a channel joins its revenue here, since suppliers
// charge for those videos too and the logs bill them no quota.
func opsLoadSupplyCosts(scope opsScope, query OpsDashboardQuery, result *OpsDashboard) error {
	covered, err := opsSupplyByChannel(scope, query.Start, query.End)
	if err != nil {
		return err
	}
	for i := range result.Upstream {
		row := &result.Upstream[i]
		total, ok := covered[row.ChannelId]
		if !ok {
			continue
		}
		if total.revenue > 0 || (total.cardSupply > 0 && row.Quota <= 0) {
			row.SupplyCoveredQuota = total.revenue + total.cardRevenue
			row.SupplyCostQuota, row.SupplyEstimatedQuota = total.costFor(row.Quota)
		}
		row.Quota += total.cardRevenue
	}
	return nil
}
