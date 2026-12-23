package controller

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	taskdto "github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	pluginruntime "github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/pkg/usererror"
	"github.com/QuantumNous/new-api/relay/channel/task/taskcommon"
	relaycommon "github.com/QuantumNous/new-api/relay/common"

	"github.com/gin-gonic/gin"
)

const taskSubmitAckContextKey = "task_submit_ack"

// taskSubmitAck lets a native task submission go on without its client. Some
// upstreams hold the submit response for minutes while they ingest reference
// media, and they still create the order when the caller gives up. Once the
// upstream request is out, a client that waited TaskSubmitAckSeconds gets the
// public task ID, and a client that disconnects no longer cancels the order:
// the task is saved as queued and the submission completes that row.
type taskSubmitAck struct {
	mu sync.Mutex
	// pending is the task as it would be saved, rebuilt before each upstream request.
	pending *model.Task
	// placeholder is the queued row saved once the client stopped waiting.
	placeholder *model.Task
	answered    bool
	finished    bool
}

func taskSubmitAckFrom(c *gin.Context) *taskSubmitAck {
	value, _ := c.Get(taskSubmitAckContextKey)
	ack, _ := value.(*taskSubmitAck)
	return ack
}

func (a *taskSubmitAck) prepare(task *model.Task) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if !a.finished {
		a.pending = task
	}
}

// finish ends the race with the watcher and returns the queued row the
// submission must complete, if the client stopped waiting first.
func (a *taskSubmitAck) finish() *model.Task {
	if a == nil {
		return nil
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	a.finished = true
	return a.placeholder
}

// detach saves the pending task as queued. It fails when the submission has
// finished or has not reached the upstream yet.
func (a *taskSubmitAck) detach(answer bool) (*model.Task, bool) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.finished || a.pending == nil {
		return nil, false
	}
	if a.placeholder == nil {
		placeholder := *a.pending
		placeholder.Status = model.TaskStatusSubmitted
		placeholder.Progress = "0%"
		// The submission still holds the pre-consumed quota and settles or
		// refunds it, so the queued row carries none.
		placeholder.Quota = 0
		placeholder.PrivateData.SubmissionPending = true
		if err := placeholder.InsertWithContext(context.Background()); err != nil {
			common.SysError(common.LogText("save queued task %s error: %s", placeholder.TaskID, err.Error()))
			return nil, false
		}
		a.placeholder = &placeholder
	}
	if answer {
		a.answered = true
	}
	return a.placeholder, true
}

func (a *taskSubmitAck) watch(c *gin.Context, client context.Context, cancelSubmission context.CancelFunc, after time.Duration, stop <-chan struct{}) {
	var answerAt <-chan time.Time
	if after > 0 {
		timer := time.NewTimer(after)
		defer timer.Stop()
		answerAt = timer.C
	}
	for {
		select {
		case <-stop:
			return
		case <-client.Done():
			// Before the upstream request is sent nothing was ordered, so the
			// submission stops as it always did.
			if _, ok := a.detach(false); !ok {
				cancelSubmission()
			}
			return
		case <-answerAt:
			placeholder, ok := a.detach(true)
			if !ok {
				answerAt = time.After(time.Second)
				continue
			}
			writeTaskSubmitAck(c, placeholder)
			return
		}
	}
}

// writeTaskSubmitAck answers with the queued task while the handler keeps
// running. Content-Length marks the response complete, so the client and any
// proxy in between do not wait for the handler to return.
func writeTaskSubmitAck(c *gin.Context, task *model.Task) {
	writeTaskReceipt(c, task)
}

// writeTaskReceipt answers with a saved task in the shape of a submit
// response, with the task's current status.
func writeTaskReceipt(c *gin.Context, task *model.Task) {
	var body any = map[string]any{
		"id":         task.TaskID,
		"task_id":    task.TaskID,
		"status":     task.Status.ToVideoStatus(),
		"model":      task.Properties.OriginModelName,
		"created_at": task.CreatedAt,
	}
	if pinnedValue, exists := c.Get(pluginruntime.ContextKeyPinnedEndpoint); exists {
		if pinned, ok := pinnedValue.(pluginruntime.PinnedEndpoint); ok && pinned.Protocol == "openai_video" && pinned.Operation.Name == "create" {
			body = task.ToOpenAIVideo()
		}
	}
	data, err := common.Marshal(body)
	if err != nil {
		common.SysError(common.LogText("encode task submit acknowledgement error: %s", err.Error()))
		return
	}
	header := c.Writer.Header()
	header.Set("Content-Type", "application/json; charset=utf-8")
	header.Set("Content-Length", strconv.Itoa(len(data)))
	c.Writer.WriteHeader(http.StatusOK)
	if _, err = c.Writer.Write(data); err != nil {
		return
	}
	c.Writer.Flush()
}

