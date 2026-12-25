package controller

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	pluginruntime "github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/relay"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/QuantumNous/new-api/types"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/schema"
)

type taskSubmissionTestBilling struct {
	events     *[]string
	settleErr  error
	reserveErr error
	onSettle   func()
	refunds    int
}

func (b *taskSubmissionTestBilling) Settle(int) error {
	*b.events = append(*b.events, "settle")
	if b.onSettle != nil {
		b.onSettle()
	}
	return b.settleErr
}

func (b *taskSubmissionTestBilling) Refund(*gin.Context) {
	*b.events = append(*b.events, "refund")
	b.refunds++
}

func (b *taskSubmissionTestBilling) NeedsRefund() bool        { return b.refunds == 0 }
func (b *taskSubmissionTestBilling) GetPreConsumedQuota() int { return 0 }
func (b *taskSubmissionTestBilling) Reserve(int) error {
	*b.events = append(*b.events, "reserve")
	return b.reserveErr
}

func TestPresentTaskSubmissionUsesNativePresenterAfterPersistence(t *testing.T) {
	plugin, err := pluginruntime.CompilePlugin(`
export const meta = {apiVersion:1,key:"presenter-test",name:"Presenter",version:"1.0.0",author:{name:"Test"},models:["model"],fetchMode:"per_task",routes:[{method:"POST",path:"/vendor/jobs",type:"submit",decode:"decode",render:"created"}]};
export const native = {decode:function(ctx){return {kind:"submit",model:"model",requestBody:ctx.body.value};},created:function(ctx,task){return {data:{task_id:task.task_id},upstream:task.data};}};
export function buildSubmitRequest(){return {}} export function parseSubmitResponse(){return {taskId:"upstream"}} export function buildQueryRequest(){return {}} export function parseTaskResult(){return {status:"SUCCESS"}}
`, pluginruntime.Options{})
	require.NoError(t, err)
	priceData := types.PriceData{}
	priceData.AddOtherRatio("seconds", 5)
	task := &model.Task{TaskID: "task_public", SubmitTime: 123}
	task.SetData(map[string]any{"task_id": "upstream_private"})
	outcome := &taskSubmissionOutcome{
		Result:    &relay.TaskSubmitResult{},
		Task:      task,
		RelayInfo: &relaycommon.RelayInfo{PriceData: priceData},
	}
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodPost, "/vendor/jobs", strings.NewReader(`{"model":"model"}`))
	c.Set(pluginruntime.ContextKeyPinnedRoute, pluginruntime.PinnedRoute{Plugin: plugin, Route: plugin.Meta.Routes[0]})
	c.Set(pluginruntime.ContextKeyRouteRequest, pluginruntime.RouteRequestContext{Path: "/vendor/jobs", Method: http.MethodPost, Body: map[string]any{"kind": "json", "value": map[string]any{"model": "model"}}})

	presentTaskSubmission(c, outcome)

	assert.JSONEq(t, `{
		"data":{"task_id":"task_public"},
		"upstream":{"task_id":"upstream_private"}
	}`, recorder.Body.String())
	assert.JSONEq(t, `{"seconds":5}`, recorder.Header().Get("X-New-Api-Other-Ratios"))
}

func TestPresentTaskSubmissionFallbackUsesPersistedPublicID(t *testing.T) {
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	outcome := &taskSubmissionOutcome{
		Result:    &relay.TaskSubmitResult{},
		Task:      &model.Task{TaskID: "task_persisted", SubmitTime: 456},
		RelayInfo: &relaycommon.RelayInfo{OriginModelName: "video-model"},
	}

	presentTaskSubmission(c, outcome)

	assert.JSONEq(t, `{
		"id":"task_persisted",
		"task_id":"task_persisted",
		"status":"queued",
		"model":"video-model",
		"created_at":456
	}`, recorder.Body.String())
}

func TestPresentTaskSubmissionUsesHostOpenAIVideoCreateReceipt(t *testing.T) {
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Set(pluginruntime.ContextKeyPinnedEndpoint, pluginruntime.PinnedEndpoint{
		Protocol:  "openai_video",
		Operation: pluginruntime.HostProtocolOperation{Name: "create"},
	})
	task := &model.Task{
		TaskID:     "task_public",
		Status:     model.TaskStatusSubmitted,
		Progress:   "0%",
		CreatedAt:  456,
		Properties: model.Properties{OriginModelName: "video-model"},
	}
	outcome := &taskSubmissionOutcome{Result: &relay.TaskSubmitResult{}, Task: task, RelayInfo: &relaycommon.RelayInfo{}}

	presentTaskSubmission(c, outcome)

	assert.JSONEq(t, `{"id":"task_public","object":"video","model":"video-model","status":"queued","progress":0,"created_at":456}`, recorder.Body.String())
	assert.NotContains(t, recorder.Body.String(), "task_id")
}

func TestExecuteTaskSubmissionRefundsWhenInsertFails(t *testing.T) {
	events := make([]string, 0, 3)
	database := setupTaskSubmissionDatabase(t, false, &events)
	_ = database
	billing := &taskSubmissionTestBilling{events: &events}
	c := taskSubmissionTestContext()
	info := taskSubmissionRelayInfo(billing)

	outcome, taskErr := executeTaskSubmissionWith(c, info, func(*gin.Context, *relaycommon.RelayInfo) (*relay.TaskSubmitResult, *dto.TaskError) {
		return &relay.TaskSubmitResult{
			UpstreamTaskID: "upstream_private",
			Platform:       constant.TaskPlatform("plugin"),
		}, nil
	})

	assert.Nil(t, outcome)
	require.NotNil(t, taskErr)
	assert.Equal(t, "task_insert_failed", taskErr.Code)
	assert.Equal(t, []string{"reserve", "insert", "refund"}, events)
	assert.Equal(t, 1, billing.refunds)
	assert.False(t, c.Writer.Written())
}

func TestExecuteTaskSubmissionSettlementFailureStaysDurableAndWritesNothing(t *testing.T) {
	events := make([]string, 0, 3)
	database := setupTaskSubmissionDatabase(t, true, &events)
	billing := &taskSubmissionTestBilling{events: &events, settleErr: errors.New("settlement failed")}
	c := taskSubmissionTestContext()
	info := taskSubmissionRelayInfo(billing)

	outcome, taskErr := executeTaskSubmissionWith(c, info, func(*gin.Context, *relaycommon.RelayInfo) (*relay.TaskSubmitResult, *dto.TaskError) {
		return &relay.TaskSubmitResult{
			UpstreamTaskID: "upstream_private",
			Platform:       constant.TaskPlatform("plugin"),
		}, nil
	})

	assert.Nil(t, outcome)
	require.NotNil(t, taskErr)
	assert.Equal(t, "task_billing_settlement_failed", taskErr.Code)
	assert.Equal(t, []string{"reserve", "insert", "settle"}, events)
	assert.Zero(t, billing.refunds)
	var count int64
	require.NoError(t, database.Model(&model.Task{}).Where("task_id = ?", "task_public").Count(&count).Error)
	assert.Equal(t, int64(1), count)
	assert.False(t, c.Writer.Written())
}

func TestExecuteTaskSubmissionPersistsPinnedPluginProvenance(t *testing.T) {
	events := make([]string, 0, 3)
	database := setupTaskSubmissionDatabase(t, true, &events)
	previousLogConsumeEnabled := common.LogConsumeEnabled
	common.LogConsumeEnabled = false
	t.Cleanup(func() { common.LogConsumeEnabled = previousLogConsumeEnabled })

	c := taskSubmissionTestContext()
	c.Set(common.RequestIdKey, "request-public")
	c.Set(pluginruntime.ContextKeyPinnedPlugin, pluginruntime.PinnedPlugin{
		Generation: &pluginruntime.RoutingGeneration{Number: 42},
		Plugin: &pluginruntime.LoadedPlugin{Meta: pluginruntime.Meta{
			Key:        "document-parser",
			Name:       "Document Parser",
			Version:    "1.2.3",
			APIVersion: 1,
			Author: pluginruntime.AuthorMeta{
				Name: "Community Author",
				URL:  "https://plugins.example/author",
			},
		}},
	})
	billing := &taskSubmissionTestBilling{events: &events}
	info := taskSubmissionRelayInfo(billing)

	outcome, taskErr := executeTaskSubmissionWith(c, info, func(*gin.Context, *relaycommon.RelayInfo) (*relay.TaskSubmitResult, *dto.TaskError) {
		return &relay.TaskSubmitResult{
			UpstreamTaskID: "upstream-private",
			Platform:       constant.TaskPlatform("document-parser"),
		}, nil
	})

	require.Nil(t, taskErr)
	require.NotNil(t, outcome)
	require.NotNil(t, outcome.Task.PrivateData.Execution)
	require.NotNil(t, outcome.Task.PrivateData.Execution.TaskPlugin)
	assert.Equal(t, "request-public", outcome.Task.PrivateData.Execution.RequestID)
	assert.Equal(t, "/plugin/submit", outcome.Task.PrivateData.Execution.RequestPath)
	assert.Equal(t, "1.2.3", outcome.Task.PrivateData.Execution.TaskPlugin.Version)
	assert.Equal(t, uint64(42), outcome.Task.PrivateData.Execution.TaskPlugin.Generation)
	require.NotNil(t, outcome.Task.PrivateData.Execution.TaskPlugin.Author)
	assert.Equal(t, "Community Author", outcome.Task.PrivateData.Execution.TaskPlugin.Author.Name)
	assert.Equal(t, "https://plugins.example/author", outcome.Task.PrivateData.Execution.TaskPlugin.Author.URL)

	var stored model.Task
	require.NoError(t, database.Where("task_id = ?", "task_public").First(&stored).Error)
	require.NotNil(t, stored.PrivateData.Execution)
	require.NotNil(t, stored.PrivateData.Execution.TaskPlugin)
	assert.Equal(t, "document-parser", stored.PrivateData.Execution.TaskPlugin.Key)
	require.NotNil(t, stored.PrivateData.Execution.TaskPlugin.Author)
	assert.Equal(t, "Community Author", stored.PrivateData.Execution.TaskPlugin.Author.Name)
	assert.Equal(t, "upstream-private", stored.PrivateData.UpstreamTaskID)
}

