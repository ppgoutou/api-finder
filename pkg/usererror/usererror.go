// Package usererror turns raw gateway and upstream errors into the messages
// customers see. It classifies at read time, so logs and tasks stored before it
// existed show the same text, and the stored raw error stays for administrators.
package usererror

import (
	"fmt"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
)

// Codes returned to clients. Each has an English source text in messages, a
// "user_error.<code>" entry in i18n/locales and a key in the web locale files.
const (
	CodeBalanceInsufficient       = "balance_insufficient"
	CodeBalanceInsufficientDetail = "balance_insufficient_detail"
	CodeVideoCardsInsufficient    = "video_cards_insufficient"
	CodeVideoCardNotOffered       = "video_card_not_offered"
	CodePromptRequired            = "prompt_required"
	CodePromptTooLong             = "prompt_too_long"
	CodeModelRequired             = "model_required"
	CodeRefImageRequired          = "ref_image_required"
	CodeRatioRequired             = "ratio_required"
	CodeFramesPaired              = "frames_paired"
	CodeFramesWithReferences      = "frames_with_references"
	CodeSingleImageOnly           = "single_image_only"
	CodeTaskTypeMismatch          = "task_type_mismatch"
	CodePromptRefMissing          = "prompt_ref_missing"
	CodeInvalidDuration           = "invalid_duration"
	CodeInvalidResolution         = "invalid_resolution"
	CodeInvalidFormat             = "invalid_format"
	CodeJSONBodyRequired          = "json_body_required"
	CodeRequestTooLarge           = "request_too_large"
	CodeMaterialUnreachable       = "material_unreachable"
	CodeMaterialUnreachableImage  = "material_unreachable_image"
	CodeMaterialUnreachableVideo  = "material_unreachable_video"
	CodeMaterialUnreachableAudio  = "material_unreachable_audio"
	CodeMaterialDownloadTimeout   = "material_download_timeout"
	CodeMaterialPublicURL         = "material_public_url"
	CodeMaterialFrameRate         = "material_frame_rate"
	CodeMaterialPixels            = "material_pixels"
	CodeMaterialAspectRatio       = "material_aspect_ratio"
	CodeMaterialRequirements      = "material_requirements"
	CodeMaterialDuration          = "material_duration"
	CodeMaterialTooLarge          = "material_too_large"
	CodeMaterialDuration30s       = "material_duration_30s"
	CodeRefVideoOverOutput        = "ref_video_over_output"
	CodeMaterialProcessing        = "material_processing"
	CodeModerationRealPerson      = "moderation_real_person"
	CodeModerationInput           = "moderation_input"
	CodeModerationInputImage      = "moderation_input_image"
	CodeModerationInputVideo      = "moderation_input_video"
	CodeModerationInputAudio      = "moderation_input_audio"
	CodeModerationInputRecent     = "moderation_input_recent"
	CodeModerationMusicCopyright  = "moderation_music_copyright"
	CodeModerationCopyright       = "moderation_copyright"
	CodeModerationOutput          = "moderation_output"
	CodeModerationPrompt          = "moderation_prompt"
	CodeModerationPromptTerms     = "moderation_prompt_terms"
	CodeViolationFee              = "violation_fee"
	CodeNoReferenceVideo          = "no_reference_video"
	CodeNoFrames                  = "no_frames"
	CodeNoFramesRefunded          = "no_frames_refunded"
	CodeLineNoDuration            = "line_no_duration"
	CodeNoLineForSpec             = "no_line_spec"
	CodeModelUnavailable          = "model_unavailable"
	CodeModelNotPriced            = "model_not_priced"
	CodeModelPaused               = "model_paused"
	CodeModelNotOffered           = "model_not_offered"
	CodeModelVideoEndpoint        = "model_video_endpoint"
	CodeModelImageEndpoint        = "model_image_endpoint"
	CodeServiceCannotProcess      = "service_cannot_process"
	CodeServiceBusy               = "service_busy"
	CodeServiceUnavailable        = "service_unavailable"
	CodeUpstreamAuth              = "upstream_auth"
	CodeSubmitTimeout             = "submit_timeout"
	CodeTaskTimeout               = "task_timeout"
	CodeTaskTimeoutLegacy         = "task_timeout_legacy"
	CodeTaskServiceUnavailable    = "task_service_unavailable"
	CodeGenerationMaybeContent    = "generation_maybe_content"
	CodeResultDurationMismatch    = "result_duration_mismatch"
	CodeGenerationFailed          = "generation_failed"
	CodeTaskCancelledByAdmin      = "task_cancelled_admin"
	CodeTaskResultUnavailable     = "task_result_unavailable"
	CodeRequestCancelled          = "request_cancelled"
	CodeBadResponse               = "bad_response"
	CodeConnectionFailed          = "connection_failed"
	CodeInternalError             = "internal_error"
	CodeSettlementError           = "settlement_error"
	CodeFallback                  = "fallback"
)

