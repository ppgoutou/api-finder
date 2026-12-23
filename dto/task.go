package dto

import (
	"encoding/json"
)

type TaskError struct {
	// NoRetry prevents duplicate upstream work after a response has been accepted.
	NoRetry bool   `json:"-"`
	Code    string `json:"code"`
	Message string `json:"message"`
	// MessageKey and MessageParams let the web console render Message in its own language.
	MessageKey    string         `json:"message_key,omitempty"`
	MessageParams map[string]any `json:"message_params,omitempty"`
	Data          any            `json:"data"`
	StatusCode    int            `json:"-"`
	LocalError    bool           `json:"-"`
	Error         error          `json:"-"`
}

type TaskData interface {
	SunoDataResponse | []SunoDataResponse | string | any
}

const TaskSuccessCode = "success"

type TaskResponse[T TaskData] struct {
	Code    string `json:"code"`
	Message string `json:"message"`
	Data    T      `json:"data"`
}

func (t *TaskResponse[T]) IsSuccess() bool {
	return t.Code == TaskSuccessCode
}

type TaskDto struct {
	ID         int64  `json:"id"`
	CreatedAt  int64  `json:"created_at"`
	UpdatedAt  int64  `json:"updated_at"`
	TaskID     string `json:"task_id"`
	Platform   string `json:"platform"`
	UserId     int    `json:"user_id"`
	Group      string `json:"group"`
	ChannelId  int    `json:"channel_id"`
	Quota      int    `json:"quota"`
	Action     string `json:"action"`
	Status     string `json:"status"`
	FailReason string `json:"fail_reason"`
	// UserFailReason is what the task's owner sees; only administrators get it,
	// next to the raw FailReason.
	UserFailReason string `json:"user_fail_reason,omitempty"`
	// FailReasonParams fill the placeholders of a customer-facing FailReason
	// (or UserFailReason for administrators), such as which asset was refused.
	FailReasonParams     map[string]any `json:"fail_reason_params,omitempty"`
	ResultURL            string         `json:"result_url,omitempty"` // 任务结果 URL（视频地址等）
	LegacyVideoAvailable bool           `json:"legacy_video_available,omitempty"`
	// ResultDiscarded marks a synchronous result that was returned inline and
	// never persisted; the UI must not offer artifact retrieval for it.
	ResultDiscarded bool `json:"result_discarded,omitempty"`
	// ConsoleImage marks an image task submitted from the web console, listed
	// with its owner's works.
	ConsoleImage bool `json:"console_image,omitempty"`
	// MediaExpiresAt is when the owner is told the video or image stops being
	// available (Unix seconds); 0 while that is not known yet.
	MediaExpiresAt int64 `json:"media_expires_at,omitempty"`
	// RefundedQuota is what a failed task gave back; RequestID is the submit
	// request's ID, which the owner quotes to support.
	RefundedQuota int    `json:"refunded_quota,omitempty"`
	RequestID     string `json:"request_id,omitempty"`
	// VideoCards is how many video cards paid for the task instead of quota;
	// VideoCardsRefunded is how many of them a failure gave back.
	VideoCards         int `json:"video_cards,omitempty"`
	VideoCardsRefunded int `json:"video_cards_refunded,omitempty"`
	// ImageURL and ThumbnailURL are the CDN addresses of a web console image
	// this site stored. Only its owner's task list carries them.
	ImageURL     string          `json:"image_url,omitempty"`
	ThumbnailURL string          `json:"thumbnail_url,omitempty"`
	SubmitTime   int64           `json:"submit_time"`
	StartTime    int64           `json:"start_time"`
	FinishTime   int64           `json:"finish_time"`
	Progress     string          `json:"progress"`
	Properties   any             `json:"properties"`
	Username     string          `json:"username,omitempty"`
	Data         json.RawMessage `json:"data"`
	AdminInfo    *TaskAdminInfo  `json:"admin_info,omitempty"`
	RootInfo     *TaskRootInfo   `json:"root_info,omitempty"`
}

type TaskPluginInfo struct {
	Key     string                `json:"key"`
	Name    string                `json:"name"`
	Version string                `json:"version,omitempty"`
	Author  *TaskPluginAuthorInfo `json:"author,omitempty"`
}

type TaskPluginAuthorInfo struct {
	Name string `json:"name"`
	URL  string `json:"url,omitempty"`
}

type TaskPluginRuntimeInfo struct {
	Key        string `json:"key"`
	Version    string `json:"version"`
	APIVersion int    `json:"api_version"`
	Generation uint64 `json:"generation"`
}

type TaskAdminInfo struct {
	RequestID   string             `json:"request_id,omitempty"`
	RequestPath string             `json:"request_path,omitempty"`
	TaskPlugin  *TaskPluginInfo    `json:"task_plugin,omitempty"`
	MediaCopy   *TaskMediaCopyInfo `json:"media_copy,omitempty"`
}

// TaskMediaCopyInfo is the outcome of copying the task's video into this
// site's media storage, with how long each step took.
type TaskMediaCopyInfo struct {
	Stored     bool             `json:"stored"`
	GaveUp     bool             `json:"gave_up,omitempty"`
	Attempts   int              `json:"attempts,omitempty"`
	Size       int64            `json:"size,omitempty"`
	StoredAt   int64            `json:"stored_at,omitempty"`
	DownloadMs int64            `json:"download_ms,omitempty"`
	UploadMs   map[string]int64 `json:"upload_ms,omitempty"`
}

type TaskRootInfo struct {
	TaskPlugin     *TaskPluginRuntimeInfo `json:"task_plugin,omitempty"`
	UpstreamTaskID string                 `json:"upstream_task_id,omitempty"`
	NodeName       string                 `json:"node_name,omitempty"`
}

type FetchReq struct {
	IDs []string `json:"ids"`
}