// A submit route declaring retainResult: false persists the task row for
// billing but never writes the upstream snapshot for an immediate terminal
// result, while the in-memory task still carries it for the presenter. An
// asynchronous result on the same route is retained because polling and
// retrieval depend on it.
func TestExecuteTaskSubmissionHonorsRouteRetainResult(t *testing.T) {
	retainFalse := false
	for _, tc := range []struct {
		name          string
		immediate     *relaycommon.TaskInfo
		wantDiscarded bool
	}{
		{"immediate success is discarded", &relaycommon.TaskInfo{Status: model.TaskStatusSuccess, Progress: "100%"}, true},
		{"immediate failure is discarded", &relaycommon.TaskInfo{Status: model.TaskStatusFailure, Reason: "rejected"}, true},
		{"asynchronous result is retained", nil, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			events := make([]string, 0, 3)
			database, _ := openTaskDialectDatabase(t, &model.Task{}, &model.User{}, &model.Channel{})
			previousDB := model.DB
			model.DB = database
			t.Cleanup(func() { model.DB = previousDB })
			previousLogConsumeEnabled := common.LogConsumeEnabled
			common.LogConsumeEnabled = false
			t.Cleanup(func() { common.LogConsumeEnabled = previousLogConsumeEnabled })

			c := taskSubmissionTestContext()
			c.Set(pluginruntime.ContextKeyPinnedRoute, pluginruntime.PinnedRoute{
				Plugin: &pluginruntime.LoadedPlugin{Meta: pluginruntime.Meta{Key: "sync-images"}},
				Route:  pluginruntime.Route{Method: http.MethodPost, Path: "/sync/images", Type: pluginruntime.RouteTypeSubmit, RetainResult: &retainFalse},
			})
			info := taskSubmissionRelayInfo(&taskSubmissionTestBilling{events: &events})
			upstream := []byte(`{"data":[{"url":"https://cdn.example/a.png"}]}`)

			outcome, taskErr := executeTaskSubmissionWith(c, info, func(*gin.Context, *relaycommon.RelayInfo) (*relay.TaskSubmitResult, *dto.TaskError) {
				return &relay.TaskSubmitResult{
					UpstreamTaskID: "task_public",
					Platform:       constant.TaskPlatform("sync-images"),
					TaskData:       upstream,
					Immediate:      tc.immediate,
				}, nil
			})
			require.Nil(t, taskErr)
			require.NotNil(t, outcome)
			assert.JSONEq(t, string(upstream), string(outcome.Task.Data), "presenter keeps the in-memory snapshot")
			assert.Equal(t, tc.wantDiscarded, outcome.Task.PrivateData.ResultDiscarded)
			assert.Equal(t, !tc.wantDiscarded, outcome.Task.ResultRetrievable())

			var stored model.Task
			require.NoError(t, database.Where("task_id = ?", "task_public").First(&stored).Error)
			assert.Equal(t, tc.wantDiscarded, stored.PrivateData.ResultDiscarded)
			var nullCount int64
			require.NoError(t, database.Model(&model.Task{}).Where("task_id = ? AND data IS NULL", "task_public").Count(&nullCount).Error)
			if tc.wantDiscarded {
				assert.Equal(t, int64(1), nullCount, "snapshot column must stay NULL")
				artifacts, err := projectTaskArtifacts(&stored)
				require.NoError(t, err)
				assert.Empty(t, artifacts)
			} else {
				assert.Equal(t, int64(0), nullCount)
				assert.JSONEq(t, string(upstream), string(stored.Data))
			}
			listed := model.TaskGetAllUserTask(1, 0, 10, model.SyncTaskQueryParams{})
			require.Len(t, listed, 1)
			assert.Empty(t, listed[0].Data, "task lists never select the snapshot column")
		})
	}
}

func TestExecuteTaskSubmissionRefundsCancellationBeforeDurableBarrier(t *testing.T) {
	events := make([]string, 0, 2)
	setupTaskSubmissionDatabase(t, true, &events)
	billing := &taskSubmissionTestBilling{events: &events}
	c := taskSubmissionTestContext()
	requestContext, cancel := context.WithCancel(c.Request.Context())
	c.Request = c.Request.WithContext(requestContext)
	info := taskSubmissionRelayInfo(billing)

	outcome, taskErr := executeTaskSubmissionWith(c, info, func(*gin.Context, *relaycommon.RelayInfo) (*relay.TaskSubmitResult, *dto.TaskError) {
		cancel()
		return &relay.TaskSubmitResult{
			UpstreamTaskID: "upstream_private",
			Platform:       constant.TaskPlatform("plugin"),
		}, nil
	})

	assert.Nil(t, outcome)
	require.NotNil(t, taskErr)
	assert.Equal(t, "request_cancelled", taskErr.Code)
	assert.Equal(t, []string{"refund"}, events)
	assert.Equal(t, 1, billing.refunds)
	assert.False(t, c.Writer.Written())
}

// The owner does not see the log of a retried attempt, so a request that ends
// without another recorded attempt must leave a visible log of its own.
func TestExecuteTaskSubmissionRecordsTheEndOfARetriedRequest(t *testing.T) {
	upstreamFailure := func() *dto.TaskError {
		return service.TaskErrorWrapper(errors.New("upstream error: do request failed"), "do_request_failed", http.StatusInternalServerError)
	}
	for _, tc := range []struct {
		name        string
		second      func(cancel context.CancelFunc) *dto.TaskError
		wantContent []string
	}{
		{"client leaves during the retry", func(cancel context.CancelFunc) *dto.TaskError {
			cancel()
			return upstreamFailure()
		}, []string{"status_code=408, context canceled"}},
		{"local rejection on the retry", func(context.CancelFunc) *dto.TaskError {
			return service.TaskErrorWrapperLocal(errors.New("bad local state"), "local", http.StatusBadRequest)
		}, []string{"status_code=400, bad local state"}},
		{"upstream failure on the retry is logged once", func(context.CancelFunc) *dto.TaskError {
			return service.TaskErrorWrapper(errors.New("refused"), "refused", http.StatusBadRequest)
		}, []string{"status_code=400, refused"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			database, _ := openTaskDialectDatabase(t, &model.Task{}, &model.Log{}, &model.User{})
			previousDB, previousLogDB := model.DB, model.LOG_DB
			previousRetry, previousErrorLog, previousRedis := common.RetryTimes, constant.ErrorLogEnabled, common.RedisEnabled
			model.DB, model.LOG_DB = database, database
			common.RetryTimes, constant.ErrorLogEnabled, common.RedisEnabled = 1, true, false
			t.Cleanup(func() {
				model.DB, model.LOG_DB = previousDB, previousLogDB
				common.RetryTimes, constant.ErrorLogEnabled, common.RedisEnabled = previousRetry, previousErrorLog, previousRedis
			})

			events := make([]string, 0, 1)
			billing := &taskSubmissionTestBilling{events: &events}
			c := taskSubmissionTestContext()
			c.Set("id", 1)
			requestContext, cancel := context.WithCancel(c.Request.Context())
			t.Cleanup(cancel)
			c.Request = c.Request.WithContext(requestContext)
			attempts := 0

			outcome, taskErr := executeTaskSubmissionWith(c, taskSubmissionRelayInfo(billing), func(*gin.Context, *relaycommon.RelayInfo) (*relay.TaskSubmitResult, *dto.TaskError) {
				attempts++
				if attempts == 1 {
					return nil, upstreamFailure()
				}
				return nil, tc.second(cancel)
			})

			assert.Nil(t, outcome)
			require.NotNil(t, taskErr)
			assert.Equal(t, 2, attempts)
			assert.Equal(t, 1, billing.refunds)
			var logs []model.Log
			require.NoError(t, database.Where("type = ?", model.LogTypeError).Order("id").Find(&logs).Error)
			visible := make([]string, 0, 1)
			for _, log := range logs {
				if !strings.Contains(log.Other, `"will_retry":true`) {
					visible = append(visible, log.Content)
				}
			}
			assert.Len(t, logs, 2)
			assert.Equal(t, tc.wantContent, visible)
		})
	}
}

