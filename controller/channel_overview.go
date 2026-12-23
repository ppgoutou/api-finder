package controller

import (
	"math"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
)

// channelStatusAttention is the status filter for channels the admin has to
// act on: switched off by the system, or serving on a low upstream balance.
const channelStatusAttention = "attention"

// channelBalance is the last balance read from a watched channel's upstream.
type channelBalance struct {
	ChannelId int     `json:"channel_id"`
	Balance   float64 `json:"balance"`
	Threshold float64 `json:"threshold"`
	Unit      string  `json:"unit"`
	Low       bool    `json:"low"`
	// RunwayHours is how long the balance lasts at the recent spending rate;
	// it is left out while that is unknown or nothing is being spent.
	RunwayHours *float64 `json:"runway_hours,omitempty"`
	CheckedAt   int64    `json:"checked_at"`
}

type channelAttention struct {
	Id         int    `json:"id"`
	Name       string `json:"name"`
	Status     int    `json:"status"`
	LowBalance bool   `json:"low_balance"`
}

// latestChannelBalances lists the watched channels whose balance was read by
// the scheduled check within the last day, in monitor order.
func latestChannelBalances() ([]channelBalance, error) {
	balances := []channelBalance{}
	monitors := system_setting.GetBalanceAlertSettings().Monitors
	if len(monitors) == 0 {
		return balances, nil
	}
	readings, err := loadBalanceReadings(time.Now().Add(-balanceRunwayWindow))
	if err != nil {
		return nil, err
	}
	for _, monitor := range monitors {
		history := readings[monitor.ChannelId]
		if len(history) == 0 {
			continue
		}
		last := history[len(history)-1]
		balance := monitor.Convert(last.Upstream)
		balances = append(balances, channelBalance{
			ChannelId:   monitor.ChannelId,
			Balance:     math.Round(balance*100) / 100,
			Threshold:   monitor.Threshold,
			Unit:        monitor.Unit,
			Low:         balance < monitor.Threshold,
			RunwayHours: last.RunwayHours,
			CheckedAt:   last.Time,
		})
	}
	return balances, nil
}

func lowBalanceChannelIds(balances []channelBalance) map[int]bool {
	low := make(map[int]bool)
	for _, balance := range balances {
		if balance.Low {
			low[balance.ChannelId] = true
		}
	}
	return low
}

// listAttentionChannels returns the channels the admin has to act on. A
// channel switched off by hand is left out: that was a decision, not a fault.
func listAttentionChannels(balances []channelBalance) ([]channelAttention, error) {
	low := lowBalanceChannelIds(balances)
	var channels []*model.Channel
	err := model.DB.Select("id", "name", "status").
		Where("status IN ?", []int{common.ChannelStatusEnabled, common.ChannelStatusAutoDisabled}).
		Order("id").Find(&channels).Error
	if err != nil {
		return nil, err
	}
	attention := []channelAttention{}
	for _, channel := range channels {
		if channel.Status == common.ChannelStatusAutoDisabled || low[channel.Id] {
			attention = append(attention, channelAttention{
				Id: channel.Id, Name: channel.Name, Status: channel.Status, LowBalance: low[channel.Id],
			})
		}
	}
	return attention, nil
}

// attentionChannelIds resolves the attention status filter.
func attentionChannelIds() ([]int, error) {
	balances, err := latestChannelBalances()
	if err != nil {
		return nil, err
	}
	channels, err := listAttentionChannels(balances)
	if err != nil {
		return nil, err
	}
	ids := make([]int, 0, len(channels))
	for _, channel := range channels {
		ids = append(ids, channel.Id)
	}
	return ids, nil
}

// GetChannelOverview sums up the channel list: how many serve requests, which
// need the admin, and the upstream balances the scheduled check last read.
func GetChannelOverview(c *gin.Context) {
	balances, err := latestChannelBalances()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	attention, err := listAttentionChannels(balances)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	var enabled int64
	if err := model.DB.Model(&model.Channel{}).Where("status = ?", common.ChannelStatusEnabled).Count(&enabled).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"enabled": enabled, "attention": attention, "balances": balances})
}