// messages holds the English source texts, which are also the web locale keys.
var messages = map[string]string{
	CodeBalanceInsufficient:       "Your balance is too low. Please top up and try again.",
	CodeBalanceInsufficientDetail: "Your balance is too low: {{remaining}} available, {{required}} needed for this request. Please top up and try again.",
	CodeVideoCardsInsufficient:    "Not enough video cards. This request takes {{required}} and you have {{remaining}} to use. Buy video cards in your wallet: {{url}}",
	CodeVideoCardNotOffered:       "This model or resolution is not on offer for video cards right now. Choose another resolution or model. No cards were used.",
	CodePromptRequired:            "Please enter a prompt.",
	CodePromptTooLong:             "The prompt is too long for this model. Any charge has been refunded. Please shorten it and submit again.",
	CodeModelRequired:             "Please select a model.",
	CodeRefImageRequired:          "This model needs at least 1 reference image. Please upload one and submit again.",
	CodeRatioRequired:             "Please select a video aspect ratio.",
	CodeFramesPaired:              "The first frame and last frame must be provided together. Please add the missing one or remove both, then submit again.",
	CodeFramesWithReferences:      "First or last frame images cannot be used together with reference assets. Please use one or the other, then submit again.",
	CodeSingleImageOnly:           "This model makes one image per request. To get several images, send several requests.",
	CodeTaskTypeMismatch:          "The assets do not match the selected generation mode, for example reference images were treated as a first frame. Any charge has been refunded. Please check the mode and assets, then submit again.",
	CodePromptRefMissing:          "The prompt refers to a reference asset (such as @Image1 or @Video1) that was not received in full. Any charge has been refunded. Please check that every referenced image, video and audio is uploaded and numbered as in the prompt, or remove the reference, then submit again.",
	CodeInvalidDuration:           "This model does not support this duration. Please choose another one as shown on the page.",
	CodeInvalidResolution:         "This model does not support this resolution or size. Please choose another one.",
	CodeInvalidFormat:             "The request format is invalid. Please check it and submit again.",
	CodeJSONBodyRequired:          "This model only accepts JSON requests. Send the request body as JSON (Content-Type: application/json) and pass reference images, videos and audio as https links instead of uploading files.",
	CodeRequestTooLarge:           "The request is too large. Please reduce or compress your assets and try again.",
	CodeMaterialUnreachable:       "An asset could not be accessed. Please check that the link works, or upload it again and retry.",
	CodeMaterialUnreachableImage:  "Reference image {{n}} could not be downloaded from its link: the server holding it refused or cut off the download. The link may be temporary and expired, have hotlink protection, or block outside access. Any charge has been refunded. Please check that the link opens and downloads directly in a browser, then use a long-lasting direct link (such as a public object storage address) or upload the image on this site, and submit again.",
	CodeMaterialUnreachableVideo:  "Reference video {{n}} could not be downloaded from its link: the server holding it refused or cut off the download. The link may be temporary and expired, have hotlink protection, or block outside access. Any charge has been refunded. Please check that the link opens and downloads directly in a browser, then use a long-lasting direct link (such as a public object storage address) or upload the video on this site, and submit again.",
	CodeMaterialUnreachableAudio:  "Reference audio {{n}} could not be downloaded from its link: the server holding it refused or cut off the download. The link may be temporary and expired, have hotlink protection, or block outside access. Any charge has been refunded. Please check that the link opens and downloads directly in a browser, then use a long-lasting direct link (such as a public object storage address) or upload the audio on this site, and submit again.",
	CodeMaterialDownloadTimeout:   "Downloading the assets took too long, so nothing was generated. Any charge has been refunded. Please submit again in a few minutes. If an asset is hosted on another site, upload it here first.",
	CodeMaterialPublicURL:         "Assets must use a publicly accessible http(s) link, or be uploaded on this site.",
	CodeMaterialFrameRate:         "Video assets must be 24-60 FPS. Please adjust and upload again.",
	CodeMaterialPixels:            "An asset's resolution is too low or too high. Please adjust it and upload again.",
	CodeMaterialAspectRatio:       "A reference image is too wide or too tall for this model. Any charge has been refunded. Please crop it closer to 16:9, 9:16 or 1:1, or use another image, then submit again.",
	CodeMaterialRequirements:      "An asset does not meet the requirements: images must be wider than 300 pixels, and reference audio or video must be 2-15 seconds each and at most 15 seconds in total. Any charge has been refunded. Please adjust and submit again.",
	CodeMaterialDuration:          "A reference audio or video is too long or too short for this model. Any charge has been refunded. Please trim it and submit again.",
	CodeMaterialTooLarge:          "A reference file is too large for this model. Any charge has been refunded. Please compress or trim it and submit again.",
	CodeMaterialDuration30s:       "Each reference audio or video can be at most 30 seconds. Any charge has been refunded. Please trim it and submit again.",
	CodeRefVideoOverOutput:        "The reference videos add up to more than the video length you chose. Any charge has been refunded. Please shorten or remove reference videos, or choose a longer length, then submit again.",
	CodeMaterialProcessing:        "An asset could not be processed. Any charge has been refunded. Please upload it again and submit again.",
	CodeModerationRealPerson:      "An asset may contain a real person's face or private information and did not pass the content review, so generation did not start. Any charge has been refunded. Please use another asset or edit the prompt, then submit again.",
	CodeModerationInput:           "An uploaded asset did not pass the content review, so generation did not start. Any charge has been refunded. Please replace that asset and submit again.",
	CodeModerationInputImage:      "Reference image {{n}} did not pass the content review, so generation did not start. Any charge has been refunded. Please replace that image and submit again.",
	CodeModerationInputVideo:      "Reference video {{n}} did not pass the content review, so generation did not start. Any charge has been refunded. Please replace that video and submit again.",
	CodeModerationInputAudio:      "Reference audio {{n}} did not pass the content review, so generation did not start. Any charge has been refunded. Please replace that audio and submit again.",
	CodeModerationInputRecent:     "A reference asset in this request did not pass the content review in the last 24 hours, so it was not sent again and you were not charged. Please replace it and submit again.",
	CodeModerationMusicCopyright:  "The generated audio was blocked because it may involve music copyright. Any charge has been refunded. Turn off audio generation, or remove music, song and lyric descriptions from the prompt, then submit again.",
	CodeModerationCopyright:       "An asset may be subject to copyright restrictions and did not pass review. Please use another asset and try again.",
	CodeModerationOutput:          "The generated content did not pass review. Your charge has been refunded. Please change the prompt or assets and try again.",
	CodeModerationPrompt:          "The prompt did not pass review. Please change it and try again.",
	CodeModerationPromptTerms:     "The prompt did not pass review. Flagged words: {{terms}}. Please change them and try again.",
	CodeViolationFee:              "The content violates the usage rules, and a violation fee was charged under those rules. Contact support if you have questions.",
	CodeNoReferenceVideo:          "This model does not support reference videos right now. Please remove the reference video or use another model. You were not charged.",
	CodeNoFrames:                  "This model does not support first or last frame images right now. Please remove them and use reference images instead, or use another model. You were not charged.",
	CodeNoFramesRefunded:          "This model does not support first or last frame images right now. Any charge has been refunded. Please use reference assets or another model.",
	CodeLineNoDuration:            "This model does not support this duration right now. Please choose another duration or model. You were not charged.",
	CodeNoLineForSpec:             "This model cannot generate this combination of resolution, duration and assets right now. Please adjust it and retry, or use another model. You were not charged.",
	CodeModelUnavailable:          "Model {{model}} is temporarily unavailable. Please try again later or use another model. You were not charged.",
	CodeModelNotPriced:            "Model {{model}} is not open yet. Please use another model or contact support.",
	CodeModelPaused:               "Model {{model}} has been taken down. We have added more models; please get the latest model list and use another model. You were not charged.",
	CodeModelNotOffered:           "Model {{model}} has been taken down or does not exist. We have added more models; please get the latest model list and choose an available model. You were not charged.",
	CodeModelVideoEndpoint:        "Model {{model}} is a video generation model and cannot be called on this endpoint. Please submit it with POST /v1/videos. You were not charged.",
	CodeModelImageEndpoint:        "Model {{model}} is an image generation model and cannot be called on this endpoint. Please call it with POST /v1/images/generations, or POST /v1/images/edits to edit images. You were not charged.",
	CodeServiceCannotProcess:      "This line is under maintenance and should be back shortly. You were not charged and your balance is unaffected.",
	CodeServiceBusy:               "The service is busy and this request did not go through. Please try again later.",
	CodeServiceUnavailable:        "The service is temporarily unavailable. You were not charged. Please try again later or use another model.",
	CodeUpstreamAuth:              "The service is temporarily unavailable. You were not charged. We are working on it, please try again later.",
	CodeSubmitTimeout:             "Task submission timed out before generation started. Your charge has been refunded. Please submit again.",
	CodeTaskTimeout:               "The task timed out before finishing. Your charge has been refunded. Please submit again.",
	CodeTaskTimeoutLegacy:         "The task timed out before finishing, and this charge was not refunded. Contact support if you have questions.",
	CodeTaskServiceUnavailable:    "The service was temporarily unavailable and the task did not finish. Your charge has been refunded. Please submit again later or use another model.",
	CodeGenerationMaybeContent:    "Generation failed, possibly because of the prompt or assets. Your charge has been refunded. Please adjust and submit again.",
	CodeGenerationFailed:          "Generation failed and your charge has been refunded. Please send the request ID to support and we will tell you the cause.",
	CodeTaskCancelledByAdmin:      "This task was cancelled. Your charge has been refunded. Contact support if you have questions.",
	CodeResultDurationMismatch:    "The prompt produced a video of a different length from the one you chose. Your charge has been refunded. Please make the prompt and the chosen duration match, then submit again.",
	CodeTaskResultUnavailable:     "The task result could not be retrieved, so the task has ended. Your charge has been refunded. Please submit again.",
	CodeRequestCancelled:          "The request was cancelled.",
	CodeBadResponse:               "The service returned an abnormal response. You were not charged. Please try again later.",
	CodeConnectionFailed:          "The service could not be reached. You were not charged. Please try again later.",
	CodeInternalError:             "A system error occurred. You were not charged. Please try again later. If it keeps happening, send the request ID to support.",
	CodeSettlementError:           "A system error occurred. Please send the request ID to support, and we will check the charge and task status.",
	CodeFallback:                  "This request did not succeed. Please send the request ID to support and we will tell you the cause.",
}