// A margin-priced partner's own group usually has no channels: its requests
// are served by the group it shares, on the first attempt and on every retry.
func TestExecuteTaskSubmissionRetriesInTheGroupServingTheRequest(t *testing.T) {
	for _, tc := range []struct {
		name         string
		tokenGroup   string
		servingGroup string
	}{
		{"partner on the group it shares", "bigco", "default"},
		{"partner on channels of its own", "bigco", "bigco"},
		{"other customer", "default", "default"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			require.NoError(t, i18n.Init())
			modelManagementDB(t, "sqlite", "")
			previousRetry := common.RetryTimes
			common.RetryTimes = 1
			t.Cleanup(func() { common.RetryTimes = previousRetry })
			for id := 1; id <= 2; id++ {
				channel := &model.Channel{Id: id, Type: constant.ChannelTypeOpenAI, Key: "k", Status: common.ChannelStatusEnabled,
					Name: fmt.Sprintf("line-%d", id), Group: tc.servingGroup, Models: "partner-clip"}
				require.NoError(t, model.DB.Create(channel).Error)
				require.NoError(t, channel.AddAbilities(nil))
			}

			events := []string{}
			info := taskSubmissionRelayInfo(&taskSubmissionTestBilling{events: &events})
			info.OriginModelName = "partner-clip"
			info.UserGroup, info.TokenGroup, info.UsingGroup = tc.tokenGroup, tc.tokenGroup, tc.servingGroup
			info.LockedChannel, info.ChannelMeta = nil, nil
			c := taskSubmissionTestContext()
			common.SetContextKey(c, constant.ContextKeyUserGroup, tc.tokenGroup)
			common.SetContextKey(c, constant.ContextKeyUsingGroup, tc.servingGroup)
			c.Set("channel_id", 1)

			served := []int{}
			_, taskErr := executeTaskSubmissionWith(c, info, func(c *gin.Context, info *relaycommon.RelayInfo) (*relay.TaskSubmitResult, *dto.TaskError) {
				served = append(served, c.GetInt("channel_id"))
				info.ChannelMeta = &relaycommon.ChannelMeta{ChannelId: c.GetInt("channel_id")}
				return nil, service.TaskErrorWrapper(errors.New("line down"), "line_down", http.StatusTooManyRequests)
			})

			require.NotNil(t, taskErr)
			assert.Equal(t, []int{1, 2}, served, "the retry goes to the other line")
			assert.Equal(t, "line_down", taskErr.Code)
		})
	}
}

func TestExecuteTaskSubmissionLogsALocalRejection(t *testing.T) {
	for _, tc := range []struct {
		name        string
		failure     *dto.TaskError
		wantContent []string
	}{
		{"plugin rejection is logged", service.TaskErrorWrapperLocal(errors.New("magi-2-AM takes at most 5 reference videos"), "plugin_request_invalid", http.StatusBadRequest),
			[]string{"status_code=400, magi-2-AM takes at most 5 reference videos"}},
		{"upstream failure is left to the channel error log", service.TaskErrorWrapper(errors.New("refused"), "refused", http.StatusBadRequest), []string{}},
		{"client cancellation is not logged", service.TaskErrorWrapperLocal(context.Canceled, "request_cancelled", http.StatusRequestTimeout), []string{}},
		{"a submission that ran out of time is logged", service.TaskErrorWrapperLocal(context.DeadlineExceeded, "request_cancelled", http.StatusRequestTimeout), []string{"status_code=408, context deadline exceeded"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			database, _ := openTaskDialectDatabase(t, &model.Task{}, &model.Log{}, &model.User{})
			previousDB, previousLogDB := model.DB, model.LOG_DB
			previousRetry, previousErrorLog, previousRedis := common.RetryTimes, constant.ErrorLogEnabled, common.RedisEnabled
			model.DB, model.LOG_DB = database, database
			common.RetryTimes, constant.ErrorLogEnabled, common.RedisEnabled = 0, true, false
			t.Cleanup(func() {
				model.DB, model.LOG_DB = previousDB, previousLogDB
				common.RetryTimes, constant.ErrorLogEnabled, common.RedisEnabled = previousRetry, previousErrorLog, previousRedis
			})

			events := make([]string, 0, 1)
			billing := &taskSubmissionTestBilling{events: &events}
			c := taskSubmissionTestContext()
			c.Set("id", 1)

			_, taskErr := executeTaskSubmissionWith(c, taskSubmissionRelayInfo(billing), func(*gin.Context, *relaycommon.RelayInfo) (*relay.TaskSubmitResult, *dto.TaskError) {
				return nil, tc.failure
			})

			require.NotNil(t, taskErr)
			assert.Equal(t, 1, billing.refunds)
			var contents []string
			require.NoError(t, database.Model(&model.Log{}).Where("type = ?", model.LogTypeError).Order("id").Pluck("content", &contents).Error)
			if tc.failure.LocalError {
				assert.Equal(t, tc.wantContent, contents)
				return
			}
			// processChannelError logs the upstream failure once; this path adds nothing.
			assert.Len(t, contents, 1)
		})
	}
}

func TestExecuteTaskSubmissionDisconnectBeforeUpstreamAcceptanceSkipsSubmitAndRefunds(t *testing.T) {
	events := make([]string, 0, 1)
	setupTaskSubmissionDatabase(t, true, &events)
	billing := &taskSubmissionTestBilling{events: &events}
	c := taskSubmissionTestContext()
	requestContext, cancel := context.WithCancel(c.Request.Context())
	cancel()
	c.Request = c.Request.WithContext(requestContext)
	info := taskSubmissionRelayInfo(billing)
	submitted := false

	outcome, taskErr := executeTaskSubmissionWith(c, info, func(*gin.Context, *relaycommon.RelayInfo) (*relay.TaskSubmitResult, *dto.TaskError) {
		submitted = true
		return nil, nil
	})

	assert.Nil(t, outcome)
	require.NotNil(t, taskErr)
	assert.Equal(t, "request_cancelled", taskErr.Code)
	assert.False(t, submitted)
	assert.Equal(t, []string{"refund"}, events)
	assert.Equal(t, 1, billing.refunds)
	assert.False(t, c.Writer.Written())
}

func TestExecuteTaskSubmissionCallerCancellationDuringSubmitRefundsBeforeDurableBarrier(t *testing.T) {
	events := make([]string, 0, 1)
	setupTaskSubmissionDatabase(t, true, &events)
	billing := &taskSubmissionTestBilling{events: &events}
	c := taskSubmissionTestContext()
	requestContext, cancel := context.WithCancel(c.Request.Context())
	c.Request = c.Request.WithContext(requestContext)
	info := taskSubmissionRelayInfo(billing)
	submitStarted := make(chan struct{})
	done := make(chan struct{})
	var outcome *taskSubmissionOutcome
	var taskErr *dto.TaskError

	go func() {
		defer close(done)
		outcome, taskErr = executeTaskSubmissionWith(c, info, func(c *gin.Context, _ *relaycommon.RelayInfo) (*relay.TaskSubmitResult, *dto.TaskError) {
			close(submitStarted)
			<-c.Request.Context().Done()
			return nil, service.TaskErrorWrapperLocal(c.Request.Context().Err(), "do_request_failed", http.StatusInternalServerError)
		})
	}()
	select {
	case <-submitStarted:
	case <-time.After(2 * time.Second):
		require.FailNow(t, "submission did not start")
	}
	cancel()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		require.FailNow(t, "submission did not stop after disconnect")
	}

	assert.Nil(t, outcome)
	require.NotNil(t, taskErr)
	assert.Equal(t, "request_cancelled", taskErr.Code)
	assert.Equal(t, []string{"refund"}, events)
	assert.Equal(t, 1, billing.refunds)
	assert.False(t, c.Writer.Written())
}

func TestExecuteTaskSubmissionDisconnectAfterDurableInsertDoesNotRefund(t *testing.T) {
	events := make([]string, 0, 3)
	database := setupTaskSubmissionDatabase(t, true, &events)
	previousLogConsumeEnabled := common.LogConsumeEnabled
	common.LogConsumeEnabled = false
	t.Cleanup(func() { common.LogConsumeEnabled = previousLogConsumeEnabled })
	c := taskSubmissionTestContext()
	requestContext, cancel := context.WithCancel(c.Request.Context())
	c.Request = c.Request.WithContext(requestContext)
	billing := &taskSubmissionTestBilling{
		events:   &events,
		onSettle: cancel,
	}
	info := taskSubmissionRelayInfo(billing)

	outcome, taskErr := executeTaskSubmissionWith(c, info, func(*gin.Context, *relaycommon.RelayInfo) (*relay.TaskSubmitResult, *dto.TaskError) {
		return &relay.TaskSubmitResult{
			UpstreamTaskID: "upstream_private",
			Platform:       constant.TaskPlatform("plugin"),
		}, nil
	})

	require.Nil(t, taskErr)
	require.NotNil(t, outcome)
	assert.Equal(t, "task_public", outcome.Task.TaskID)
	assert.Equal(t, []string{"reserve", "insert", "settle"}, events)
	assert.Zero(t, billing.refunds)
	var count int64
	require.NoError(t, database.Model(&model.Task{}).Where("task_id = ?", "task_public").Count(&count).Error)
	assert.Equal(t, int64(1), count)
	assert.False(t, c.Writer.Written())
}

