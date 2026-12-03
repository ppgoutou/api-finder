package controller

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func setupTaskIdempotencyTest(t *testing.T) {
	t.Helper()
	db, dialect := openTaskDialectDatabase(t, &model.Task{})
	oldDB, oldLogDB := model.DB, model.LOG_DB
	oldMain, oldLog := common.MainDatabaseType(), common.LogDatabaseType()
	oldRedis := common.RedisEnabled
	model.DB, model.LOG_DB = db, db
	common.SetDatabaseTypes(dialect, dialect)
	common.RedisEnabled = false
	memoryTaskIdempotency.records = map[string]taskIdempotencyRecord{}
	t.Cleanup(func() {
		model.DB, model.LOG_DB = oldDB, oldLogDB
		common.SetDatabaseTypes(oldMain, oldLog)
		common.RedisEnabled = oldRedis
		memoryTaskIdempotency.records = map[string]taskIdempotencyRecord{}
	})
}

func idempotentTaskRequest(key string, body string) (*gin.Context, *httptest.ResponseRecorder) {
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/videos", strings.NewReader(body))
	if key != "" {
		c.Request.Header.Set(TaskIdempotencyHeader, key)
	}
	return c, recorder
}

func idempotentTaskRelayInfo(userID int) *relaycommon.RelayInfo {
	return &relaycommon.RelayInfo{UserId: userID, TaskRelayInfo: &relaycommon.TaskRelayInfo{}}
}

func saveIdempotentTask(t *testing.T, userID int, taskID string, status model.TaskStatus) {
	t.Helper()
	task := &model.Task{TaskID: taskID, UserId: userID, Platform: constant.TaskPlatform("fenglang"), Status: status, SubmitTime: time.Now().Unix()}
	require.NoError(t, model.DB.Create(task).Error)
}

func TestTaskSubmissionWithoutIdempotencyKeyIsNotTracked(t *testing.T) {
	setupTaskIdempotencyTest(t)
	c, _ := idempotentTaskRequest("", `{"model":"m"}`)
	info := idempotentTaskRelayInfo(1)

	claim, handled := beginTaskIdempotency(c, info)

	assert.Nil(t, claim)
	assert.False(t, handled)
	assert.Empty(t, info.PublicTaskID)
}

func TestResentIdempotencyKeyAnswersWithTheTaskTheFirstRequestCreated(t *testing.T) {
	setupTaskIdempotencyTest(t)
	c, _ := idempotentTaskRequest("order-1", `{"model":"m"}`)
	first := idempotentTaskRelayInfo(7)
	claim, handled := beginTaskIdempotency(c, first)
	require.False(t, handled)
	require.NotNil(t, claim)
	require.NotEmpty(t, first.PublicTaskID)
	saveIdempotentTask(t, 7, first.PublicTaskID, model.TaskStatusInProgress)
	claim.finish(false)

	c, recorder := idempotentTaskRequest("order-1", `{"model":"m"}`)
	again := idempotentTaskRelayInfo(7)
	claim, handled = beginTaskIdempotency(c, again)

	assert.Nil(t, claim)
	assert.True(t, handled)
	assert.Equal(t, http.StatusOK, recorder.Code)
	assert.Equal(t, "true", recorder.Header().Get("Idempotent-Replayed"))
	assert.Contains(t, recorder.Body.String(), `"task_id":"`+first.PublicTaskID+`"`)
	assert.Contains(t, recorder.Body.String(), `"status":"in_progress"`)
}

func TestIdempotencyKeyReusedWithAnotherBodyIsRejected(t *testing.T) {
	setupTaskIdempotencyTest(t)
	c, _ := idempotentTaskRequest("order-1", `{"model":"m","prompt":"a"}`)
	_, handled := beginTaskIdempotency(c, idempotentTaskRelayInfo(7))
	require.False(t, handled)

	c, recorder := idempotentTaskRequest("order-1", `{"model":"m","prompt":"b"}`)
	_, handled = beginTaskIdempotency(c, idempotentTaskRelayInfo(7))

	assert.True(t, handled)
	assert.Equal(t, http.StatusUnprocessableEntity, recorder.Code)
	assert.Contains(t, recorder.Body.String(), "idempotency_key_reused")
}