// Result is the customer-facing form of one error.
type Result struct {
	Code   string
	Params map[string]any
}

// Unrecognized reports a result no rule chose: the raw error matched nothing,
// so the customer got a general message. Operators are alerted to these so the
// supplier's wording gets a rule or a declared code.
func (r Result) Unrecognized() bool {
	return r.Code == CodeFallback || r.Code == CodeGenerationFailed
}

// declaredRegexp finds a code a task plugin declared for a supplier error. The
// plugin knows the supplier's own error codes, so its code wins over the text
// rules. See Declare.
var declaredRegexp = regexp.MustCompile(`\[user_error:([a-z0-9_]+)\]`)

// DeclarableCode reports whether a plugin may declare code: any code with a
// customer message, except the general ones and those that need parameters the
// plugin cannot supply.
func DeclarableCode(code string) bool {
	if _, ok := messages[code]; !ok {
		return false
	}
	switch code {
	case CodeFallback, CodeGenerationFailed, CodeBalanceInsufficientDetail, CodeVideoCardsInsufficient, CodeModerationPromptTerms,
		CodeModerationInputImage, CodeModerationInputVideo, CodeModerationInputAudio,
		CodeMaterialUnreachableImage, CodeMaterialUnreachableVideo, CodeMaterialUnreachableAudio:
		return false
	}
	return true
}

// Declare marks raw with a code a plugin declared for it. The mark travels
// with the text into fail reasons, error logs and refund logs, which keep the
// raw text for administrators. An undeclarable code leaves raw unchanged.
func Declare(code string, raw string) string {
	code = strings.TrimSpace(code)
	if !DeclarableCode(code) {
		return raw
	}
	return "[user_error:" + code + "] " + raw
}

func declaredCode(raw string) string {
	match := declaredRegexp.FindStringSubmatch(raw)
	if match == nil || !DeclarableCode(match[1]) {
		return ""
	}
	return match[1]
}

// Key returns the English source text, which is the web locale key.
func (r Result) Key() string {
	return messages[r.Code]
}

// Message returns the structured form the web console renders in its language.
func (r Result) Message() *common.Message {
	return common.NewMessage(r.Key(), r.Params)
}

// Translate renders the message for API clients, who have no web locale files.
func (r Result) Translate(lang string) string {
	return i18n.Translate(lang, "user_error."+r.Code, r.Params)
}

// Input describes one error. ErrorType is empty on the task submission path.
type Input struct {
	Raw        string
	StatusCode int
	ErrorCode  string
	ErrorType  string
	Model      string
}

type rule struct {
	code     string
	patterns []string
}

// Local task codes that identify the error regardless of its text.
var codeRules = map[string]string{
	"do_request_failed":              CodeConnectionFailed,
	"build_request_failed":           CodeConnectionFailed,
	"task_insert_failed":             CodeInternalError,
	"task_submit_failed":             CodeInternalError,
	"task_billing_settlement_failed": CodeSettlementError,
	"request_cancelled":              CodeRequestCancelled,
	"invalid_json":                   CodeInvalidFormat,
	"invalid_multipart_form":         CodeInvalidFormat,
	"missing_model":                  CodeModelRequired,
	"invalid_seconds":                CodeInvalidDuration,
	"invalid_size":                   CodeInvalidResolution,
	"model_price_error":              CodeModelNotPriced,
	"read_response_body_failed":      CodeBadResponse,
	"plugin_submit_response_failed":  CodeBadResponse,
	"plugin_submit_response_invalid": CodeBadResponse,
	"get_channel_failed":             CodeModelUnavailable,
	"model_paused":                   CodeModelPaused,
	"video_card_not_offered":         CodeVideoCardNotOffered,
	"model_not_offered":              CodeModelNotOffered,
	"model_video_endpoint":           CodeModelVideoEndpoint,
	"model_image_endpoint":           CodeModelImageEndpoint,
	"prompt_blocked":                 CodeModerationPrompt,
	"prompt_too_long":                CodePromptTooLong,
	"sensitive_words_detected":       CodeModerationPrompt,
	"channel:invalid_key":            CodeUpstreamAuth,
	"channel:no_available_key":       CodeUpstreamAuth,
}