// The prompt of a creation page task is kept only while the setting is on, only
// in the form the page sends, for its owner alone, until the owner deletes it.
func TestConsoleTaskRequestIsKeptForItsOwner(t *testing.T) {
	const prompt = "@图片1 在海边 🌊 \"quoted\""
	studioBody, err := common.Marshal(map[string]any{
		"model": "plugin-model", "prompt": prompt, "seconds": 5, "resolution": "720p", "ratio": "9:16",
		"images": []string{"https://site.example/cat.png"}, "group": "dropped",
	})
	require.NoError(t, err)
	cases := []struct {
		name       string
		enabled    bool
		playground bool
		body       string
		wantPrompt string
	}{
		{"kept for a creation page request", true, true, string(studioBody), prompt},
		{"not kept while the setting is off", false, true, string(studioBody), ""},
		{"not kept for an API request", true, false, string(studioBody), ""},
		{"not kept with an inline file", true, true, `{"model":"m","prompt":"p","images":["data:image/png;base64,AAAA"]}`, ""},
		{"not kept in another form", true, true, `{"model":"m","prompt":"p","seconds":"5"}`, ""},
		{"not kept past the size limit", true, true, `{"model":"m","prompt":"` + strings.Repeat("a", 70<<10) + `"}`, ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			events := []string{}
			database := setupTaskSubmissionDatabase(t, true, &events)
			previousLogConsumeEnabled := common.LogConsumeEnabled
			common.LogConsumeEnabled = false
			legal := system_setting.GetLegalSettings()
			previousStore := legal.StorePrompts
			legal.StorePrompts = tc.enabled
			t.Cleanup(func() {
				common.LogConsumeEnabled = previousLogConsumeEnabled
				legal.StorePrompts = previousStore
			})
			c := taskSubmissionTestContext()
			c.Request = httptest.NewRequest(http.MethodPost, "/v1/videos", strings.NewReader(tc.body))
			c.Request.Header.Set("Content-Type", "application/json")
			info := taskSubmissionRelayInfo(&taskSubmissionTestBilling{events: &events})
			info.IsPlayground = tc.playground
			_, taskErr := executeTaskSubmissionWith(c, info, func(*gin.Context, *relaycommon.RelayInfo) (*relay.TaskSubmitResult, *dto.TaskError) {
				return &relay.TaskSubmitResult{UpstreamTaskID: "up", Platform: "plugin"}, nil
			})
			require.Nil(t, taskErr)

			var stored model.Task
			require.NoError(t, database.Where("task_id = ?", "task_public").First(&stored).Error)
			assert.Equal(t, tc.wantPrompt, stored.Properties.Input)
			if tc.wantPrompt == "" {
				assert.Empty(t, stored.Properties.ConsoleRequest)
				return
			}
			assert.JSONEq(t, `{"model":"plugin-model","prompt":"@图片1 在海边 🌊 \"quoted\"","seconds":5,"resolution":"720p","ratio":"9:16","images":["https://site.example/cat.png"]}`, stored.Properties.ConsoleRequest)

			ownerView := tasksToDto([]*model.Task{&stored}, false, common.RoleCommonUser)[0]
			assert.Equal(t, stored.Properties.ConsoleRequest, ownerView.Properties.(model.Properties).ConsoleRequest)
			adminView, err := common.Marshal(tasksToDto([]*model.Task{&stored}, false, common.RoleRootUser)[0])
			require.NoError(t, err)
			assert.NotContains(t, string(adminView), "海边")
			assert.Contains(t, string(adminView), "plugin-model")

			// Another user cannot delete it.
			exist, err := model.ClearTaskPrompt(stored.UserId+1, stored.TaskID)
			require.NoError(t, err)
			assert.False(t, exist)
			// A poll that read the task before the deletion does not restore it.
			stale := stored
			exist, err = model.ClearTaskPrompt(stored.UserId, stored.TaskID)
			require.NoError(t, err)
			assert.True(t, exist)
			fromStatus := stale.Status
			stale.Status = model.TaskStatusInProgress
			won, err := stale.UpdateWithStatus(fromStatus)
			require.NoError(t, err)
			assert.True(t, won)
			var cleared model.Task
			require.NoError(t, database.Where("task_id = ?", "task_public").First(&cleared).Error)
			assert.Equal(t, model.TaskStatus(model.TaskStatusInProgress), cleared.Status)
			assert.Equal(t, model.Properties{OriginModelName: stored.Properties.OriginModelName, UpstreamModelName: stored.Properties.UpstreamModelName}, cleared.Properties)
		})
	}
}

// setupTaskSubmissionDatabase opens the dialect selected by
// TEST_TASK_DB_DIALECT (SQLite in memory by default) and records every task
// INSERT in events so tests can assert the reserve → insert → settle order.
// Without migrate the task table does not exist and inserts fail.
func setupTaskSubmissionDatabase(t *testing.T, migrate bool, events *[]string) *gorm.DB {
	t.Helper()
	previousDB := model.DB
	var models []any
	if migrate {
		models = append(models, &model.Task{})
	}
	database, _ := openTaskDialectDatabase(t, models...)
	require.NoError(t, database.Callback().Create().Before("gorm:create").Register("test:task-submit-order", func(*gorm.DB) {
		*events = append(*events, "insert")
	}))
	model.DB = database
	t.Cleanup(func() { model.DB = previousDB })
	return database
}

func taskSubmissionTestContext() *gin.Context {
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodPost, "/plugin/submit", strings.NewReader(`{}`))
	return c
}

func taskSubmissionRelayInfo(billing relaycommon.BillingSettler) *relaycommon.RelayInfo {
	return &relaycommon.RelayInfo{
		UserId:          1,
		UsingGroup:      "default",
		OriginModelName: "plugin-model",
		Billing:         billing,
		TaskRelayInfo: &relaycommon.TaskRelayInfo{
			PublicTaskID:  "task_public",
			LockedChannel: &model.Channel{Id: 1, Type: constant.ChannelTypeTaskPlugin, Name: "plugin"},
		},
		ChannelMeta: &relaycommon.ChannelMeta{ChannelId: 1, ChannelType: constant.ChannelTypeTaskPlugin},
	}
}

// Uses the real submit adaptor, expression evaluator, BillingSession, task row
// and consume log. Set TEST_TASK_DB_DIALECT plus TEST_MYSQL_DSN or
// TEST_POSTGRES_DSN to exercise the same contract on an external test database.
// Unique table prefixes keep the fixture isolated from all existing tables.
// openTaskDialectDatabase opens the engine selected by TEST_TASK_DB_DIALECT
// (default SQLite in memory; MySQL and PostgreSQL through TEST_MYSQL_DSN and
// TEST_POSTGRES_DSN) with a unique table prefix, migrates the given models and
// drops them on cleanup. It logs the engine version so database verification
// runs leave a record.
func openTaskDialectDatabase(t *testing.T, models ...any) (*gorm.DB, common.DatabaseType) {
	t.Helper()
	dialect := common.DatabaseType(os.Getenv("TEST_TASK_DB_DIALECT"))
	var driver gorm.Dialector
	switch dialect {
	case "", common.DatabaseTypeSQLite:
		dialect = common.DatabaseTypeSQLite
		driver = sqlite.Open(":memory:")
	case common.DatabaseTypeMySQL:
		require.NotEmpty(t, os.Getenv("TEST_MYSQL_DSN"))
		driver = mysql.Open(os.Getenv("TEST_MYSQL_DSN"))
	case common.DatabaseTypePostgreSQL:
		require.NotEmpty(t, os.Getenv("TEST_POSTGRES_DSN"))
		driver = postgres.New(postgres.Config{DSN: os.Getenv("TEST_POSTGRES_DSN"), PreferSimpleProtocol: true})
	default:
		t.Fatalf("unsupported test dialect %q", dialect)
	}
	db, err := gorm.Open(driver, &gorm.Config{NamingStrategy: schema.NamingStrategy{TablePrefix: fmt.Sprintf("tsubmit_%d_", time.Now().UnixNano())}})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	t.Cleanup(func() { _ = sqlDB.Close() })
	require.NoError(t, db.AutoMigrate(models...))
	t.Cleanup(func() { require.NoError(t, db.Migrator().DropTable(models...)) })
	var version string
	if dialect == common.DatabaseTypeSQLite {
		require.NoError(t, db.Raw("SELECT sqlite_version()").Scan(&version).Error)
	} else {
		require.NoError(t, db.Raw("SELECT version()").Scan(&version).Error)
	}
	t.Logf("database: %s %s", dialect, version)
	return db, dialect
}