// submitTaskWithAck runs a task submission for a native task route and answers
// with the queued task once ackAfter has passed. answered reports that the
// client already received the public task ID.
func submitTaskWithAck(c *gin.Context, relayInfo *relaycommon.RelayInfo, submit taskSubmitAttempt, ackAfter time.Duration) (*taskSubmissionOutcome, *taskdto.TaskError, bool) {
	// A plugin route renders its own submit receipt from the finished task.
	_, nativeRoute := c.Get(pluginruntime.ContextKeyPinnedRoute)
	if nativeRoute || relayInfo.TaskRelayInfo == nil {
		outcome, taskErr := executeTaskSubmissionWith(c, relayInfo, submit)
		return outcome, taskErr, false
	}
	timeout := time.Duration(constant.TaskSubmitTimeoutSeconds) * time.Second
	if timeout <= 0 {
		timeout = 10 * time.Minute
	}
	clientRequest := c.Request
	submissionContext, cancelSubmission := context.WithTimeout(context.WithoutCancel(clientRequest.Context()), timeout)
	defer cancelSubmission()
	c.Request = clientRequest.Clone(submissionContext)
	defer func() { c.Request = clientRequest }()

	ack := &taskSubmitAck{}
	c.Set(taskSubmitAckContextKey, ack)
	relayInfo.BeforeUpstreamSubmit = func(platform constant.TaskPlatform) {
		ack.prepare(newSubmittedTask(c, relayInfo, platform))
	}
	stop := make(chan struct{})
	watcherDone := make(chan struct{})
	go func() {
		defer close(watcherDone)
		ack.watch(c, clientRequest.Context(), cancelSubmission, ackAfter, stop)
	}()

	outcome, taskErr := executeTaskSubmissionWith(c, relayInfo, submit)
	placeholder := ack.finish()
	close(stop)
	<-watcherDone
	if placeholder != nil && taskErr != nil {
		refunded := 0
		if relayInfo.Billing != nil {
			refunded = relayInfo.Billing.GetPreConsumedQuota()
		}
		failAcknowledgedTask(c, placeholder, taskErr, submissionContext.Err(), refunded)
	}
	return outcome, taskErr, ack.answered
}

// completeAcknowledgedTask writes a finished submission over its queued row.
func completeAcknowledgedTask(task *model.Task, placeholder *model.Task) error {
	task.ID = placeholder.ID
	task.CreatedAt = placeholder.CreatedAt
	task.SubmitTime = placeholder.SubmitTime
	task.PrivateData.SubmissionPending = false
	won, err := task.UpdateWithStatus(placeholder.Status)
	if err != nil {
		return err
	}
	if !won {
		return errors.New("queued task changed before its submission finished")
	}
	return nil
}

// failAcknowledgedTask records a failed submission on its queued row. The
// submission already refunded the pre-consumed quota.
func failAcknowledgedTask(c *gin.Context, placeholder *model.Task, taskErr *taskdto.TaskError, submissionErr error, refunded int) {
	reason := taskErr.Message
	if errors.Is(submissionErr, context.DeadlineExceeded) {
		reason = usererror.Declare(usererror.CodeSubmitTimeout, reason)
	} else if !strings.HasPrefix(reason, "[user_error:") {
		result := usererror.Classify(usererror.Input{Raw: taskErr.Message, StatusCode: taskErr.StatusCode, ErrorCode: taskErr.Code})
		reason = usererror.Declare(result.Code, reason)
	}
	failed := *placeholder
	failed.Status = model.TaskStatusFailure
	failed.Progress = taskcommon.ProgressComplete
	failed.FinishTime = time.Now().Unix()
	failed.FailReason = reason
	failed.PrivateData.SubmissionPending = false
	failed.PrivateData.RefundedQuota = refunded
	failed.PrivateData.VideoCardsRefunded = failed.PrivateData.VideoCards
	won, err := failed.UpdateWithStatus(placeholder.Status)
	if err != nil {
		logger.LogError(c, common.LogText("fail queued task %s error: %s", placeholder.TaskID, err.Error()))
		return
	}
	if !won {
		logger.LogWarn(c, common.LogText("queued task %s changed before its submission failed", placeholder.TaskID))
	}
}