// Shared by the submission and fail reason rules. Moderation of an uploaded
// asset names the asset; moderation of the result names the output, and a
// generated video blocked for copyright is a result, not an asset.
var (
	// "提示词过长：本单提示词 4241 字，单条上限 4000 字" is Fenglang's.
	promptTooLongPatterns    = []string{"字符，最多允许", "提示词过长", "提示词超过", "提示词超出", "提示词长度超", "prompt_too_long", "prompt is too long", "prompt too long", "characters, at most", "prompt must be at most"}
	taskTypeMismatchPatterns = []string{"inner_generation__classification", "classified your task as", "identified your task as", "识别为视频编辑", "task type does not match",
		// Fenglang: "生成任务类型与请求不一致，请检查所选模型和生成模式".
		"任务类型与请求不一致"}
	inputModerationPatterns = []string{"未通过内容安全检查", "参考视频：审核", "参考图片：审核", "参考音频：审核", "素材不符合社区规范", "参考素材审核不通过",
		// Fenglang naming the asset its review stopped: "参考音频未通过内容安全审核".
		"参考图片未通过内容安全", "参考视频未通过内容安全", "参考音频未通过内容安全"}
	// "generated video copyright" is a platform's check on the finished video;
	// "blocked by safety filters" and "生成结果未通过" are a supplier's filter
	// stopping what was generated. "设置为无声输出" is a copyright stop that
	// asks for another prompt or silent output, so it names the result too.
	outputModerationPatterns = []string{"生成的视频可能涉及版权", "生成的视频：审核", "生成的音频：审核", "生成的音频可能", "output video may", "output audio may", "生成的视频未通过版权", "生成的视频未通过内容安全",
		"generated video copyright", "blocked by safety filters", "生成结果未通过", "设置为无声输出"}
	// Generated audio blocked for copyright is music the model made, not an
	// asset, so the customer is told to turn audio off or drop music cues.
	musicCopyrightPatterns = []string{"音乐版权", "生成的音频：审核判定可能涉及版权", "生成的音频可能涉及版权", "generated audio copyright"}
	// The supplier's own download of a reference URL timed out.
	materialDownloadTimeoutPatterns = []string{"外部素材下载超时", "文件下载超时", "下载参考素材超时", "timeout while downloading url", "file download timed out"}
	// A reference the supplier could not fetch or open, in its own words.
	// "参考图无法访问：第 1 张参考图" is Fenglang naming the link it could not open;
	// "参考图无法读取" is MaxForAI's image route, sent with HTTP 500;
	// "无法读取首帧图片尺寸" is its Kling check opening the first-frame image
	// (code invalid_frame_ratio, HTTP 400). The code is not matched: a ratio
	// refusal of a readable image could carry it too.
	materialUnreachablePatterns = []string{"material_unreachable", "上传素材无法访问", "参考素材下载失败", "下载不到参考素材",
		"参考图无法访问", "参考图片无法访问", "参考视频无法访问", "参考音频无法访问", "参考图无法读取", "无法读取首帧图片",
		"source video could not be resolved", "video file cannot be read",
		// MaxForAI's image route, sent with HTTP 500.
		"reference images are invalid, unreachable"}
	// An asset the supplier could not take in, including one it calls not ready,
	// expired or of the wrong type.
	materialProcessingPatterns = []string{"上传资产库失败", "参考图片传输失败", "参考图片确认上传失败", "未能确认参考素材已转存", "准备参考素材失败", "素材文件尚未就绪", "已失效或类型不匹配", "素材处理失败或已过期"}
	// "不支持的「首帧…」" is a relay's capability_unsupported text, nested in a supplier's UPSTREAM_ERROR.
	noFramesPatterns          = []string{"不支持首帧", "takes reference media only", "不支持的「首帧", "不支持的「首尾帧", "不支持的「尾帧"}
	materialFrameRatePatterns = []string{"frame rate must", "参考视频帧率", "帧率不符合"}
	materialPixelsPatterns    = []string{"pixel count must", "宽高或像素数量不符合"}
	// Fenglang's check on one reference image's width ÷ height.
	materialAspectRatioPatterns = []string{"参考图比例不符合要求"}
	// Fenglang's asset check: all reference videos together may not run
	// longer than the video being made.
	refVideoOverOutputPatterns = []string{"视频参考总时长", "不能超过任务生成时长"}
	// Fenglang's limit on one reference video: "The reference video at
	// materials[1] is 28017 ms long; the maximum allowed duration is 15400 ms."
	// "参考音频时长为 1.856 秒，至少需要 2 秒" is its lower limit.
	materialDurationPatterns = []string{"maximum allowed duration", "参考音频时长为", "参考视频时长为"}
	// MaxForAI's Muse line on one reference file: "videos[0]: 单个参考素材超过 40 MiB 限制".
	materialTooLargePatterns = []string{"单个参考素材超过"}
	// Checked after copyright, which names an asset: these name neither side,
	// and a supplier uses them for the result.
	generalModerationPatterns = []string{"审核判定", "敏感画面", "content moderation", "内容审核未通过",
		"不符合平台规范", "后审不通过", "safety checks"}
	// Ark's review in English: "the input video 'content[9]' may contain
	// sensitive information". Checked after outputModerationPatterns, which
	// catch "output video may"; "input text" names the prompt.
	promptSensitivePatterns = []string{"input text may contain"}
	inputSensitivePatterns  = []string{"may contain sensitive information"}
	// A refusal that names both the prompt and the assets, or the request as a
	// whole, without saying which one was at fault.
	// "prompt or image unsafe" is MaxForAI's image route; "can't generate an
	// image that depicts" is a Gemini image model refusing the request.
	// "content was rejected by the safety filter" is AiMasker's, the English of
	// its "内容未通过安全审核".
	contentRefusalPatterns = []string{"未通过安全审核", "did not pass content safety review", "prompt or image unsafe",
		"content was rejected by the safety filter",
		// MaxForAI's image routes, sent with HTTP 500.
		"image_unsafe", "图片审核失败",
		"can't generate an image that depicts", "cannot generate an image that depicts",
		"can't generate an image of", "cannot generate an image of"}
	// A refusal that names the input and the result together. It is checked
	// before outputModerationPatterns, whose "生成结果未通过" it contains.
	// "官方安全或版权审核未通过" opens every refusal of MaxForAI's Muse line,
	// followed by the model's own account, so its "版权" does not mean an asset
	// broke copyright; "累计触发平台安全审核" is that line refusing a prompt and
	// assets it has already blocked several times.
	inputOrOutputRefusalPatterns = []string{"输入内容或生成结果", "官方安全或版权审核未通过", "累计触发平台安全审核",
		// "请求或生成内容可能涉及版权限制未通过审核" names the request and the result, not an asset.
		"请求或生成内容"}
	// The prompt refers to @ImageN, but fewer reference images were sent.
	// "requires a corresponding image asset" is MaxForAI's Kling wording;
	// "参考素材未完整到达" is MaxForAI's PROVIDER_REJECTED for an @ reference
	// whose image, video or audio did not all arrive; "没有对应素材" is its
	// Chinese Kling wording for a reference with no asset behind it.
	promptRefMissingPatterns = []string{"提示词引用了", "requires a corresponding image asset", "参考素材未完整到达", "没有对应素材"}
	// MaxForAI refusing the upstream model name we sent ("model 填写有误"), or
	// saying the model behind it was withdrawn ("所选模型已停用或下架"): its
	// catalog changed, which the customer can only wait out.
	upstreamModelRejectedPatterns = []string{"model 填写有误", "已停用或下架"}
	// MaxForAI's lines when too many tasks wait: "当前排队人数较多" on submit,
	// "当前生成排队较多" on a task it then refunds.
	// "experiencing high demand" is Gemini's own text, passed on by a supplier.
	queueFullPatterns = []string{"排队人数较多", "排队较多", "experiencing high demand"}
	// "真人或肖像" is Fenglang's review naming a reference asset.
	realPersonPatterns = []string{"privacyinformation", "real person", "真人人脸", "隐私信息", "真人或肖像"}
)