func TestImmediateTaskSettlementDatabase(t *testing.T) {
	db, dialect := openTaskDialectDatabase(t, &model.User{}, &model.Channel{}, &model.Task{}, &model.Log{})
	oldDB, oldLogDB := model.DB, model.LOG_DB
	oldMain, oldLog := common.MainDatabaseType(), common.LogDatabaseType()
	oldRedis, oldMemory, oldBatch, oldConsume, oldExport := common.RedisEnabled, common.MemoryCacheEnabled, common.BatchUpdateEnabled, common.LogConsumeEnabled, common.DataExportEnabled
	model.DB, model.LOG_DB = db, db
	common.SetDatabaseTypes(dialect, dialect)
	common.RedisEnabled, common.MemoryCacheEnabled, common.BatchUpdateEnabled, common.LogConsumeEnabled, common.DataExportEnabled = false, false, false, true, false
	t.Cleanup(func() {
		model.DB, model.LOG_DB = oldDB, oldLogDB
		common.SetDatabaseTypes(oldMain, oldLog)
		common.RedisEnabled, common.MemoryCacheEnabled, common.BatchUpdateEnabled, common.LogConsumeEnabled, common.DataExportEnabled = oldRedis, oldMemory, oldBatch, oldConsume, oldExport
	})

	const expression = `u("units") == 7 ? tier("missing", u("missing") * 1.0) : u("units") == 8 ? tier("invalid", -1.0) : u("units") > 3 ? tier("bulk", u("units") * 0.01) : tier("small", u("units") * 0.01)`
	withTieredBillingConfig(t, map[string]string{"document-model": "tiered_expr"}, map[string]string{"document-model": expression})
	const source = `
export const meta={apiVersion:1,key:"generic-settlement",name:"Generic settlement",version:"1.0.0",author:{name:"Test"},models:["document-model"],fetchMode:"per_task",usageSchema:{units:{type:"number",unit:"count"}}};
export function buildSubmitRequest(ctx){return {url:ctx.baseUrl+"/compile",body:ctx.requestBody};}
export function parseSubmitResponse(ctx,resp){return {taskId:"vendor-job",taskData:resp.body,immediate:{status:resp.body.status,reason:"provider rejected job"}};}
export function extractUsage(){return {units:4};}
export function extractUsageOnComplete(ctx,result,body){return body.usage;}
export function parseTaskResult(){throw new Error("completed submissions must not poll");}
export function buildQueryRequest(){throw new Error("completed submissions must not poll");}
`
	plugin, err := pluginruntime.CompilePlugin(source, pluginruntime.Options{})
	require.NoError(t, err)
	for index, tc := range []struct {
		name, status string
		actual       any
		count        float64
	}{
		{"partial", "SUCCESS", 2, 2}, {"zero", "SUCCESS", 0, 0}, {"larger", "SUCCESS", 6, 6},
		{"invalid usage", "SUCCESS", -1, 4}, {"expression failure", "SUCCESS", 7, 4}, {"negative result", "SUCCESS", 8, 4}, {"missing usage", "SUCCESS", nil, 4}, {"failed", "FAILURE", 9, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				body := map[string]any{"status": tc.status}
				if tc.actual != nil {
					body["usage"] = map[string]any{"units": tc.actual}
				}
				encoded, err := common.Marshal(body)
				if err != nil {
					panic(err)
				}
				_, _ = w.Write(encoded)
			}))
			defer server.Close()
			initial := int(20 * common.QuotaPerUnit)
			user := model.User{Username: fmt.Sprintf("task_user_%d", index), AffCode: fmt.Sprintf("task_aff_%d", index), Quota: initial}
			require.NoError(t, db.Create(&user).Error)
			ch := model.Channel{Name: "test provider", Type: constant.ChannelTypeTaskPlugin}
			require.NoError(t, db.Create(&ch).Error)
			c := taskSubmissionTestContext()
			c.Set("group", "default")
			c.Set("username", user.Username)
			c.Set("task_request", map[string]any{"model": "document-model"})
			c.Set(pluginruntime.ContextKeyPinnedPlugin, pluginruntime.PinnedPlugin{Plugin: plugin})
			common.SetContextKey(c, constant.ContextKeyOriginalModel, "document-model")
			common.SetContextKey(c, constant.ContextKeyChannelBaseUrl, server.URL)
			common.SetContextKey(c, constant.ContextKeyChannelId, ch.Id)
			common.SetContextKey(c, constant.ContextKeyChannelType, ch.Type)
			info := taskSubmissionRelayInfo(nil)
			info.UserId = user.Id
			info.OriginModelName = "document-model"
			info.UserGroup = "default"
			info.UsingGroup = "default"
			info.IsPlayground = true
			info.UserSetting.BillingPreference = "wallet_only"
			info.PublicTaskID = model.GenerateTaskID()
			info.LockedChannel = &ch
			outcome, taskErr := executeTaskSubmission(c, info)
			require.Nil(t, taskErr)
			require.NotNil(t, outcome)
			want := common.QuotaRound(tc.count * 0.01 * common.QuotaPerUnit)
			assert.Equal(t, want, outcome.Result.Quota)
			assert.Equal(t, want, info.PriceData.Quota)
			var stored model.Task
			require.NoError(t, db.Where("task_id = ?", info.PublicTaskID).First(&stored).Error)
			assert.Equal(t, want, stored.Quota)
			assert.Equal(t, model.TaskStatus(tc.status), stored.Status)
			assert.Positive(t, stored.FinishTime)
			assert.Equal(t, float64(4), info.TieredBillingSnapshot.EstimatedQuotaBeforeGroup/(0.01*common.QuotaPerUnit))
			if tc.status == "SUCCESS" {
				assert.Equal(t, tc.count, stored.PrivateData.BillingContext.TieredSnapshot.UsageFacts["units"])
			}
			var updated model.User
			require.NoError(t, db.First(&updated, user.Id).Error)
			assert.Equal(t, initial-want, updated.Quota)
			assert.Equal(t, want, updated.UsedQuota)
			var logs []model.Log
			require.NoError(t, db.Where("user_id = ?", user.Id).Find(&logs).Error)
			require.Len(t, logs, 1)
			assert.Equal(t, want, logs[0].Quota)
			var other map[string]any
			require.NoError(t, common.UnmarshalJsonStr(logs[0].Other, &other))
			if tc.status == "SUCCESS" {
				assert.Equal(t, tc.count, other["usage_facts"].(map[string]any)["units"])
			}
			assert.False(t, c.Writer.Written(), "presentation must follow persistence and settlement")
			require.NoError(t, info.Billing.Settle(want))
			info.Billing.Refund(c)
			require.NoError(t, db.First(&updated, user.Id).Error)
			assert.Equal(t, initial-want, updated.Quota, "terminal settlement is idempotent")
		})
	}
}

// Past the cap of waiting submissions a request is answered busy before it is
// charged or sent upstream, and the client is told when to try again.
func TestTaskSubmissionPastTheWaitingCapIsAnsweredBusy(t *testing.T) {
	require.NoError(t, i18n.Init())
	db, dialect := openTaskDialectDatabase(t, &model.User{}, &model.Channel{}, &model.Task{}, &model.Log{})
	oldDB, oldLogDB := model.DB, model.LOG_DB
	oldMain, oldLog := common.MainDatabaseType(), common.LogDatabaseType()
	oldRedis, oldMemory, oldBatch := common.RedisEnabled, common.MemoryCacheEnabled, common.BatchUpdateEnabled
	model.DB, model.LOG_DB = db, db
	common.SetDatabaseTypes(dialect, dialect)
	common.RedisEnabled, common.MemoryCacheEnabled, common.BatchUpdateEnabled = false, false, false
	guard := system_setting.GetTaskSubmitGuardSettings()
	oldGuard := *guard
	*guard = system_setting.TaskSubmitGuardSettings{Mode: system_setting.TaskSubmitGuardEnforce, MaxPending: 1, RetryAfterSeconds: 90}
	t.Cleanup(func() {
		model.DB, model.LOG_DB = oldDB, oldLogDB
		common.SetDatabaseTypes(oldMain, oldLog)
		common.RedisEnabled, common.MemoryCacheEnabled, common.BatchUpdateEnabled = oldRedis, oldMemory, oldBatch
		*guard = oldGuard
	})

	withTieredBillingConfig(t, map[string]string{"busy-model": "tiered_expr"}, map[string]string{"busy-model": `tier("base", u("units") * 0.01)`})
	const source = `
export const meta={apiVersion:1,key:"busy-guard",name:"Busy guard",version:"1.0.0",author:{name:"Test"},models:["busy-model"],fetchMode:"per_task",usageSchema:{units:{type:"number",unit:"count"}}};
export function buildSubmitRequest(ctx){return {url:ctx.baseUrl+"/submit",body:ctx.requestBody};}
export function parseSubmitResponse(ctx,resp){return {taskId:"vendor-job",taskData:resp.body};}
export function extractUsage(){return {units:4};}
export function parseTaskResult(){return {status:"QUEUED"};}
export function buildQueryRequest(ctx){return {url:ctx.baseUrl+"/query"};}
`
	plugin, err := pluginruntime.CompilePlugin(source, pluginruntime.Options{})
	require.NoError(t, err)
	upstreamCalls := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		upstreamCalls++
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":"vendor-job"}`))
	}))
	defer server.Close()

	// One submission of the model is already waiting for its upstream task ID.
	waiting, busyErr := service.AcquireTaskSubmitSlot(constant.TaskPlatform("busy-guard"), "busy-model")
	require.Nil(t, busyErr)
	defer waiting.Release()

	initial := int(20 * common.QuotaPerUnit)
	user := model.User{Username: "busy_user", AffCode: "busy_aff", Quota: initial}
	require.NoError(t, db.Create(&user).Error)
	ch := model.Channel{Name: "busy provider", Type: constant.ChannelTypeTaskPlugin}
	require.NoError(t, db.Create(&ch).Error)
	c := taskSubmissionTestContext()
	c.Set("group", "default")
	c.Set("username", user.Username)
	c.Set("task_request", map[string]any{"model": "busy-model"})
	c.Set(pluginruntime.ContextKeyPinnedPlugin, pluginruntime.PinnedPlugin{Plugin: plugin})
	common.SetContextKey(c, constant.ContextKeyOriginalModel, "busy-model")
	common.SetContextKey(c, constant.ContextKeyChannelBaseUrl, server.URL)
	common.SetContextKey(c, constant.ContextKeyChannelId, ch.Id)
	common.SetContextKey(c, constant.ContextKeyChannelType, ch.Type)
	info := taskSubmissionRelayInfo(nil)
	info.UserId = user.Id
	info.OriginModelName = "busy-model"
	info.UserGroup = "default"
	info.IsPlayground = true
	info.UsingGroup = "default"
	info.UserSetting.BillingPreference = "wallet_only"
	info.PublicTaskID = model.GenerateTaskID()
	info.LockedChannel = &ch

	outcome, taskErr := executeTaskSubmission(c, info)
	assert.Nil(t, outcome)
	require.NotNil(t, taskErr)
	assert.Equal(t, service.TaskSubmitBusyCode, taskErr.Code)
	assert.Equal(t, 0, upstreamCalls)
	var updated model.User
	require.NoError(t, db.First(&updated, user.Id).Error)
	assert.Equal(t, initial, updated.Quota)
	var tasks int64
	require.NoError(t, db.Model(&model.Task{}).Count(&tasks).Error)
	assert.Zero(t, tasks)

	respondTaskSubmissionError(c, taskErr)
	assert.Equal(t, http.StatusServiceUnavailable, c.Writer.Status())
	assert.Equal(t, "90", c.Writer.Header().Get("Retry-After"))
	assert.Equal(t, "service_busy", taskErr.Code)

	// Once the waiting submission is answered, the next request goes through.
	waiting.Release()
	c = taskSubmissionTestContext()
	c.Set("group", "default")
	c.Set("username", user.Username)
	c.Set("task_request", map[string]any{"model": "busy-model"})
	c.Set(pluginruntime.ContextKeyPinnedPlugin, pluginruntime.PinnedPlugin{Plugin: plugin})
	common.SetContextKey(c, constant.ContextKeyOriginalModel, "busy-model")
	common.SetContextKey(c, constant.ContextKeyChannelBaseUrl, server.URL)
	common.SetContextKey(c, constant.ContextKeyChannelId, ch.Id)
	common.SetContextKey(c, constant.ContextKeyChannelType, ch.Type)
	info.Billing = nil
	info.PublicTaskID = model.GenerateTaskID()
	outcome, taskErr = executeTaskSubmission(c, info)
	require.Nil(t, taskErr)
	require.NotNil(t, outcome)
	assert.Equal(t, 1, upstreamCalls)
}

