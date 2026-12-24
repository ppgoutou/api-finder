package operation_setting

import (
	"regexp"
	"strings"

	"github.com/QuantumNous/new-api/setting/config"
)

// TaskPromptLimitSetting holds the prompt limits the hourly supplier check
// keeps in step with the suppliers' catalogs.
type TaskPromptLimitSetting struct {
	// Tightened maps a lower-case model name to the limit its suppliers state,
	// for the models where that is below the built-in one.
	Tightened map[string]int `json:"tightened"`
}

// TaskPromptTightenedOption is the option key of TaskPromptLimitSetting.Tightened.
const TaskPromptTightenedOption = "task_prompt_limit_setting.tightened"

var taskPromptLimitSetting = TaskPromptLimitSetting{Tightened: map[string]int{}}

func init() {
	config.GlobalConfig.Register("task_prompt_limit_setting", &taskPromptLimitSetting)
}

func GetTaskPromptLimitSetting() *TaskPromptLimitSetting {
	return &taskPromptLimitSetting
}

// MaxTaskPromptLength is the longest task prompt, in Unicode characters, for
// a model without a limit of its own. A supplier refuses longer prompts only
// after the task is queued and charged, so every task submission is held to
// its model's limit up front.
const MaxTaskPromptLength = 5000

// taskPromptMaxLengths holds the limits suppliers state for one catalog model,
// by lower-case name. A model served by several lines takes the lowest of
// their limits, so a prompt let in here fits whichever line gets it. The site
// behind the "-YH" lines publishes no limits in its catalog; it gave the ones
// for its Seedance, Wan, HappyWan and Kling models on request.
var taskPromptMaxLengths = map[string]int{
	"seedance-2.0-yh":         4000,
	"seedance-2.0-fast-yh":    4000,
	"seedance-2.0-mini-yh":    4000,
	"seedance-2.5-yh":         15000,
	"seedance-2.5-flash-yh":   15000,
	"seedance-2.6":            15000,
	"seedance-2.6-flash":      15000,
	"wan3-prime":              20000,
	"happywan-yh":             20000,
	"happywan-prime":          20000,
	"kling-4.5-mf":            22000,
	"image-2.6-yh":            4000,
	"banana-pro-yh":           4000,
	"muse-image-yh":           4000,
	"qwen-image-2.1-turbo-yh": 4000,
	"kling-v4-image-yh":       4000,
	"moss-image-yh":           4000,
	"gpt-image-2.6-max-mf":    8000,
	"muse-video-2-mf":         10000,
	"pixverse-v7-mf":          10000,
	"magi-2-mf":               15000,
	"kling-4.5-mo-mf":         20000,
	"muse-video-2-x-mf":       25000,
	"magi-2-or-mf":            45000,
}

var wan3ModelPattern = regexp.MustCompile(`wan-?3`)

// TaskPromptMaxLength is the longest prompt the named model accepts: the
// built-in limit, or the suppliers' own when the last check found it lower.
// The pricing list carries it to the video studio.
func TaskPromptMaxLength(modelName string) int {
	limit := BuiltInTaskPromptMaxLength(modelName)
	if stated := taskPromptLimitSetting.Tightened[strings.ToLower(modelName)]; stated > 0 {
		return min(limit, stated)
	}
	return limit
}

// BuiltInTaskPromptMaxLength is the limit stated for the named model, or else
// its family's, matched on the family name since catalog names carry supplier
// suffixes and prefixes ("happywan-AM", "wan3-YH", "C-seedance-2.0"). HappyWan
// is checked before Wan 3 because both names contain "wan".
func BuiltInTaskPromptMaxLength(modelName string) int {
	name := strings.ToLower(modelName)
	if limit, ok := taskPromptMaxLengths[name]; ok {
		return limit
	}
	switch {
	// Seedream 5.5 (YB-Seedream-5.5) refuses prompts over 1900 characters.
	case strings.Contains(name, "seedream-5.5"):
		return 1900
	case strings.Contains(name, "happywan"):
		return 10000
	case strings.Contains(name, "seedance"), wan3ModelPattern.MatchString(name):
		return 8000
	}
	return MaxTaskPromptLength
}