// Patterns are lower case and checked in order; the first match wins. Specific
// supplier codes come before the generic text they can be nested in.
var textRules = []rule{
	{CodeServiceCannotProcess, []string{"insufficient_balance", "insufficient_credits", "平台积分不足", "余额不足"}},
	{CodeViolationFee, []string{"violation_fee"}},
	{CodeNoReferenceVideo, []string{"line_no_refvideo", "不支持的「参考视频", "does not take reference videos"}},
	{CodeNoFrames, noFramesPatterns},
	{CodeLineNoDuration, []string{"line_no_seconds"}},
	// capability_unsupported names any other feature no line offers; the
	// specific ones above win.
	{CodeNoLineForSpec, []string{"no_line_for_request", "没有线路能接这一单", "capability_unsupported", "当前线路不支持的"}},
	{CodeModelUnavailable, []string{"model_not_found", "no available channel", "无可用渠道", "無可用管道", "可用渠道不存在"}},
	{CodeModelUnavailable, upstreamModelRejectedPatterns},
	{CodeModerationRealPerson, realPersonPatterns},
	{CodeModerationMusicCopyright, musicCopyrightPatterns},
	{CodeModerationInput, inputModerationPatterns},
	{CodeGenerationMaybeContent, inputOrOutputRefusalPatterns},
	{CodeModerationOutput, outputModerationPatterns},
	{CodeModerationPrompt, promptSensitivePatterns},
	{CodeModerationInput, inputSensitivePatterns},
	{CodeModerationCopyright, []string{"copyright", "版权"}},
	// "input text failed" is a supplier's review naming the prompt.
	{CodeModerationPrompt, []string{"input text failed"}},
	{CodeModerationOutput, generalModerationPatterns},
	// Before prompt_blocked, which a supplier also sends with this wider text.
	{CodeGenerationMaybeContent, contentRefusalPatterns},
	// "sensitive_content" is a supplier refusing the submission before it starts.
	{CodeModerationPrompt, []string{"prompt_blocked", "sensitive_words_detected", "datainspectionfailed", "sensitive_content", "涉及敏感内容"}},
	{CodePromptTooLong, promptTooLongPatterns},
	{CodeTaskTypeMismatch, taskTypeMismatchPatterns},
	{CodePromptRefMissing, promptRefMissingPatterns},
	{CodeMaterialDownloadTimeout, materialDownloadTimeoutPatterns},
	{CodeMaterialUnreachable, materialUnreachablePatterns},
	{CodeMaterialPublicURL, []string{"public http(s) url", "media_url_required", "公网 http", "仅接受 http(s)"}},
	{CodeMaterialFrameRate, materialFrameRatePatterns},
	{CodeMaterialPixels, materialPixelsPatterns},
	{CodeMaterialAspectRatio, materialAspectRatioPatterns},
	{CodeMaterialRequirements, []string{"请检查上传素材"}},
	{CodeMaterialProcessing, materialProcessingPatterns},
	{CodeFramesPaired, []string{"must be provided together"}},
	{CodeFramesWithReferences, []string{"cannot be combined with reference media"}},
	{CodeSingleImageOnly, []string{"one image per request"}},
	{CodeRefVideoOverOutput, refVideoOverOutputPatterns},
	{CodeMaterialDuration, materialDurationPatterns},
	{CodeMaterialTooLarge, materialTooLargePatterns},
	{CodePromptRequired, []string{"prompt is required", "missing `prompt`", "prompt 不能为空"}},
	{CodeModelRequired, []string{"model field is required", "model_name_required"}},
	{CodeRefImageRequired, []string{"at least one reference image"}},
	{CodeRatioRequired, []string{"ratio 不能为空", "aspect_ratio_required"}},
	{CodeInvalidDuration, []string{"seconds must", "duration must", "invalid video duration", "seconds and duration"}},
	{CodeInvalidResolution, []string{"resolution must", "ratio must", "unsupported video size", "unsupported video resolution", "does not match resolution", "is not offered", "invalid video ratio",
		// MaxForAI's Kling route: "resolution is not supported by this video model".
		"resolution is not supported"}},
	// A task plugin model was sent a form upload: the customer has to switch to
	// a JSON body and pass reference media as links.
	{CodeJSONBodyRequired, []string{"json body required"}},
	{CodeInvalidFormat, []string{"json object required", "unsupported model"}},
	{CodeRequestTooLarge, []string{"request body too large"}},
	{CodeModelNotPriced, []string{"price not configured", "pricing is not configured", "has not been priced", "价格尚未", "价格未配置"}},
	// "model_intake_paused" is the supplier pausing a model after too many
	// failures; the customer can only wait. "idempotency_conflict" is a supplier
	// refusing a replayed submission, which a new request does not repeat;
	// "idempotency_pending" is it still working on the submission being replayed.
	{CodeServiceBusy, []string{"overloaded", "saturated", "负载已饱和", "model_intake_paused", "失败率太高", "idempotency_conflict", "idempotency_pending"}},
	{CodeServiceBusy, queueFullPatterns},
	{CodeUpstreamAuth, []string{"invalid auth"}},
	{CodeRequestCancelled, []string{"context canceled"}},
	{CodeConnectionFailed, []string{"dial tcp", "connection refused", "context deadline exceeded", "connection reset", "no such host"}},
	{CodeBadResponse, []string{"upstream returned an empty response", "task_id is empty", "task adaptor returned an empty response"}},
	// A plugin's usage that the stored usage schema does not accept is our own
	// configuration out of step with the plugin, not the customer's request.
	{CodeInternalError, []string{"failed to persist task", "task submission returned no result", "plugin usage enum", "plugin usage value must"}},
	{CodeSettlementError, []string{"failed to settle task billing"}},
	{CodeInvalidFormat, []string{"invalidparameter"}},
	{CodeServiceUnavailable, []string{"video_request_failed", "暂时不可用", "error code: 502", "error code: 503", "error code: 504",
		// A supplier's gateway answering with its own HTML error page.
		"502 bad gateway", "504 gateway time-out"}},
}