// Our empty wallet at the supplier: the first submission reaches it once and is
// not retried, later ones are answered locally with Retry-After until the pause
// ends, and nothing is charged.
func TestUpstreamWalletRefusalPausesTheChannel(t *testing.T) {
	require.NoError(t, i18n.Init())
	db, dialect := openTaskDialectDatabase(t, &model.User{}, &model.Channel{}, &model.Task{}, &model.Log{})
	oldDB, oldLogDB := model.DB, model.LOG_DB
	oldMain, oldLog := common.MainDatabaseType(), common.LogDatabaseType()
	oldRedis, oldMemory, oldBatch, oldRetry := common.RedisEnabled, common.MemoryCacheEnabled, common.BatchUpdateEnabled, common.RetryTimes
	model.DB, model.LOG_DB = db, db
	common.SetDatabaseTypes(dialect, dialect)
	common.RedisEnabled, common.MemoryCacheEnabled, common.BatchUpdateEnabled, common.RetryTimes = false, false, false, 2
	t.Cleanup(func() {
		model.DB, model.LOG_DB = oldDB, oldLogDB
		common.SetDatabaseTypes(oldMain, oldLog)
		common.RedisEnabled, common.MemoryCacheEnabled, common.BatchUpdateEnabled, common.RetryTimes = oldRedis, oldMemory, oldBatch, oldRetry
	})

	withTieredBillingConfig(t, map[string]string{"wallet-model": "tiered_expr"}, map[string]string{"wallet-model": `tier("base", u("units") * 0.01)`})
	const source = `
export const meta={apiVersion:1,key:"wallet-empty",name:"Wallet empty",version:"1.0.0",author:{name:"Test"},models:["wallet-model"],fetchMode:"per_task",usageSchema:{units:{type:"number",unit:"count"}}};
export function buildSubmitRequest(ctx){return {url:ctx.baseUrl+"/submit",body:ctx.requestBody};}
export function parseSubmitResponse(ctx,resp){return {taskId:"vendor-job",taskData:resp.body};}
export function extractUsage(){return {units:4};}
export function parseTaskResult(){return {status:"QUEUED"};}
export function buildQueryRequest(ctx){return {url:ctx.baseUrl+"/query"};}
`
	plugin, err := pluginruntime.CompilePlugin(source, pluginruntime.Options{})
	require.NoError(t, err)
	upstreamCalls := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		upstreamCalls++
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusPaymentRequired)
		_, _ = w.Write([]byte(`{"success":false,"code":"INSUFFICIENT_BALANCE","message":"余额不足","detail":null}`))
	}))
	defer server.Close()

	initial := int(20 * common.QuotaPerUnit)
	user := model.User{Username: "wallet_user", AffCode: "wallet_aff", Quota: initial}
	require.NoError(t, db.Create(&user).Error)
	ch := model.Channel{Name: "wallet provider", Type: constant.ChannelTypeTaskPlugin}
	require.NoError(t, db.Create(&ch).Error)
	t.Cleanup(func() { service.ClearUpstreamWalletBreaker(ch.Id) })
	submit := func() (*gin.Context, *dto.TaskError) {
		c := taskSubmissionTestContext()
		c.Set("group", "default")
		c.Set("username", user.Username)
		c.Set("task_request", map[string]any{"model": "wallet-model"})
		c.Set(pluginruntime.ContextKeyPinnedPlugin, pluginruntime.PinnedPlugin{Plugin: plugin})
		common.SetContextKey(c, constant.ContextKeyOriginalModel, "wallet-model")
		common.SetContextKey(c, constant.ContextKeyChannelBaseUrl, server.URL)
		common.SetContextKey(c, constant.ContextKeyChannelId, ch.Id)
		common.SetContextKey(c, constant.ContextKeyChannelType, ch.Type)
		info := taskSubmissionRelayInfo(nil)
		info.UserId = user.Id
		info.OriginModelName = "wallet-model"
		info.UserGroup = "default"
		info.IsPlayground = true
		info.UsingGroup = "default"
		info.UserSetting.BillingPreference = "wallet_only"
		info.PublicTaskID = model.GenerateTaskID()
		info.LockedChannel = &ch
		outcome, taskErr := executeTaskSubmission(c, info)
		assert.Nil(t, outcome)
		return c, taskErr
	}

	c, taskErr := submit()
	require.NotNil(t, taskErr)
	assert.Equal(t, 1, upstreamCalls, "the same wallet would refuse a retry")
	respondTaskSubmissionError(c, taskErr)
	assert.Equal(t, "180", c.Writer.Header().Get("Retry-After"))
	assert.Equal(t, "service_cannot_process", taskErr.Code)

	c, taskErr = submit()
	require.NotNil(t, taskErr)
	assert.Equal(t, 1, upstreamCalls, "a paused channel is not called")
	assert.Equal(t, service.UpstreamWalletEmptyCode, taskErr.Code)
	respondTaskSubmissionError(c, taskErr)
	assert.Equal(t, http.StatusServiceUnavailable, c.Writer.Status())
	assert.Equal(t, "180", c.Writer.Header().Get("Retry-After"))
	assert.Equal(t, "service_cannot_process", taskErr.Code)

	// The refund of the first submission's pre-consumed quota runs asynchronously.
	assert.Eventually(t, func() bool {
		var updated model.User
		return db.First(&updated, user.Id).Error == nil && updated.Quota == initial
	}, 2*time.Second, 10*time.Millisecond)

	// A topped-up wallet read by the balance monitor ends the pause at once.
	service.ClearUpstreamWalletBreaker(ch.Id)
	_, taskErr = submit()
	require.NotNil(t, taskErr)
	assert.Equal(t, 2, upstreamCalls)
}

func TestAcceptedSubmitStreamNeverRetries(t *testing.T) {
	c := taskSubmissionTestContext()
	assert.Equal(t, service.PolicyDecision{Action: "stop", Reason: "task_accepted", Source: "system"}, decideTaskRetry(c, &dto.TaskError{StatusCode: 502, LocalError: true, NoRetry: true}, 3))
	// A connected submission without an answer may have been accepted too.
	assert.Equal(t, service.PolicyDecision{Action: "stop", Reason: "system_retry_exclusion", Source: "system"}, decideTaskRetry(c, &dto.TaskError{Code: "do_request_failed", StatusCode: http.StatusGatewayTimeout}, 3))
	assert.Equal(t, "retry", decideTaskRetry(c, &dto.TaskError{Code: "do_request_failed", StatusCode: http.StatusBadGateway}, 3).Action, "never connected")
	// A balance refusal, ours at the supplier or the customer's, repeats on every attempt.
	assert.Equal(t, service.PolicyDecision{Action: "stop", Reason: "upstream_wallet_empty", Source: "system"}, decideTaskRetry(c, &dto.TaskError{Code: "fail_to_fetch_task", StatusCode: http.StatusPaymentRequired}, 3))
	assert.Equal(t, service.PolicyDecision{Action: "stop", Reason: "insufficient_user_quota", Source: "system"}, decideTaskRetry(c, &dto.TaskError{Code: "insufficient_user_quota", StatusCode: http.StatusForbidden}, 3))
	// A refusal of the customer's own content repeats too, and a replay would
	// answer with the supplier's idempotency conflict instead of the cause.
	customerError := service.PolicyDecision{Action: "stop", Reason: "customer_error", Source: "system"}
	assert.Equal(t, customerError, decideTaskRetry(c, &dto.TaskError{Code: "bad_response_status_code", StatusCode: http.StatusUnprocessableEntity,
		Message: `{"error":{"message":"输入内容或生成结果未通过安全审核，请修改提示词或更换参考素材后重试。","code":"prompt_blocked"}}`}, 3))
	assert.Equal(t, customerError, decideTaskRetry(c, &dto.TaskError{Code: "bad_response_status_code", StatusCode: http.StatusBadGateway,
		Message: "plugin maxforai@1.9.1 hook parseSubmitResponse failed: Error: 输入内容或生成结果未通过安全审核，请修改提示词或更换参考素材后重试。"}, 3))
	assert.Equal(t, customerError, decideTaskRetry(c, &dto.TaskError{Code: "bad_response_status_code", StatusCode: http.StatusBadGateway,
		Message: "[user_error:material_unreachable] 读不到参考视频的时长"}, 3))
	assert.Equal(t, customerError, decideTaskRetry(c, &dto.TaskError{Code: "bad_response_status_code", StatusCode: http.StatusBadGateway,
		Message: "plugin fenglang@1.16.0 hook parseSubmitResponse failed: Error: 参考图无法访问：第 1 张参考图（域名 a.dev）。这个地址在我们这边打不开（连接被重置 / 传输中断）"}, 3))
	assert.Equal(t, "retry", decideTaskRetry(c, &dto.TaskError{Code: "bad_response_status_code", StatusCode: http.StatusBadGateway, Message: "error code: 502"}, 3).Action, "a supplier fault is still retried")
	assert.Equal(t, "retry", decideTaskRetry(c, &dto.TaskError{Code: "bad_response_status_code", StatusCode: http.StatusUnprocessableEntity, Message: "unknown refusal"}, 3).Action, "an unrecognized refusal is still retried")
}

