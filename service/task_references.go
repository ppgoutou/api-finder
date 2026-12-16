package service

import (
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/usererror"

	"github.com/gin-gonic/gin"
)

// FlaggedReferenceConfirmHeader lets a customer submit again an asset that
// failed review recently, after being told it most likely fails again.
const FlaggedReferenceConfirmHeader = "X-Confirm-Flagged-Reference"

// flaggedReferenceWindow is how long a refused asset is held back.
const flaggedReferenceWindow = 24 * time.Hour

// Bounds on the references kept with one task.
const (
	maxTaskReferences   = 60
	maxTaskReferenceURL = 2048
)

// Request fields read as reference media, in the order video plugins read
// them: the first one set wins. First and last frames are images that come
// before any reference image.
var (
	taskFirstFrameFields = []string{"input_reference", "first_image_url", "first_frame_url"}
	taskLastFrameFields  = []string{"last_frame", "last_image_url", "last_frame_url"}
	taskImageFields      = []string{"reference_image_urls", "images", "image_urls", "reference_images", "image"}
	taskVideoFields      = []string{"reference_video_urls", "videos", "video_urls", "reference_videos"}
	taskAudioFields      = []string{"reference_audio_urls", "audios", "audio_urls", "reference_audios"}
)

// TaskReferencesFromRequest reads the reference media addresses of a JSON
// task request. It returns nil for other bodies and for requests with none.
func TaskReferencesFromRequest(c *gin.Context) *model.TaskReferences {
	if !strings.HasPrefix(c.Request.Header.Get("Content-Type"), "application/json") {
		return nil
	}
	var request map[string]any
	if err := common.UnmarshalBodyReusable(c, &request); err != nil {
		return nil
	}
	refs := &model.TaskReferences{
		Images: append(taskReferenceList(request, taskFirstFrameFields), taskReferenceList(request, taskLastFrameFields)...),
		Videos: taskReferenceList(request, taskVideoFields),
		Audios: taskReferenceList(request, taskAudioFields),
	}
	if len(refs.Images) == 0 {
		refs.Images = taskReferenceList(request, taskImageFields)
	}
	total := len(refs.Images) + len(refs.Videos) + len(refs.Audios)
	if total == 0 || total > maxTaskReferences {
		return nil
	}
	return refs
}

// taskReferenceList reads the first of fields that is set. An entry that is
// not a link (an inline file) is kept empty to hold its place.
func taskReferenceList(request map[string]any, fields []string) []string {
	for _, field := range fields {
		value, ok := request[field]
		if !ok || value == nil || value == "" {
			continue
		}
		items, isList := value.([]any)
		if !isList {
			items = []any{value}
		}
		var urls []string
		for _, item := range items {
			text := ""
			switch typed := item.(type) {
			case string:
				text = strings.TrimSpace(typed)
			case map[string]any:
				text, _ = typed["url"].(string)
				text = strings.TrimSpace(text)
			}
			if text == "" {
				continue
			}
			lower := strings.ToLower(text)
			if (!strings.HasPrefix(lower, "https://") && !strings.HasPrefix(lower, "http://")) || len(text) > maxTaskReferenceURL {
				text = ""
			}
			urls = append(urls, text)
		}
		return urls
	}
	return nil
}

// CheckFlaggedReferenceResubmission refuses a request that sends again an
// asset one of the user's tasks failed review for in the last 24 hours,
// unless the request confirms it. The supplier would most likely refuse it
// again, after the customer waited minutes for it.
func CheckFlaggedReferenceResubmission(c *gin.Context, userId int) *dto.TaskError {
	if c.GetHeader(FlaggedReferenceConfirmHeader) == "1" {
		return nil
	}
	refs := TaskReferencesFromRequest(c)
	if refs == nil {
		return nil
	}
	var urls []string
	for _, group := range [][]string{refs.Images, refs.Videos, refs.Audios} {
		for _, url := range group {
			if url != "" {
				urls = append(urls, url)
			}
		}
	}
	flagged, err := model.RecentlyFlaggedReference(userId, time.Now().Add(-flaggedReferenceWindow).Unix(), urls)
	if err != nil {
		// Never block a submission on a failed lookup.
		logger.LogWarn(c, fmt.Sprintf("flagged reference lookup failed: %v", err))
		return nil
	}
	if flagged == "" {
		return nil
	}
	raw := usererror.Declare(usererror.CodeModerationInputRecent,
		"reference failed content review within 24 hours, not sent again: "+common.MaskSensitiveInfo(flagged))
	return &dto.TaskError{
		Code:       usererror.CodeModerationInputRecent,
		Message:    raw,
		StatusCode: http.StatusBadRequest,
		LocalError: true,
	}
}
