package controller

import (
	"context"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/gin-gonic/gin"
)

// callRecordItem is a call record as its owner sees it.
type callRecordItem struct {
	*model.Log
	Kind string       `json:"kind"`
	Task *dto.TaskDto `json:"task,omitempty"`
}

// callFilterFromQuery reads the search shared by the call list, its summary
// and its export. Like the logs, users reach back a limited time.
func callFilterFromQuery(c *gin.Context) (model.CallFilter, error) {
	startTimestamp, _ := strconv.ParseInt(c.Query("start_timestamp"), 10, 64)
	endTimestamp, _ := strconv.ParseInt(c.Query("end_timestamp"), 10, 64)
	startTimestamp, err := limitLogTimeRange(startTimestamp, endTimestamp)
	if err != nil {
		return model.CallFilter{}, err
	}
	return model.CallFilter{
		Status:         c.Query("status"),
		Kind:           c.Query("kind"),
		ModelName:      c.Query("model_name"),
		TokenName:      c.Query("token_name"),
		Studio:         c.Query("studio") == "true",
		ID:             strings.TrimSpace(c.Query("id")),
		StartTimestamp: startTimestamp,
		EndTimestamp:   endTimestamp,
	}, nil
}

func newCallRecordItem(record *model.CallRecord) callRecordItem {
	item := callRecordItem{Log: record.Log, Kind: record.CallKind}
	if record.Task != nil {
		item.Task = tasksToDto([]*model.Task{record.Task}, false, common.RoleCommonUser)[0]
	}
	return item
}

// GetUserCalls lists the caller's own requests: videos, images and chats.
func GetUserCalls(c *gin.Context) {
	pageInfo := common.GetPageQuery(c)
	filter, err := callFilterFromQuery(c)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	records, total, err := model.GetUserCalls(c.Request.Context(), c.GetInt("id"), filter, pageInfo.GetStartIdx(), pageInfo.GetPageSize())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	items := make([]callRecordItem, len(records))
	for i, record := range records {
		items[i] = newCallRecordItem(record)
	}
	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(items)
	common.ApiSuccess(c, pageInfo)
}

// GetUserCallSummary counts the caller's requests by status.
func GetUserCallSummary(c *gin.Context) {
	filter, err := callFilterFromQuery(c)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	summary, err := model.GetUserCallSummary(c.Request.Context(), c.GetInt("id"), filter)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, summary)
}

// ExportUserCalls streams the caller's own requests matching the search.
func ExportUserCalls(c *gin.Context) {
	if c.GetInt("role") < common.RoleAdminUser && !operation_setting.GetLogSetting().UserExportEnabled {
		common.ApiErrorT(c, "Log export is disabled")
		return
	}
	filter, err := callFilterFromQuery(c)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	userId := c.GetInt("id")
	streamLogExport(c, func(ctx context.Context, write func(any) error) error {
		return model.StreamUserCalls(ctx, userId, filter, func(record *model.CallRecord) error {
			return write(newCallRecordItem(record))
		})
	})
}