// Local task rejections carry a message but no cause; the response and the
// decision record must still be produced.
func TestRespondTaskSubmissionErrorWithoutCause(t *testing.T) {
	previousErrorLog := constant.ErrorLogEnabled
	constant.ErrorLogEnabled = false
	t.Cleanup(func() { constant.ErrorLogEnabled = previousErrorLog })
	c := taskSubmissionTestContext()
	taskErr := &dto.TaskError{Code: "get_channel_failed", Message: "no channel", StatusCode: http.StatusServiceUnavailable, LocalError: true}
	require.NotPanics(t, func() { respondTaskSubmissionError(c, taskErr) })
	assert.Equal(t, http.StatusServiceUnavailable, c.Writer.Status())
	events := service.RequestPolicy(c).Events()
	require.Len(t, events, 1)
	assert.Equal(t, service.PolicyDecision{Action: "stop", Reason: "request_failed", Source: "system"}, events[0].Decision)
	assert.Equal(t, http.StatusServiceUnavailable, events[0].Status)
	assert.Equal(t, service.PolicyDecision{Action: "stop", Reason: "local_rejection", Source: "system"}, decideTaskRetry(c, &dto.TaskError{StatusCode: http.StatusForbidden, LocalError: true, Message: "billing"}, 2), "local errors stop once the status rules do not force a retry")
}

func TestExecuteTaskSubmissionRefundsWhenFinalReserveFails(t *testing.T) {
	events := []string{}
	setupTaskSubmissionDatabase(t, true, &events)
	billing := &taskSubmissionTestBilling{events: &events, reserveErr: errors.New("insufficient funds")}
	c := taskSubmissionTestContext()
	info := taskSubmissionRelayInfo(billing)
	outcome, taskErr := executeTaskSubmissionWith(c, info, func(*gin.Context, *relaycommon.RelayInfo) (*relay.TaskSubmitResult, *dto.TaskError) {
		return &relay.TaskSubmitResult{Platform: "plugin", Quota: 600, Immediate: &relaycommon.TaskInfo{Status: "SUCCESS"}}, nil
	})
	require.Nil(t, outcome)
	require.NotNil(t, taskErr)
	assert.Equal(t, http.StatusForbidden, taskErr.StatusCode)
	assert.Equal(t, []string{"reserve", "refund"}, events)
	assert.Equal(t, 1, billing.refunds)
	assert.False(t, c.Writer.Written())
}

// A submission the client stopped waiting for keeps one row under the public
// task ID: queued while the upstream holds the request, then completed or
// failed by the submission itself, and billed or refunded exactly once.
func TestSlowTaskSubmissionGoesOnWithoutItsClient(t *testing.T) {
	for _, tc := range []struct {
		name string
		// disconnect makes the client leave instead of waiting for the answer.
		disconnect   bool
		submitFails  bool
		wantAnswered bool
		wantStatus   model.TaskStatus
		wantEvents   []string
	}{
		{name: "answered then accepted", wantAnswered: true, wantStatus: model.TaskStatusNotStart, wantEvents: []string{"insert", "reserve", "settle"}},
		{name: "answered then refused", submitFails: true, wantAnswered: true, wantStatus: model.TaskStatusFailure, wantEvents: []string{"insert", "refund"}},
		{name: "client left then accepted", disconnect: true, wantStatus: model.TaskStatusNotStart, wantEvents: []string{"insert", "reserve", "settle"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			database, _ := openTaskDialectDatabase(t, &model.Task{}, &model.Log{}, &model.User{})
			events := make([]string, 0, 3)
			require.NoError(t, database.Callback().Create().Before("gorm:create").Register("test:task-ack-order", func(tx *gorm.DB) {
				if _, ok := tx.Statement.Model.(*model.Task); ok {
					events = append(events, "insert")
				}
			}))
			previousDB, previousLogDB := model.DB, model.LOG_DB
			previousRetry, previousLogConsume, previousRedis := common.RetryTimes, common.LogConsumeEnabled, common.RedisEnabled
			model.DB, model.LOG_DB = database, database
			common.RetryTimes, common.LogConsumeEnabled, common.RedisEnabled = 0, false, false
			t.Cleanup(func() {
				model.DB, model.LOG_DB = previousDB, previousLogDB
				common.RetryTimes, common.LogConsumeEnabled, common.RedisEnabled = previousRetry, previousLogConsume, previousRedis
			})

			billing := &taskSubmissionTestBilling{events: &events}
			recorder := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(recorder)
			c.Set("id", 1)
			c.Set(pluginruntime.ContextKeyPinnedEndpoint, pluginruntime.PinnedEndpoint{
				Protocol:  "openai_video",
				Operation: pluginruntime.HostProtocolOperation{Name: "create"},
			})
			clientContext, leave := context.WithCancel(context.Background())
			t.Cleanup(leave)
			c.Request = httptest.NewRequest(http.MethodPost, "/v1/videos", strings.NewReader(`{}`)).WithContext(clientContext)
			info := taskSubmissionRelayInfo(billing)
			ackAfter := 10 * time.Millisecond
			if tc.disconnect {
				ackAfter = time.Hour
			}

			outcome, taskErr, answered := submitTaskWithAck(c, info, func(c *gin.Context, info *relaycommon.RelayInfo) (*relay.TaskSubmitResult, *dto.TaskError) {
				info.BeforeUpstreamSubmit(constant.TaskPlatform("plugin"))
				if tc.disconnect {
					leave()
				}
				// The upstream holds the request until the queued row exists.
				require.Eventually(t, func() bool {
					var count int64
					return database.Model(&model.Task{}).Where("task_id = ?", "task_public").Count(&count).Error == nil && count == 1
				}, 2*time.Second, 5*time.Millisecond)
				require.NoError(t, c.Request.Context().Err(), "the submission must outlive its client")
				if tc.submitFails {
					return nil, service.TaskErrorWrapperLocal(errors.New("upstream refused the order"), "plugin_request_invalid", http.StatusBadRequest)
				}
				return &relay.TaskSubmitResult{UpstreamTaskID: "upstream_private", Platform: constant.TaskPlatform("plugin")}, nil
			}, ackAfter)

			assert.Equal(t, tc.wantAnswered, answered)
			assert.Equal(t, tc.submitFails, taskErr != nil)
			assert.Equal(t, !tc.submitFails, outcome != nil)
			assert.Equal(t, tc.wantEvents, events)
			if tc.wantAnswered {
				assert.Equal(t, strconv.Itoa(len(recorder.Body.Bytes())), recorder.Header().Get("Content-Length"))
				assert.Contains(t, recorder.Body.String(), `"id":"task_public"`)
				assert.Contains(t, recorder.Body.String(), `"status":"queued"`)
			}
			var tasks []model.Task
			require.NoError(t, database.Where("task_id = ?", "task_public").Find(&tasks).Error)
			require.Len(t, tasks, 1)
			task := tasks[0]
			assert.Equal(t, tc.wantStatus, task.Status)
			assert.False(t, task.PrivateData.SubmissionPending)
			if tc.submitFails {
				assert.Equal(t, "[user_error:invalid_format] upstream refused the order", task.FailReason)
				assert.Zero(t, task.Quota)
				return
			}
			assert.Equal(t, "upstream_private", task.PrivateData.UpstreamTaskID)
		})
	}
}

// A client that leaves before the upstream request is sent cancels the
// submission as before: nothing was ordered and nothing is saved.
func TestTaskSubmissionStopsWhenItsClientLeavesBeforeTheUpstreamRequest(t *testing.T) {
	events := make([]string, 0, 1)
	database := setupTaskSubmissionDatabase(t, true, &events)
	billing := &taskSubmissionTestBilling{events: &events}
	c := taskSubmissionTestContext()
	clientContext, leave := context.WithCancel(c.Request.Context())
	c.Request = c.Request.WithContext(clientContext)

	_, taskErr, answered := submitTaskWithAck(c, taskSubmissionRelayInfo(billing), func(c *gin.Context, _ *relaycommon.RelayInfo) (*relay.TaskSubmitResult, *dto.TaskError) {
		leave()
		<-c.Request.Context().Done()
		return nil, service.TaskErrorWrapperLocal(c.Request.Context().Err(), "do_request_failed", http.StatusInternalServerError)
	}, time.Hour)

	assert.False(t, answered)
	require.NotNil(t, taskErr)
	assert.Equal(t, "request_cancelled", taskErr.Code)
	assert.Equal(t, []string{"refund"}, events)
	var count int64
	require.NoError(t, database.Model(&model.Task{}).Count(&count).Error)
	assert.Zero(t, count)
}

