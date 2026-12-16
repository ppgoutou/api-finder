package model

import (
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/pkg/usererror"
	"gorm.io/gorm"
)

const logOtherUserContentPartsKey = "user_content_parts"

// LogOtherWillRetryKey is the admin_info flag on the error log of an attempt
// the gateway retried. The request went on, so its owner does not see it.
const LogOtherWillRetryKey = "will_retry"

// excludeRetriedAttemptErrors leaves out error logs flagged with
// LogOtherWillRetryKey. The flag is matched in the stored JSON text.
func excludeRetriedAttemptErrors(tx *gorm.DB) *gorm.DB {
	return tx.Where("(logs.type <> ? OR logs.other IS NULL OR logs.other NOT LIKE ?)",
		LogTypeError, `%"`+LogOtherWillRetryKey+`":true%`)
}

// LogOtherShownMessageKey holds the text the gateway answered a rejected
// request with, before any upstream call. Its owner already saw that text, so
// the log shows it as written instead of a classified message.
const LogOtherShownMessageKey = "shown_message"

// LogOtherTaskElapsedKey is how many seconds a refunded task ran, which its
// failure reason is classified with.
const LogOtherTaskElapsedKey = "task_elapsed_seconds"

// UserFailure is a failed task's reason as its owner may read it.
func (t *Task) UserFailure() usererror.Result {
	result := usererror.ClassifyTaskFailure(t.FailReason, t.FinishTime-t.SubmitTime)
	if result.Code != usererror.CodeModerationInput {
		return result
	}
	if flagged, ok := t.FlaggedReference(); ok {
		return usererror.ModerationInputReference(flagged.Kind, flagged.Ordinal)
	}
	return result
}

func parseLogOtherValues(value string) map[string]any {
	values := map[string]any{}
	if value != "" {
		if err := common.UnmarshalJsonStr(value, &values); err != nil {
			return map[string]any{}
		}
	}
	return values
}

func marshalLogOtherValues(log *Log, values map[string]any) {
	encoded, err := common.Marshal(values)
	if err != nil {
		common.SysError(common.LogText("failed to encode log other: %s", err.Error()))
		log.Other = "{}"
		return
	}
	log.Other = string(encoded)
}

func classifyErrorLog(log *Log, values map[string]any) usererror.Result {
	status, _ := values["status_code"].(float64)
	errorCode, _ := values["error_code"].(string)
	errorType, _ := values["error_type"].(string)
	return usererror.Classify(usererror.Input{
		Raw:        log.Content,
		StatusCode: int(status),
		ErrorCode:  errorCode,
		ErrorType:  errorType,
		Model:      log.ModelName,
	})
}

// userErrorMessage is what the owner of an error log reads: the text a
// rejected request was answered with, or the classified form of the error.
func userErrorMessage(log *Log, values map[string]any) (*common.Message, string, bool) {
	if shown, _ := values[LogOtherShownMessageKey].(string); shown != "" {
		errorCode, _ := values["error_code"].(string)
		// A task plugin's own validation text is English; one that states a
		// known error reads in the owner's language.
		if errorCode == "plugin_request_invalid" {
			if result, known := usererror.ClassifyKnown(usererror.Input{Raw: shown, Model: log.ModelName}); known {
				return result.Message(), result.Code, false
			}
		}
		return common.NewMessage(shown), errorCode, false
	}
	result := classifyErrorLog(log, values)
	return result.Message(), result.Code, result.Unrecognized()
}

// logOtherUserErrorUnrecognizedKey flags, for administrators, an error log
// whose owner got a general message because no rule recognized the error.
const logOtherUserErrorUnrecognizedKey = "user_error_unrecognized"

// applyUserErrorView replaces raw error text with what a log's owner may read.
// It runs when logs are read, so logs written earlier are covered too.
func applyUserErrorView(log *Log) {
	switch log.Type {
	case LogTypeError:
		values := parseLogOtherValues(log.Other)
		message, code, _ := userErrorMessage(log, values)
		log.Content = message.Error()
		values[logOtherContentPartsKey] = []*common.Message{message}
		values["error_code"] = code
		delete(values, "error_type")
		delete(values, LogOtherShownMessageKey)
		marshalLogOtherValues(log, values)
	case LogTypeRefund:
		values := parseLogOtherValues(log.Other)
		reason, _ := values["reason"].(string)
		if strings.TrimSpace(reason) == "" {
			return
		}
		elapsed, _ := values[LogOtherTaskElapsedKey].(float64)
		values["reason"] = usererror.ClassifyTaskFailure(reason, int64(elapsed)).Key()
		marshalLogOtherValues(log, values)
	}
}

// attachUserErrorPreview gives administrators what the owner of an error log
// sees, next to the raw content they keep.
func attachUserErrorPreview(log *Log) {
	if log.Type != LogTypeError {
		return
	}
	values := parseLogOtherValues(log.Other)
	message, _, unrecognized := userErrorMessage(log, values)
	values[logOtherUserContentPartsKey] = []*common.Message{message}
	if unrecognized {
		values[logOtherUserErrorUnrecognizedKey] = true
	}
	marshalLogOtherValues(log, values)
}
