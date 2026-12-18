package controller

import (
	"net/http"
	"strconv"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"

	"github.com/gin-gonic/gin"
)

const (
	opsDashboardMaxRangeSeconds    int64 = 366 * 24 * 60 * 60
	opsDashboardMaxTZOffsetMinutes       = 14 * 60
)

func parseFlowQuotaTimeRange(c *gin.Context) (int64, int64, bool) {
	startTimestamp, err := strconv.ParseInt(c.Query("start_timestamp"), 10, 64)
	if err != nil || startTimestamp <= 0 {
		common.ApiErrorMsg(c, "invalid start_timestamp")
		return 0, 0, false
	}
	endTimestamp, err := strconv.ParseInt(c.Query("end_timestamp"), 10, 64)
	if err != nil || endTimestamp <= 0 {
		common.ApiErrorMsg(c, "invalid end_timestamp")
		return 0, 0, false
	}
	if endTimestamp < startTimestamp {
		common.ApiErrorMsg(c, "invalid time range")
		return 0, 0, false
	}
	return startTimestamp, endTimestamp, true
}

// GetOpsDashboard serves the administrator's business overview.
func GetOpsDashboard(c *gin.Context) {
	now := common.GetTimestamp()
	allTime := c.Query("all_time") == "true"
	startTimestamp, endTimestamp := int64(0), now
	if !allTime {
		var ok bool
		startTimestamp, endTimestamp, ok = parseFlowQuotaTimeRange(c)
		if !ok {
			return
		}
		if endTimestamp-startTimestamp > opsDashboardMaxRangeSeconds {
			common.ApiErrorT(c, "The time range cannot exceed 366 days")
			return
		}
	}
	tzOffsetMinutes := 0
	if raw := c.Query("tz_offset_minutes"); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed < -opsDashboardMaxTZOffsetMinutes || parsed > opsDashboardMaxTZOffsetMinutes {
			common.ApiErrorT(c, "Invalid parameters")
			return
		}
		tzOffsetMinutes = parsed
	}
	dashboard, err := model.GetOpsDashboard(model.OpsDashboardQuery{
		AllTime:         allTime,
		Start:           startTimestamp,
		End:             endTimestamp,
		Now:             now,
		Channel:         c.DefaultQuery("channel", model.OpsChannelAll),
		ExcludeInternal: c.Query("exclude_internal") != "false",
		ExcludePartners: c.Query("exclude_partners") == "true",
		TZOffsetMinutes: tzOffsetMinutes,
	})
	if err != nil {
		common.ApiError(c, err)
		return
	}
	applySupplierCosts(c.Request.Context(), dashboard.Upstream, startTimestamp, endTimestamp, now)
	applySupplyPriceCosts(dashboard.Upstream)
	common.ApiSuccess(c, dashboard)
}

func GetAllQuotaDates(c *gin.Context) {
	startTimestamp, _ := strconv.ParseInt(c.Query("start_timestamp"), 10, 64)
	endTimestamp, _ := strconv.ParseInt(c.Query("end_timestamp"), 10, 64)
	username := c.Query("username")
	dates, err := model.GetAllQuotaDates(startTimestamp, endTimestamp, username)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    dates,
	})
	return
}

func GetQuotaDatesByUser(c *gin.Context) {
	startTimestamp, _ := strconv.ParseInt(c.Query("start_timestamp"), 10, 64)
	endTimestamp, _ := strconv.ParseInt(c.Query("end_timestamp"), 10, 64)
	dates, err := model.GetQuotaDataGroupByUser(startTimestamp, endTimestamp)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    dates,
	})
}

func GetUserQuotaDates(c *gin.Context) {
	userId := c.GetInt("id")
	startTimestamp, _ := strconv.ParseInt(c.Query("start_timestamp"), 10, 64)
	endTimestamp, _ := strconv.ParseInt(c.Query("end_timestamp"), 10, 64)
	startTimestamp, err := limitLogTimeRange(startTimestamp, endTimestamp)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	dates, err := model.GetQuotaDataByUserId(userId, startTimestamp, endTimestamp)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    dates,
	})
	return
}

func GetAllFlowQuotaDates(c *gin.Context) {
	startTimestamp, endTimestamp, ok := parseFlowQuotaTimeRange(c)
	if !ok {
		return
	}
	username := c.Query("username")
	dates, err := model.GetFlowQuotaData(startTimestamp, endTimestamp, username, 0, c.GetInt("role"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    dates,
	})
	return
}

func GetUserFlowQuotaDates(c *gin.Context) {
	userId := c.GetInt("id")
	startTimestamp, endTimestamp, ok := parseFlowQuotaTimeRange(c)
	if !ok {
		return
	}
	if _, err := limitLogTimeRange(startTimestamp, endTimestamp); err != nil {
		common.ApiError(c, err)
		return
	}
	dates, err := model.GetFlowQuotaData(startTimestamp, endTimestamp, "", userId, common.RoleCommonUser)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    dates,
	})
	return
}