func TestThrottledBalanceRefusalKeepsTheBalanceMessage(t *testing.T) {
	require.NoError(t, i18n.Init())
	previousErrorLog := constant.ErrorLogEnabled
	constant.ErrorLogEnabled = false
	t.Cleanup(func() { constant.ErrorLogEnabled = previousErrorLog })
	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/video/generations", nil)

	taskErr := service.TaskErrorWrapperLocal(errors.New("Your balance is too low. Please top up and try again."), service.BalanceRefusalThrottledCode, http.StatusTooManyRequests)
	respondTaskSubmissionError(c, taskErr)

	assert.Equal(t, http.StatusTooManyRequests, recorder.Code)
	assert.Equal(t, "balance_insufficient", taskErr.Code)
	assert.Contains(t, recorder.Body.String(), "balance_insufficient")
	assert.NotContains(t, taskErr.Message, "saturated")
}

// A supplier plugin that refuses a request before sending it, such as a
// resolution its supplier does not sell, hands the request to another
// supplier's line of the model without using up a retry. A refusal no other
// line takes, or a rejection that is not the plugin's, stays with the caller.
func TestTaskRequestMovesToAnotherLineWhenItsPluginRefusesIt(t *testing.T) {
	require.NoError(t, i18n.Init())
	previousMemory, previousRetry, previousLog, previousRedis := common.MemoryCacheEnabled, common.RetryTimes, common.LogConsumeEnabled, common.RedisEnabled
	common.MemoryCacheEnabled, common.RetryTimes, common.LogConsumeEnabled, common.RedisEnabled = true, 0, false, false
	t.Cleanup(func() {
		common.MemoryCacheEnabled, common.RetryTimes, common.LogConsumeEnabled, common.RedisEnabled = previousMemory, previousRetry, previousLog, previousRedis
	})

	for _, tc := range []struct {
		name     string
		refusing []int
		code     string
		served   []int
		wantErr  string
		// wallet refuses with the supplier's answer for our empty wallet.
		wallet bool
	}{
		{name: "another line takes what the first plugin refused", refusing: []int{1}, code: "plugin_request_invalid", served: []int{1, 2}},
		{name: "usage the first plugin refused moves too", refusing: []int{1}, code: "plugin_usage_invalid", served: []int{1, 2}},
		{name: "every line refuses", refusing: []int{1, 2}, code: "plugin_request_invalid", served: []int{1, 2}, wantErr: "plugin_request_invalid"},
		{name: "a rejection that is not the plugin's stays", refusing: []int{1}, code: "model_price_error", served: []int{1}, wantErr: "model_price_error"},
		{name: "our empty wallet at one supplier moves to another line", refusing: []int{1}, wallet: true, served: []int{1, 2}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			events := make([]string, 0, 3)
			database := setupTaskSubmissionDatabase(t, true, &events)
			require.NoError(t, database.AutoMigrate(&model.Channel{}, &model.Ability{}))
			for _, id := range []int{1, 2} {
				priority := int64(10 - id)
				channel := &model.Channel{Id: id, Type: constant.ChannelTypeOpenAI, Key: "k", Status: common.ChannelStatusEnabled,
					Name: fmt.Sprintf("line %d", id), Group: "default", Models: "fit-model", Priority: &priority}
				require.NoError(t, database.Create(channel).Error)
				require.NoError(t, channel.AddAbilities(nil))
			}
			model.InitChannelCache()
			c := taskSubmissionTestContext()
			common.SetContextKey(c, constant.ContextKeyUsingGroup, "default")
			info := taskSubmissionRelayInfo(&taskSubmissionTestBilling{events: &events})
			info.LockedChannel = nil
			info.OriginModelName = "fit-model"
			info.TokenGroup = "default"

			served := make([]int, 0, 2)
			outcome, taskErr := executeTaskSubmissionWith(c, info, func(c *gin.Context, _ *relaycommon.RelayInfo) (*relay.TaskSubmitResult, *dto.TaskError) {
				id := common.GetContextKeyInt(c, constant.ContextKeyChannelId)
				served = append(served, id)
				if slices.Contains(tc.refusing, id) && tc.wallet {
					t.Cleanup(func() { service.ClearUpstreamWalletBreaker(id) })
					return nil, &dto.TaskError{Code: "fail_to_fetch_task", StatusCode: http.StatusPaymentRequired,
						Message: `{"success":false,"code":"INSUFFICIENT_BALANCE","message":"余额不足","detail":null}`}
				}
				if slices.Contains(tc.refusing, id) {
					return nil, service.TaskErrorWrapperLocal(errors.New("fit-model resolution must be one of 720p, 1080p"), tc.code, http.StatusBadRequest)
				}
				return &relay.TaskSubmitResult{UpstreamTaskID: "upstream", Platform: constant.TaskPlatform("plugin")}, nil
			})

			assert.Equal(t, tc.served, served)
			if tc.wantErr == "" {
				require.Nil(t, taskErr)
				require.NotNil(t, outcome)
				return
			}
			assert.Nil(t, outcome)
			require.NotNil(t, taskErr)
			assert.Equal(t, tc.wantErr, taskErr.Code)
		})
	}
}

// A request paid with video cards keeps its cards when the task is stored,
// with no quota on the task, and gets them back when the supplier refuses it.
func TestExecuteTaskSubmissionPaidWithVideoCards(t *testing.T) {
	database, _ := openTaskDialectDatabase(t, &model.Task{}, &model.Log{}, &model.User{}, &model.VideoCardBatch{}, &model.VideoCardLog{})
	previousDB, previousLogDB := model.DB, model.LOG_DB
	previousRetry, previousErrorLog, previousRedis := common.RetryTimes, constant.ErrorLogEnabled, common.RedisEnabled
	previousLogConsume := common.LogConsumeEnabled
	model.DB, model.LOG_DB = database, database
	common.RetryTimes, constant.ErrorLogEnabled, common.RedisEnabled, common.LogConsumeEnabled = 0, false, false, false
	t.Cleanup(func() {
		model.DB, model.LOG_DB = previousDB, previousLogDB
		common.RetryTimes, constant.ErrorLogEnabled, common.RedisEnabled = previousRetry, previousErrorLog, previousRedis
		common.LogConsumeEnabled = previousLogConsume
	})
	require.NoError(t, database.Create(&model.User{Id: 1, Username: "card-user", Password: "password", AffCode: "card-user", Status: common.UserStatusEnabled}).Error)
	_, err := model.GrantVideoCards(1, 3, true, 0, "gift")
	require.NoError(t, err)
	cardsLeft := func() int {
		cards, err := model.CountVideoCards(1, true)
		require.NoError(t, err)
		return cards
	}
	cardRequest := func(taskID string, cards int) (*gin.Context, *relaycommon.RelayInfo) {
		c := taskSubmissionTestContext()
		c.Set("id", 1)
		info := taskSubmissionRelayInfo(nil)
		info.PublicTaskID = taskID
		info.IsPlayground = true
		require.Nil(t, service.PreConsumeVideoCards(c, info, cards, "1080p"))
		return c, info
	}

	c, info := cardRequest("task_cards_kept", 2)
	require.Equal(t, 1, cardsLeft())
	outcome, taskErr := executeTaskSubmissionWith(c, info, func(*gin.Context, *relaycommon.RelayInfo) (*relay.TaskSubmitResult, *dto.TaskError) {
		// The price the request would have cost in quota is not charged.
		return &relay.TaskSubmitResult{UpstreamTaskID: "upstream_kept", Platform: constant.TaskPlatform("plugin"), Quota: 5000}, nil
	})
	require.Nil(t, taskErr)
	require.NotNil(t, outcome)
	var stored model.Task
	require.NoError(t, database.Where("task_id = ?", "task_cards_kept").First(&stored).Error)
	assert.Zero(t, stored.Quota)
	assert.Equal(t, service.BillingSourceVideoCard, stored.PrivateData.BillingSource)
	assert.Equal(t, 2, stored.PrivateData.VideoCards)
	assert.Zero(t, stored.PrivateData.VideoCardsRefunded)
	assert.Equal(t, 1, cardsLeft(), "a stored task keeps its cards")

	c, info = cardRequest("task_cards_back", 1)
	require.Zero(t, cardsLeft())
	_, taskErr = executeTaskSubmissionWith(c, info, func(*gin.Context, *relaycommon.RelayInfo) (*relay.TaskSubmitResult, *dto.TaskError) {
		return nil, service.TaskErrorWrapperLocal(errors.New("the supplier refused the request"), "plugin_request_invalid", http.StatusBadRequest)
	})
	require.NotNil(t, taskErr)
	require.Eventually(t, func() bool { return cardsLeft() == 1 }, 5*time.Second, 20*time.Millisecond, "a refused request returns its cards")

	c = taskSubmissionTestContext()
	info = taskSubmissionRelayInfo(nil)
	info.PublicTaskID = "task_cards_short"
	info.IsPlayground = true
	short := service.PreConsumeVideoCards(c, info, 2, "1080p")
	require.NotNil(t, short)
	assert.Equal(t, service.VideoCardsInsufficientCode, short.Code)
	assert.Nil(t, info.Billing, "a request without enough cards takes none")
	assert.Equal(t, 1, cardsLeft())
	// The error log keeps the refusal's own code and counts, as a rejection of
	// the gateway and not a failure of the line chosen before the charge.
	logged := taskSubmissionAPIError(short)
	assert.Equal(t, service.VideoCardsInsufficientCode, string(logged.GetErrorCode()))
	assert.Equal(t, "new_api_error", string(logged.GetErrorType()))
	assert.Equal(t, http.StatusForbidden, logged.StatusCode)
	assert.Contains(t, logged.Error(), "2 needed, 1 held")
}