// Task failures are stored without params, because fail reasons are rendered
// as plain locale keys. Generation failed is the default here, not the fallback.
var failReasonRules = []rule{
	{CodeSubmitTimeout, []string{"视频任务提交超时", "提交10分钟", "请求超时"}},
	{CodeTaskTimeoutLegacy, []string{"not refunded"}},
	// "出片超时" is AiMasker's timeout; "aborted due to timeout" is a supplier's
	// own request to its model timing out, for images too.
	// "did not finish within the time limit" is Fenglang's own task deadline and
	// "生图超时" its image deadline; "任务处理超时" is AiMasker's.
	{CodeTaskTimeout, []string{"task timed out", "系统自动熔断", "生成超时", "出片超时", "aborted due to timeout", "did not finish within the time limit",
		"生图超时", "任务处理超时"}},
	{CodeTaskCancelledByAdmin, []string{"按管理员要求驳回"}},
	{CodeTaskResultUnavailable, []string{"upstream task not found", "failed to query the upstream task status"}},
	{CodeNoFramesRefunded, noFramesPatterns},
	// "shark block" is the supplier's risk control refusing the prompt or assets;
	// "safety requirements" is a refusal that names neither prompt, asset nor result.
	{CodeGenerationMaybeContent, []string{checkPromptAndAssets, "shark block", "did not meet safety requirements"}},
	{CodePromptTooLong, promptTooLongPatterns},
	{CodeTaskTypeMismatch, taskTypeMismatchPatterns},
	{CodePromptRefMissing, promptRefMissingPatterns},
	{CodeModerationRealPerson, realPersonPatterns},
	{CodeModerationMusicCopyright, musicCopyrightPatterns},
	{CodeModerationInput, inputModerationPatterns},
	{CodeGenerationMaybeContent, inputOrOutputRefusalPatterns},
	{CodeModerationOutput, outputModerationPatterns},
	{CodeModerationPrompt, promptSensitivePatterns},
	{CodeModerationInput, inputSensitivePatterns},
	{CodeModerationCopyright, []string{"copyright", "版权"}},
	// A supplier's review naming the prompt, or its refusal of a submission
	// that ended up as a failed task. "未通过本次安全审核" follows the supplier's
	// account of what the prompt (文案) describes.
	{CodeModerationPrompt, []string{"input text failed", "sensitive_content", "涉及敏感内容", "未通过本次安全审核"}},
	{CodeModerationOutput, generalModerationPatterns},
	{CodeGenerationMaybeContent, contentRefusalPatterns},
	// A task that already ran was stopped by review, so these name the result.
	// They stay out of the submission rules, where they would be the prompt.
	// "未通过内容审核" is MaxForAI's Kling review, which "未通过审核" does not match.
	{CodeModerationOutput, []string{"未通过审核", "未通过内容审核", "未通过上游审核", "可能不合规", "内容违规"}},
	{CodeMaterialDownloadTimeout, materialDownloadTimeoutPatterns},
	{CodeMaterialUnreachable, materialUnreachablePatterns},
	{CodeMaterialFrameRate, materialFrameRatePatterns},
	{CodeMaterialPixels, materialPixelsPatterns},
	{CodeMaterialAspectRatio, materialAspectRatioPatterns},
	{CodeMaterialRequirements, []string{"请检查上传素材"}},
	{CodeMaterialDuration30s, []string{"要求大于 0 且不超过 30 秒"}},
	{CodeRefVideoOverOutput, refVideoOverOutputPatterns},
	{CodeMaterialDuration, append([]string{"素材时长"}, materialDurationPatterns...)},
	{CodeMaterialTooLarge, materialTooLargePatterns},
	{CodeMaterialProcessing, materialProcessingPatterns},
	// Fenglang gives up on assets it could not prepare within 5 minutes.
	{CodeMaterialProcessing, []string{"素材准备超过"}},
	// MaxForAI's Muse line: "当前提示词官方生成的视频长度为30秒，不符合预期",
	// or "长度始终为30秒（已重试1次）" after its own retry.
	{CodeResultDurationMismatch, []string{"官方生成的视频长度"}},
	// Last: a busy line can wrap a specific reason, which wins. "fetch failed"
	// is the supplier failing to reach its own model; "查询生图任务失败" is
	// Fenglang's image query being refused (HTTP 429) and "生成过程中重启" its
	// service restarting while it submits or generates; "任务未完成，请重新提交" is Fenglang ending a
	// task early with no cause given, and "服务临时波动" is AiMasker's;
	// "upstream channel is temporarily unavailable" is MaxForAI's own line being down;
	// "already in final state" is Fenglang's model ending a task it counts as a repeat.
	// "任务请求失败" is AiMasker failing a task soon after taking it. The last two
	// are the gateway failing a task left behind by a restart.
	{CodeTaskServiceUnavailable, []string{"all_platforms_paused", "暂不可用", "生成服务暂时不可用", "线路繁忙", "fetch failed", "查询生图任务失败", "过程中重启",
		"任务未完成，请重新提交", "服务临时波动", "upstream channel is temporarily unavailable", "already in final state",
		"任务请求失败", "task submission did not finish", "the task has no upstream task id"}},
	{CodeTaskServiceUnavailable, upstreamModelRejectedPatterns},
	{CodeTaskServiceUnavailable, queueFullPatterns},
	// A supplier's gateway HTML error page stored as the fail reason, and
	// AiMasker's "生成失败，冻结积分已退回", MaxForAI's "本次生成未成功" and
	// "任务生成失败，请稍后重试", its Muse line's "上游请求暂时异常" and Fenglang's
	// "生成失败，请重试", which name no cause. "任务已取消" is AiMasker dropping
	// tasks it had accepted, many at once; customers cannot cancel a task here.
	// "generation returned http 429" is MaxForAI's own line being rate limited.
	// "当前请求暂时无法处理" is Fenglang ending a task with no cause given, and
	// "视频生成失败，请保留任务ID联系支持" is MaxForAI doing the same.
	{CodeTaskServiceUnavailable, []string{"502 bad gateway", "504 gateway time-out", "冻结积分已退回", "本次生成未成功",
		"生成失败，请重试", "生成失败，请稍后重试", "上游请求暂时异常",
		"任务已取消", "generation returned http 429", "当前请求暂时无法处理", "视频生成失败，请保留任务"}},
}