func TestIdempotencyKeyStillBeingSubmittedAnswersConflict(t *testing.T) {
	setupTaskIdempotencyTest(t)
	c, _ := idempotentTaskRequest("order-1", `{"model":"m"}`)
	_, handled := beginTaskIdempotency(c, idempotentTaskRelayInfo(7))
	require.False(t, handled)

	c, recorder := idempotentTaskRequest("order-1", `{"model":"m"}`)
	_, handled = beginTaskIdempotency(c, idempotentTaskRelayInfo(7))

	assert.True(t, handled)
	assert.Equal(t, http.StatusConflict, recorder.Code)
	assert.Equal(t, "5", recorder.Header().Get("Retry-After"))
	assert.Contains(t, recorder.Body.String(), "idempotency_in_progress")
}

func TestFailedSubmissionWithoutTaskFreesItsIdempotencyKey(t *testing.T) {
	setupTaskIdempotencyTest(t)
	c, _ := idempotentTaskRequest("order-1", `{"model":"m"}`)
	first := idempotentTaskRelayInfo(7)
	claim, _ := beginTaskIdempotency(c, first)
	require.NotNil(t, claim)

	// Refused before anything was ordered, for example upstream busy.
	claim.finish(true)

	c, _ = idempotentTaskRequest("order-1", `{"model":"m"}`)
	retry := idempotentTaskRelayInfo(7)
	claim, handled := beginTaskIdempotency(c, retry)
	assert.False(t, handled)
	require.NotNil(t, claim)
	assert.NotEqual(t, first.PublicTaskID, retry.PublicTaskID)
}

func TestFailedSubmissionWithTaskKeepsItsIdempotencyKey(t *testing.T) {
	setupTaskIdempotencyTest(t)
	c, _ := idempotentTaskRequest("order-1", `{"model":"m"}`)
	first := idempotentTaskRelayInfo(7)
	claim, _ := beginTaskIdempotency(c, first)
	require.NotNil(t, claim)
	// The client already got the queued task ID, then the submission failed.
	saveIdempotentTask(t, 7, first.PublicTaskID, model.TaskStatusFailure)
	claim.finish(true)

	c, recorder := idempotentTaskRequest("order-1", `{"model":"m"}`)
	_, handled := beginTaskIdempotency(c, idempotentTaskRelayInfo(7))

	assert.True(t, handled)
	assert.Contains(t, recorder.Body.String(), `"status":"failed"`)
}

func TestIdempotencyKeysOfDifferentUsersDoNotMeet(t *testing.T) {
	setupTaskIdempotencyTest(t)
	c, _ := idempotentTaskRequest("order-1", `{"model":"m"}`)
	_, handled := beginTaskIdempotency(c, idempotentTaskRelayInfo(7))
	require.False(t, handled)

	c, _ = idempotentTaskRequest("order-1", `{"model":"m"}`)
	claim, handled := beginTaskIdempotency(c, idempotentTaskRelayInfo(8))

	assert.False(t, handled)
	assert.NotNil(t, claim)
}

func TestStaleIdempotencyClaimWithoutTaskIsTakenOver(t *testing.T) {
	setupTaskIdempotencyTest(t)
	c, _ := idempotentTaskRequest("order-1", `{"model":"m"}`)
	_, handled := beginTaskIdempotency(c, idempotentTaskRelayInfo(7))
	require.False(t, handled)
	for key, record := range memoryTaskIdempotency.records {
		record.CreatedAt = time.Now().Add(-time.Hour).Unix()
		memoryTaskIdempotency.records[key] = record
	}

	c, _ = idempotentTaskRequest("order-1", `{"model":"m"}`)
	claim, handled := beginTaskIdempotency(c, idempotentTaskRelayInfo(7))

	assert.False(t, handled)
	assert.NotNil(t, claim)
}

func TestOverlongIdempotencyKeyIsRejected(t *testing.T) {
	setupTaskIdempotencyTest(t)
	c, recorder := idempotentTaskRequest(strings.Repeat("k", 256), `{"model":"m"}`)

	_, handled := beginTaskIdempotency(c, idempotentTaskRelayInfo(7))

	assert.True(t, handled)
	assert.Equal(t, http.StatusBadRequest, recorder.Code)
}
