package service

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/usererror"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func taskReferenceContext(t *testing.T, body string, confirm bool) *gin.Context {
	t.Helper()
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodPost, "/pg/videos", strings.NewReader(body))
	c.Request.Header.Set("Content-Type", "application/json")
	if confirm {
		c.Request.Header.Set(FlaggedReferenceConfirmHeader, "1")
	}
	return c
}

func TestTaskReferencesFromRequestKeepsPluginOrder(t *testing.T) {
	cases := []struct {
		name string
		body string
		want *model.TaskReferences
	}{
		{"reference media", `{"prompt":"p","images":["https://m/1.png","https://m/2.png"],"videos":["https://m/v.mp4"]}`,
			&model.TaskReferences{Images: []string{"https://m/1.png", "https://m/2.png"}, Videos: []string{"https://m/v.mp4"}}},
		{"frames come first", `{"prompt":"p","first_image_url":"https://m/f.png","last_image_url":"https://m/l.png"}`,
			&model.TaskReferences{Images: []string{"https://m/f.png", "https://m/l.png"}}},
		{"first field set wins", `{"prompt":"p","reference_video_urls":["https://m/a.mp4"],"videos":["https://m/b.mp4"]}`,
			&model.TaskReferences{Videos: []string{"https://m/a.mp4"}}},
		{"inline file holds its place", `{"prompt":"p","images":["data:image/png;base64,AA","https://m/2.png"]}`,
			&model.TaskReferences{Images: []string{"", "https://m/2.png"}}},
		{"no references", `{"prompt":"p"}`, nil},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			assert.Equal(t, tc.want, TaskReferencesFromRequest(taskReferenceContext(t, tc.body, false)))
		})
	}
}

// Ark names a refused asset by its place: content[0] is the prompt, then
// images, videos and audios. These are production refusals of Dec 2026.
func TestFailedTaskNamesTheRefusedReference(t *testing.T) {
	eightImages := []string{"https://m/1", "https://m/2", "https://m/3", "https://m/4", "https://m/5", "https://m/6", "https://m/7", "https://m/8"}
	cases := []struct {
		name   string
		reason string
		refs   *model.TaskReferences
		want   usererror.Result
	}{
		{"video after eight images", "The request failed because the input video 'content[9]' may contain sensitive information. Request id: 021",
			&model.TaskReferences{Images: eightImages, Videos: []string{"https://m/v"}},
			usererror.Result{Code: usererror.CodeModerationInputVideo, Params: map[string]any{"n": 1}}},
		{"second image", "The request failed because the input image 'content[2]' may contain sensitive information.",
			&model.TaskReferences{Images: eightImages[:6]},
			usererror.Result{Code: usererror.CodeModerationInputImage, Params: map[string]any{"n": 2}}},
		{"place outside the request stays general", "The request failed because the input video 'content[3]' may contain sensitive information.",
			&model.TaskReferences{Videos: []string{"https://m/v"}},
			usererror.Result{Code: usererror.CodeModerationInput}},
		{"task stored before references were kept", "The request failed because the input video 'content[1]' may contain sensitive information.",
			nil, usererror.Result{Code: usererror.CodeModerationInput}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			task := &model.Task{Status: model.TaskStatusFailure, FailReason: tc.reason, SubmitTime: 100, FinishTime: 400}
			task.PrivateData.References = tc.refs
			assert.Equal(t, tc.want, task.UserFailure())
		})
	}
}

func TestResubmittingARefusedReferenceIsHeldBack(t *testing.T) {
	require.NoError(t, model.DB.Exec("DELETE FROM tasks").Error)
	now := time.Now().Unix()
	refused := &model.Task{TaskID: "task_refused", UserId: 7, Status: model.TaskStatusFailure, SubmitTime: now - 300, FinishTime: now - 60,
		FailReason: "The request failed because the input video 'content[2]' may contain sensitive information."}
	refused.PrivateData.References = &model.TaskReferences{Images: []string{"https://m/1.png"}, Videos: []string{"https://m/bad.mp4"}}
	stale := &model.Task{TaskID: "task_stale", UserId: 7, Status: model.TaskStatusFailure, SubmitTime: now - 90000, FinishTime: now - 25*3600,
		FailReason: "The request failed because the input video 'content[1]' may contain sensitive information."}
	stale.PrivateData.References = &model.TaskReferences{Videos: []string{"https://m/old.mp4"}}
	require.NoError(t, model.DB.Create(refused).Error)
	require.NoError(t, model.DB.Create(stale).Error)

	sameVideo := `{"prompt":"p","images":["https://m/other.png"],"videos":["https://m/bad.mp4"]}`
	taskErr := CheckFlaggedReferenceResubmission(taskReferenceContext(t, sameVideo, false), 7)
	require.NotNil(t, taskErr)
	assert.Equal(t, http.StatusBadRequest, taskErr.StatusCode)
	assert.Equal(t, usererror.CodeModerationInputRecent, usererror.Classify(usererror.Input{Raw: taskErr.Message, StatusCode: taskErr.StatusCode}).Code)

	assert.Nil(t, CheckFlaggedReferenceResubmission(taskReferenceContext(t, sameVideo, true), 7), "confirmed by the customer")
	assert.Nil(t, CheckFlaggedReferenceResubmission(taskReferenceContext(t, sameVideo, false), 8), "another customer")
	assert.Nil(t, CheckFlaggedReferenceResubmission(taskReferenceContext(t, `{"prompt":"p","images":["https://m/1.png"]}`, false), 7),
		"the image of that request passed")
	assert.Nil(t, CheckFlaggedReferenceResubmission(taskReferenceContext(t, `{"prompt":"p","videos":["https://m/old.mp4"]}`, false), 7),
		"refused more than 24 hours ago")
}