// A supplier that stops tasks after 30 minutes reported the stop with the text
// it uses for a bad prompt. A failure inside this window is that stop; the
// window covers the polling delay.
const (
	checkPromptAndAssets     = "请检查提示词和素材"
	supplierTimeoutFromSecs  = 29 * 60
	supplierTimeoutUntilSecs = 35 * 60
)

var (
	statusPrefix = regexp.MustCompile(`^status_code=\d+,\s*`)
	amountRegexp = regexp.MustCompile(`[¥￥$＄€]\s?[\d,]+(?:\.\d+)?`)
)

func matchRules(rules []rule, text string) string {
	for _, candidate := range rules {
		for _, pattern := range candidate.patterns {
			if strings.Contains(text, pattern) {
				return candidate.code
			}
		}
	}
	return ""
}

func isQuotaRefusal(input Input, text string) bool {
	if input.ErrorCode == "insufficient_user_quota" || strings.Contains(text, "insufficient_user_quota") {
		return true
	}
	// The last five are the gateway's own quota.* messages in en, zh-CN, zh-TW.
	for _, pattern := range []string{"not enough quota", "预扣费额度失败", "預扣費額度失敗", "用户额度不足", "insufficient quota",
		"your balance is too low", "账户余额不足，请充值", "余额不足：当前余额", "帳戶餘額不足，請儲值", "餘額不足：目前餘額"} {
		if strings.Contains(text, pattern) {
			return true
		}
	}
	return false
}

// isOurUpstreamWallet tells our own wallet at the supplier from the customer's
// balance. The supplier runs the same gateway and words its refusal the same
// way, but its answer arrives as a JSON body or, on synchronous relays, as an
// OpenAI error. A customer's refusal is plain text; task submission logs record
// it with the generic bad_response_status_code.
func isOurUpstreamWallet(input Input, text string) bool {
	if strings.Contains(text, "{") {
		return true
	}
	return input.ErrorType == "openai_error" && input.ErrorCode != "bad_response_status_code"
}

func customerBalanceResult(raw string) Result {
	amounts := amountRegexp.FindAllString(raw, 2)
	if len(amounts) < 2 {
		return Result{Code: CodeBalanceInsufficient}
	}
	return Result{Code: CodeBalanceInsufficientDetail, Params: map[string]any{"remaining": walletAmount(amounts[0]), "required": walletAmount(amounts[1])}}
}

// videoCardsRefusal is how the gateway words its own refusal of a request that
// takes more video cards than the customer has. An error log keeps the text
// but not the code, so the text identifies it.
const videoCardsRefusal = "not enough video cards"

var videoCardCounts = regexp.MustCompile(`(\d+) needed, (\d+) held`)

func videoCardsResult(raw string) Result {
	counts := videoCardCounts.FindStringSubmatch(raw)
	if counts == nil {
		return Result{Code: CodeFallback}
	}
	return Result{Code: CodeVideoCardsInsufficient, Params: map[string]any{
		"required": counts[1], "remaining": counts[2],
		// Packs are sold in the wallet only.
		"url": strings.TrimRight(system_setting.ServerAddress, "/") + "/wallet?buy=cards",
	}}
}

// walletAmount shows an amount from a balance refusal in the wallet's currency,
// yuan with two decimals. The gateway words its refusals in the quota display
// currency, which may be dollars with six decimals.
func walletAmount(amount string) string {
	symbol, digits := []rune(amount)[0], strings.TrimSpace(strings.ReplaceAll(string([]rune(amount)[1:]), ",", ""))
	value, err := strconv.ParseFloat(digits, 64)
	if err != nil {
		return amount
	}
	switch symbol {
	case '$', '＄':
		value *= operation_setting.USDExchangeRate
	case '¥', '￥':
	default:
		return amount
	}
	return fmt.Sprintf("¥%.2f", value)
}

// A supplier that refuses a prompt may name the words it flagged. Those words
// come from the customer's own prompt, so they are shown to help them edit it.
// The text after a marker runs to the end of the sentence; parentheses hold the
// supplier's quote of the surrounding prompt and are dropped.
var (
	flaggedTermMarker = regexp.MustCompile(`(?i)(命中的词|命中词|命中敏感词|敏感词|违禁词|flagged words?|sensitive words?|blocked words?|banned words?)\s*[:：]`)
	// A supplier quote of the prompt may itself hold brackets, so「…」quotes
	// go first, then any bracket pair left.
	flaggedTermPromptQuote = regexp.MustCompile(`[（(]\s*原文\s*[:：]?\s*「.*?」\s*[）)]`)
	flaggedTermQuote       = regexp.MustCompile(`[（(][^（）()]*[）)]`)
	flaggedTermSplit       = regexp.MustCompile(`[、,，;；/|]`)
)

const (
	maxFlaggedTerms     = 5
	maxFlaggedTermRunes = 30
)

