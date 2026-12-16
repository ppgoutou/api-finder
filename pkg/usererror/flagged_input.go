package usererror

import (
	"regexp"
	"strconv"
)

// Ark's review names the refused asset by its place in the request it built:
// "the input video 'content[9]' may contain sensitive information". content[0]
// is the prompt; the images follow (first and last frames, or the reference
// images), then the videos, then the audios. Seen on 17 refusals in Dec 2026.
var flaggedInputRegexp = regexp.MustCompile(`input (image|video|audio) 'content\[(\d+)\]'`)

// FlaggedInput returns the kind and content index of the asset a review refusal
// names, or ok false when it names none.
func FlaggedInput(reason string) (kind string, index int, ok bool) {
	match := flaggedInputRegexp.FindStringSubmatch(reason)
	if match == nil {
		return "", 0, false
	}
	index, err := strconv.Atoi(match[2])
	if err != nil || index < 1 {
		return "", 0, false
	}
	return match[1], index, true
}

// ModerationInputReference names the refused asset by its kind and its
// 1-based place among the request's assets of that kind.
func ModerationInputReference(kind string, ordinal int) Result {
	codes := map[string]string{"image": CodeModerationInputImage, "video": CodeModerationInputVideo, "audio": CodeModerationInputAudio}
	code, ok := codes[kind]
	if !ok || ordinal < 1 {
		return Result{Code: CodeModerationInput}
	}
	return Result{Code: code, Params: map[string]any{"n": ordinal}}
}
