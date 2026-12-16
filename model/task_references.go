package model

import (
	"slices"

	"github.com/QuantumNous/new-api/pkg/usererror"
)

// TaskReferences are a task request's reference media addresses by kind. An
// entry is empty when the request sent that file inline, which keeps the
// positions of the others.
type TaskReferences struct {
	Images []string `json:"images,omitempty"`
	Videos []string `json:"videos,omitempty"`
	Audios []string `json:"audios,omitempty"`
}

// FlaggedReference is the asset a review refusal named: its kind, its 1-based
// place among the request's assets of that kind, and its address.
type FlaggedReference struct {
	Kind    string
	Ordinal int
	URL     string
}

// FlaggedReference traces the asset a failed task's review refusal names by
// its place in the upstream request. It reports false when the refusal names
// none or the place does not fit the request's own assets of that kind.
func (t *Task) FlaggedReference() (FlaggedReference, bool) {
	refs := t.PrivateData.References
	if refs == nil {
		return FlaggedReference{}, false
	}
	kind, index, ok := usererror.FlaggedInput(t.FailReason)
	if !ok {
		return FlaggedReference{}, false
	}
	// content[0] is the prompt, then images, videos and audios in turn.
	offset := 0
	for _, group := range []struct {
		kind string
		urls []string
	}{{"image", refs.Images}, {"video", refs.Videos}, {"audio", refs.Audios}} {
		if group.kind == kind {
			ordinal := index - offset
			if ordinal < 1 || ordinal > len(group.urls) {
				return FlaggedReference{}, false
			}
			return FlaggedReference{Kind: kind, Ordinal: ordinal, URL: group.urls[ordinal-1]}, true
		}
		offset += len(group.urls)
	}
	return FlaggedReference{}, false
}

// maxFlaggedReferenceTasks bounds how many recent refusals one submission
// reads; a customer rarely has more than a few.
const maxFlaggedReferenceTasks = 50

// RecentlyFlaggedReference returns the first of urls that one of the user's
// tasks failed review for since the given time, or "" when none did.
func RecentlyFlaggedReference(userId int, since int64, urls []string) (string, error) {
	if userId == 0 || len(urls) == 0 {
		return "", nil
	}
	var tasks []*Task
	err := DB.Select("id", "fail_reason", "private_data").
		Where("user_id = ? AND status = ? AND finish_time >= ? AND fail_reason LIKE ?",
			userId, TaskStatusFailure, since, "%content[%").
		Order("id desc").Limit(maxFlaggedReferenceTasks).Find(&tasks).Error
	if err != nil {
		return "", err
	}
	for _, task := range tasks {
		flagged, ok := task.FlaggedReference()
		if ok && flagged.URL != "" && slices.Contains(urls, flagged.URL) {
			return flagged.URL, nil
		}
	}
	return "", nil
}