// flaggedTerms returns the words a prompt refusal names, or nil when it names
// none it can read.
func flaggedTerms(raw string) []string {
	marker := flaggedTermMarker.FindStringIndex(raw)
	if marker == nil {
		return nil
	}
	rest := flaggedTermPromptQuote.ReplaceAllString(raw[marker[1]:], "、")
	rest = flaggedTermQuote.ReplaceAllString(rest, "、")
	if end := strings.IndexAny(rest, "。\"\n"); end >= 0 {
		rest = rest[:end]
	}
	var terms []string
	for part := range strings.SplitSeq(flaggedTermSplit.ReplaceAllString(rest, "、"), "、") {
		term := strings.Trim(strings.TrimSpace(part), "「」『』“”'`.:：\\")
		if term == "" || len([]rune(term)) > maxFlaggedTermRunes || slices.Contains(terms, term) {
			continue
		}
		terms = append(terms, term)
		if len(terms) == maxFlaggedTerms {
			break
		}
	}
	return terms
}

// withFlaggedTerms names the flagged words in a prompt refusal that has them.
func withFlaggedTerms(result Result, raw string) Result {
	if result.Code != CodeModerationPrompt {
		return result
	}
	terms := flaggedTerms(raw)
	if len(terms) == 0 {
		return result
	}
	return Result{Code: CodeModerationPromptTerms, Params: map[string]any{"terms": strings.Join(terms, ", ")}}
}

// A supplier that could not download a reference may name it by kind and
// place: "参考图无法访问：第 1 张参考图（域名 …）". The customer is told which
// one, so they know which link to replace.
var unreachableReferenceRegexp = regexp.MustCompile(`参考(图片|图|视频|音频)无法访问\s*[:：]\s*第\s*(\d+)\s*[张个段条]`)

// withUnreachableReference names the reference a material_unreachable result
// is about when the raw text says which one.
func withUnreachableReference(result Result, raw string) Result {
	if result.Code != CodeMaterialUnreachable {
		return result
	}
	match := unreachableReferenceRegexp.FindStringSubmatch(raw)
	if match == nil {
		return result
	}
	ordinal, err := strconv.Atoi(match[2])
	if err != nil || ordinal < 1 {
		return result
	}
	codes := map[string]string{"图片": CodeMaterialUnreachableImage, "图": CodeMaterialUnreachableImage, "视频": CodeMaterialUnreachableVideo, "音频": CodeMaterialUnreachableAudio}
	return Result{Code: codes[match[1]], Params: map[string]any{"n": ordinal}}
}

func withModel(code string, modelName string) Result {
	if code != CodeModelUnavailable && code != CodeModelNotPriced && code != CodeModelPaused && code != CodeModelNotOffered &&
		code != CodeModelVideoEndpoint && code != CodeModelImageEndpoint {
		return Result{Code: code}
	}
	if modelName != "" {
		return Result{Code: code, Params: map[string]any{"model": modelName}}
	}
	if code == CodeModelUnavailable {
		return Result{Code: CodeServiceUnavailable}
	}
	return Result{Code: CodeFallback}
}

func resultFromStatus(status int) Result {
	switch {
	case status == http.StatusUnauthorized:
		return Result{Code: CodeUpstreamAuth}
	case status == http.StatusPaymentRequired:
		return Result{Code: CodeServiceCannotProcess}
	case status == http.StatusRequestEntityTooLarge:
		return Result{Code: CodeRequestTooLarge}
	case status == http.StatusTooManyRequests:
		return Result{Code: CodeServiceBusy}
	case status >= http.StatusInternalServerError:
		return Result{Code: CodeServiceUnavailable}
	}
	return Result{Code: CodeFallback}
}

// Classify maps an error to its customer-facing form. Anything it does not
// recognize becomes the fallback, so unknown upstream text never reaches users.
func Classify(input Input) Result {
	return withUnreachableReference(withFlaggedTerms(classify(input), input.Raw), input.Raw)
}

func classify(input Input) Result {
	if code := declaredCode(input.Raw); code != "" {
		return withModel(code, input.Model)
	}
	text := strings.ToLower(statusPrefix.ReplaceAllString(input.Raw, ""))
	if strings.Contains(text, videoCardsRefusal) {
		return videoCardsResult(input.Raw)
	}
	if isQuotaRefusal(input, text) {
		if isOurUpstreamWallet(input, text) {
			return Result{Code: CodeServiceCannotProcess}
		}
		return customerBalanceResult(input.Raw)
	}
	if code := matchRules(textRules, text); code != "" {
		return withModel(code, input.Model)
	}
	if code, ok := codeRules[input.ErrorCode]; ok {
		return withModel(code, input.Model)
	}
	if strings.HasPrefix(input.ErrorCode, "invalid_request") || input.ErrorCode == "plugin_request_invalid" {
		return Result{Code: CodeInvalidFormat}
	}
	return resultFromStatus(input.StatusCode)
}

// ClassifyKnown is Classify for text the gateway or a plugin wrote itself, which
// is safe to show: it only replaces what it recognizes by content.
func ClassifyKnown(input Input) (Result, bool) {
	code := declaredCode(input.Raw)
	if code == "" {
		code = matchRules(textRules, strings.ToLower(input.Raw))
	}
	if code == "" {
		return Result{}, false
	}
	return withUnreachableReference(withFlaggedTerms(withModel(code, input.Model), input.Raw), input.Raw), true
}

// ClassifyFailReason maps a failed task's stored reason to its customer-facing
// form. It returns no params, and an empty reason stays empty.
func ClassifyFailReason(reason string) Result {
	if strings.TrimSpace(reason) == "" {
		return Result{}
	}
	if code := declaredCode(reason); code != "" {
		return withModel(code, "")
	}
	if code := matchRules(failReasonRules, strings.ToLower(reason)); code != "" {
		return Result{Code: code}
	}
	return Result{Code: CodeGenerationFailed}
}

// ClassifyTaskFailure is ClassifyFailReason for a reason whose task ran for
// elapsedSeconds, which tells a supplier timeout from the content failure it is
// worded as. Zero or less means the time is unknown.
func ClassifyTaskFailure(reason string, elapsedSeconds int64) Result {
	result := ClassifyFailReason(reason)
	if result.Code == CodeGenerationMaybeContent && strings.Contains(reason, checkPromptAndAssets) &&
		elapsedSeconds >= supplierTimeoutFromSecs && elapsedSeconds <= supplierTimeoutUntilSecs {
		return Result{Code: CodeTaskTimeout}
	}
	return result
}
