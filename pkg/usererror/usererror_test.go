package usererror

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestClassifyProductionErrors(t *testing.T) {
	bad := "bad_response_status_code"
	for _, tc := range []struct {
		name  string
		input Input
		want  string
	}{
		{"relay has no line for first/last frames", Input{Raw: `status_code=400, {"success":false,"code":"UPSTREAM_ERROR","message":"上游返回：您的请求用到了当前线路不支持的「首帧图生视频」，请去掉该参数或换用其它模型；您的请求用到了当前线路不支持的「首尾帧 last_frame」，请去掉该参数或换用其它模型。当前没有线路支持 首帧图生视频、首尾帧 last_frame（HTTP 400 Bad Request）","detail":{"error":{"code":"capability_unsupported","type":"new_api_error"}}}`, StatusCode: 400, ErrorCode: bad, ErrorType: "openai_error"}, CodeNoFrames},
		{"relay has no line for another capability", Input{Raw: `status_code=400, {"success":false,"code":"UPSTREAM_ERROR","message":"上游返回：您的请求用到了当前线路不支持的「4K」","detail":{"error":{"code":"capability_unsupported"}}}`, StatusCode: 400, ErrorCode: bad, ErrorType: "openai_error"}, CodeNoLineForSpec},
		{"our wallet at the supplier", Input{Raw: `status_code=403, {"code":"insufficient_user_quota","message":"预扣费额度失败, 用户剩余额度: ＄0.10, 需要预扣费额度: ＄0.50","data":null}`, ErrorCode: bad, ErrorType: "openai_error"}, CodeServiceCannotProcess},
		{"our wallet on a synchronous relay", Input{Raw: "预扣费额度失败, 用户剩余额度: ＄0.1, 需要预扣费额度: ＄0.7", ErrorCode: "insufficient_user_quota", ErrorType: "openai_error"}, CodeServiceCannotProcess},
		{"supplier internal credit", Input{Raw: `{"success":false,"code":"INSUFFICIENT_BALANCE","message":"本次请求暂时无法处理，请联系管理员。"}`, StatusCode: 402}, CodeServiceCannotProcess},
		{"supplier content refusal at submission", Input{Raw: `status_code=400, {"success":false,"code":"SENSITIVE_CONTENT","message":"涉及敏感内容，无法提交，请修改重试。"}`, StatusCode: 400, ErrorCode: bad, ErrorType: "openai_error"}, CodeModerationPrompt},
		{"supplier refusal naming prompt and assets", Input{Raw: `status_code=422, {"error":{"message":"输入内容或生成结果未通过安全审核，请修改提示词或更换参考素材后重试。","type":"new_api_error","param":"","code":"prompt_blocked"}}`, StatusCode: 422, ErrorCode: bad}, CodeGenerationMaybeContent},
		{"the same refusal thrown by a plugin", Input{Raw: "status_code=502, plugin maxforai@1.9.1 hook parseSubmitResponse failed: Error: 输入内容或生成结果未通过安全审核，请修改提示词或更换参考素材后重试。", StatusCode: 502, ErrorCode: bad}, CodeGenerationMaybeContent},
		{"supplier still working on the replayed submission", Input{Raw: `status_code=425, {"error":{"message":"image idempotency operation is pending and cannot be replayed safely","type":"idempotency_pending"}}`, StatusCode: 425, ErrorCode: bad}, CodeServiceBusy},
		{"image route refuses an unsafe image", Input{Raw: `status_code=500, {"error":{"message":"image_unsafe","type":"do_request_failed","param":"","code":"do_request_failed"}}`, StatusCode: 500, ErrorCode: bad}, CodeGenerationMaybeContent},
		{"image route review refusal", Input{Raw: `status_code=500, {"error":{"message":"图片审核失败，请调整提示词或参考图后重试","type":"do_request_failed","param":"","code":"do_request_failed"}}`, StatusCode: 500, ErrorCode: bad}, CodeGenerationMaybeContent},
		{"image route cannot use the reference images", Input{Raw: `status_code=500, {"error":{"message":"One or more reference images are invalid, unreachable, or exceed the allowed count.","type":"do_request_failed","param":"","code":"do_request_failed"}}`, StatusCode: 500, ErrorCode: bad}, CodeMaterialUnreachable},
		{"refusal naming the request or the result for copyright", Input{Raw: `status_code=500, {"error":{"message":"请求或生成内容可能涉及版权限制未通过审核，请修改提示词或更换参考素材后重试。","type":"do_request_failed","param":"","code":"do_request_failed"}}`, StatusCode: 500, ErrorCode: bad}, CodeGenerationMaybeContent},
		{"supplier refuses a replayed submission", Input{Raw: `status_code=409, {"error":{"code":"idempotency_conflict"}}`, StatusCode: 409, ErrorCode: bad}, CodeServiceBusy},
		{"no reference video", Input{Raw: `{"code":"LINE_NO_REFVIDEO","message":"当前线路不支持视频参考。"}`, StatusCode: 400}, CodeNoReferenceVideo},
		{"no duration", Input{Raw: `{"code":"LINE_NO_SECONDS","message":"生成失败，请检查提示词和参考素材重新提交。"}`, StatusCode: 400}, CodeLineNoDuration},
		{"no line for the spec", Input{Raw: `{"code":"NO_LINE_FOR_REQUEST","message":"当前没有线路能接这一单"}`, StatusCode: 400}, CodeNoLineForSpec},
		{"supplier fault naming no channel wins over its generic code", Input{Raw: `{"code":"video_request_failed","message":"No available channel for model seedance-2.5 under group default"}`, StatusCode: 503, Model: "m"}, CodeModelUnavailable},
		{"supplier fault", Input{Raw: `{"error":{"code":"video_request_failed","message":"❌ 本次视频生成未能完成"}}`, StatusCode: 503}, CodeServiceUnavailable},
		{"bare gateway error", Input{Raw: "error code: 502\n", StatusCode: 502}, CodeServiceUnavailable},
		{"supplier overload", Input{Raw: `{"error":{"message":"system cpu overloaded (current: 99.7%, threshold: 90%)"}}`, StatusCode: 503}, CodeServiceBusy},
		{"supplier paused the model", Input{Raw: `status_code=409, {"error":{"message":"失败率太高，先暂停一会儿~","type":"invalid_request_error","code":"model_intake_paused"}}`, ErrorCode: bad, ErrorType: "new_api_error", StatusCode: 409}, CodeServiceBusy},
		{"unreachable asset", Input{Raw: `{"code":"MATERIAL_UNREACHABLE","message":"上传素材无法访问"}`, StatusCode: 400}, CodeMaterialUnreachable},
		{"asset download timeout", Input{Raw: `参考图登记失败（HTTP 400）：外部素材下载超时，请改用本站直传`, StatusCode: 400}, CodeMaterialDownloadTimeout},
		{"supplier timed out downloading an asset", Input{Raw: `Timeout while downloading url: https://example.com/a.mp4 Request id: 0217`, StatusCode: 400}, CodeMaterialDownloadTimeout},
		{"asset needs a public URL", Input{Raw: `first_image_url must be a public http(s) URL`, StatusCode: 400}, CodeMaterialPublicURL},
		{"frame rate", Input{Raw: `素材转换失败: Frame rate must be between 23.8 FPS and 60 FPS.`, StatusCode: 400}, CodeMaterialFrameRate},
		{"pixels", Input{Raw: `素材转换失败: Pixel count must be between 407696 and 8295044.`, StatusCode: 400}, CodeMaterialPixels},
		{"kling prompt names an image that was not sent", Input{Raw: `status_code=400, {"code":"invalid_video_compat_request","message":"@图片1 requires a corresponding image asset, but none was provided","data":null,"error":{"message":"@图片1 requires a corresponding image asset, but none was provided","type":"invalid_video_compat_request","code":"invalid_video_compat_request"}}`, ErrorCode: bad, StatusCode: 400}, CodePromptRefMissing},
		{"kling prompt reference has no asset, chinese wording", Input{Raw: `status_code=400, {"code":"invalid_video_compat_request","message":"提示词引用的图片没有对应素材，请删除无效引用或重新选择素材。","data":null,"error":{"message":"提示词引用的图片没有对应素材，请删除无效引用或重新选择素材。","type":"invalid_video_compat_request","code":"invalid_video_compat_request"}}`, ErrorCode: bad, StatusCode: 400}, CodePromptRefMissing},
		{"maxforai no longer takes the upstream model name", Input{Raw: `status_code=400, {"code":"fail_to_fetch_task","message":"{\"detail\":\"model 填写有误\"}","data":null,"error":{"message":"{\"detail\":\"model 填写有误\"}","type":"fail_to_fetch_task","code":"fail_to_fetch_task"}}`, ErrorCode: bad, StatusCode: 400, Model: "muse-video-2-MF"}, CodeModelUnavailable},
		{"maxforai task query: model withdrawn", Input{Raw: `status_code=404, {"code":"fail_to_fetch_task","message":"所选模型已停用或下架，请刷新模型列表并重新选择。","data":null,"error":{"message":"所选模型已停用或下架，请刷新模型列表并重新选择。","type":"fail_to_fetch_task","code":"fail_to_fetch_task"}}`, ErrorCode: bad, StatusCode: 404, Model: "magi-2-MF"}, CodeModelUnavailable},
		{"maxforai submit: model withdrawn", Input{Raw: `plugin maxforai@1.19.0 hook parseSubmitResponse failed: Error: 当前模型: 所选模型已停用或下架，请刷新模型列表并重新选择。 at parseSubmitResponse (***.js:899:11)`, StatusCode: 502, Model: "magi-2-MF"}, CodeModelUnavailable},
		{"maxforai submit: queue full", Input{Raw: `plugin maxforai@1.19.0 hook parseSubmitResponse failed: Error: 当前排队人数较多，请稍后重试 at parseSubmitResponse (***.js:899:11)`, StatusCode: 502}, CodeServiceBusy},
		{"gemini submit: model under high demand", Input{Raw: `This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.`, StatusCode: 503}, CodeServiceBusy},
		{"maxforai image route refuses prompt or image", Input{Raw: `plugin maxforai@1.19.0 hook parseSubmitResponse failed: Error: prompt or image unsafe at parseSubmitResponse (***.js:899:11)`, StatusCode: 502}, CodeGenerationMaybeContent},
		{"image model refuses an image of the subject", Input{Raw: `status_code=500, {"error":{"message":"I cannot generate an image of a person experiencing skin irritation or injury.","type":"do_request_failed","param":"","code":"do_request_failed"}}`, ErrorCode: bad, StatusCode: 500}, CodeGenerationMaybeContent},
		{"image model refuses what it is asked to depict", Input{Raw: `status_code=500, {"error":{"message":"I can't generate an image that depicts a bra.","type":"do_request_failed","param":"","code":"do_request_failed"}}`, ErrorCode: bad, StatusCode: 500}, CodeGenerationMaybeContent},
		{"kling resolution the line does not take", Input{Raw: `status_code=400, {"code":"invalid_video_compat_request","message":"resolution is not supported by this video model","data":null,"error":{"message":"resolution is not supported by this video model","type":"invalid_video_compat_request","code":"invalid_video_compat_request"}}`, ErrorCode: bad, StatusCode: 400}, CodeInvalidResolution},
		{"image route cannot read a reference image", Input{Raw: `status_code=500, {"error":{"message":"参考图无法读取：请确认 images 引用的图片链接可直接打开且返回的是图片文件，或改用 Base64 图片内容后重试。","type":"do_request_failed","param":"","code":"do_request_failed"}}`, ErrorCode: bad, StatusCode: 500}, CodeMaterialUnreachable},
		{"kling route cannot read the first-frame image", Input{Raw: `status_code=400, {"code":"invalid_frame_ratio","message":"无法读取首帧图片尺寸，请检查图片链接或重新上传后重试。","data":null,"error":{"message":"无法读取首帧图片尺寸，请检查图片链接或重新上传后重试。","type":"invalid_frame_ratio","code":"invalid_frame_ratio"}}`, ErrorCode: bad, StatusCode: 400}, CodeMaterialUnreachable},
		{"real person", Input{Raw: `{"code":"***.PrivacyInformation","message":"input image may contain real person"}`, StatusCode: 400}, CodeModerationRealPerson},
		{"copyright", Input{Raw: `The request failed because the input image may be related to copyright restrictions.`, StatusCode: 400}, CodeModerationCopyright},
		{"asset flagged as sensitive", Input{Raw: `The request failed because the input video 'content[9]' may contain sensitive information.`, StatusCode: 400}, CodeModerationInput},
		{"reference image", Input{Raw: `at least one reference image is required`, StatusCode: 400}, CodeRefImageRequired},
		{"ratio", Input{Raw: `ratio 不能为空`, StatusCode: 400}, CodeRatioRequired},
		{"aspect ratio left on auto", Input{Raw: `status_code=400, {"success":false,"code":"ASPECT_RATIO_REQUIRED","message":"疑似未上传生成视频的画幅比例，请修改后提交。"}`, StatusCode: 400}, CodeRatioRequired},
		{"prompt", Input{Raw: "it is missing `prompt` parameter", StatusCode: 400}, CodePromptRequired},
		{"local task code", Input{Raw: "failed", ErrorCode: "task_insert_failed", StatusCode: 500}, CodeInternalError},
		{"settlement failure", Input{Raw: "failed", ErrorCode: "task_billing_settlement_failed", StatusCode: 500}, CodeSettlementError},
		{"plugin usage our schema does not accept", Input{Raw: "status_code=400, plugin usage enum is not an allowed value", ErrorCode: bad, StatusCode: 400}, CodeInternalError},
		{"plugin usage of the wrong type", Input{Raw: "status_code=400, plugin usage value must be a number", ErrorCode: bad, StatusCode: 400}, CodeInternalError},
		{"upstream authentication", Input{Raw: "denied", StatusCode: 401}, CodeUpstreamAuth},
		{"supplier wallet in its own words", Input{Raw: `status_code=400, {"code":"fail_to_fetch_task","message":"{\"code\":400,\"message\":\"余额不足\",\"errors\":null}","data":null}`, ErrorCode: bad, ErrorType: "openai_error", StatusCode: 400}, CodeServiceCannotProcess},
		{"no line for the spec without a code", Input{Raw: `当前没有线路能接这一单（seedance-2.5 / 1080p / 4 秒）`, StatusCode: 400}, CodeNoLineForSpec},
		{"first and last frame", Input{Raw: `{"error":{"message":"first_frame and last_frame must be provided together"}}`, StatusCode: 400}, CodeFramesPaired},
		{"invalid parameter", Input{Raw: `{"error":{"code":"InvalidParameter","message":"请求参数无效：role must be specified for image"}}`, StatusCode: 400}, CodeInvalidFormat},
		{"first or last frame on a line without it", Input{Raw: `status_code=400, {"success":false,"code":"UPSTREAM_ERROR","message":"生成失败，请检查提示词和素材规范后重新提交。","detail":{"error":{"message":"该线路只支持参考素材（reference_image_urls），不支持首帧/尾帧（input_reference / last_frame）"}}}`, ErrorCode: bad, ErrorType: "openai_error", StatusCode: 400}, CodeNoFrames},
		{"prompt over the gateway limit", Input{Raw: "prompt has 5001 characters, at most 5000 are allowed", ErrorCode: "prompt_too_long", StatusCode: 400}, CodePromptTooLong},
		{"one reference video over the supplier's limit", Input{Raw: "status_code=400, The reference video at materials[1] is 28017 ms long; the maximum allowed duration is 15400 ms.", ErrorCode: bad, StatusCode: 400}, CodeMaterialDuration},
		{"prompt too long at submission", Input{Raw: `提示词共 6457 字符，最多允许 5000 字符。`, StatusCode: 400}, CodePromptTooLong},
		{"unknown text", Input{Raw: "secret supplier group internal-group did something", StatusCode: 400}, CodeFallback},
	} {
		t.Run(tc.name, func(t *testing.T) {
			assert.Equal(t, tc.want, Classify(tc.input).Code)
		})
	}
}

func TestClassifyCustomerBalanceCarriesTheirOwnAmounts(t *testing.T) {
	result := Classify(Input{
		Raw:        "status_code=403, Not enough quota to pre-consume for this request: ¥1.500000 remaining, ¥2.500000 required",
		ErrorCode:  "bad_response_status_code",
		ErrorType:  "openai_error",
		StatusCode: 403,
	})
	assert.Equal(t, CodeBalanceInsufficientDetail, result.Code)
	assert.Equal(t, map[string]any{"remaining": "¥1.50", "required": "¥2.50"}, result.Params)

	assert.Equal(t, CodeBalanceInsufficient, Classify(Input{Raw: "x", ErrorCode: "insufficient_user_quota"}).Code)

	// The gateway's own refusal, already in the customer's words.
	own := Classify(Input{
		Raw:        "Your balance is too low: ＄0.636928 available, ＄1.244014 needed for this request. Please top up and try again.",
		ErrorCode:  "bad_response_status_code",
		ErrorType:  "openai_error",
		StatusCode: 403,
	})
	assert.Equal(t, CodeBalanceInsufficientDetail, own.Code)
	// Dollar amounts are shown in the wallet's yuan at the exchange rate.
	previousRate := operation_setting.USDExchangeRate
	operation_setting.USDExchangeRate = 6.8
	t.Cleanup(func() { operation_setting.USDExchangeRate = previousRate })
	own = Classify(Input{
		Raw:        "Your balance is too low: ＄0.636928 available, ＄1.244014 needed for this request. Please top up and try again.",
		ErrorCode:  "bad_response_status_code",
		ErrorType:  "openai_error",
		StatusCode: 403,
	})
	assert.Equal(t, map[string]any{"remaining": "¥4.33", "required": "¥8.46"}, own.Params)
	assert.Equal(t, CodeBalanceInsufficient, Classify(Input{Raw: "账户余额不足，请充值后再试。", StatusCode: 403}).Code)
}

func TestClassifyVideoCardRefusalSaysHowManyAreMissing(t *testing.T) {
	previous := system_setting.ServerAddress
	system_setting.ServerAddress = "https://example.com/"
	t.Cleanup(func() { system_setting.ServerAddress = previous })
	require.NoError(t, i18n.Init())
	result := Classify(Input{Raw: "not enough video cards: 2 needed, 0 held", ErrorCode: "video_cards_insufficient", StatusCode: 403})
	assert.Equal(t, CodeVideoCardsInsufficient, result.Code)
	assert.Equal(t, map[string]any{"required": "2", "remaining": "0", "url": "https://example.com/wallet?buy=cards"}, result.Params)
	assert.Equal(t, "视频卡不够。本次需要 2 张，你可用 0 张。请到钱包购买视频卡：https://example.com/wallet?buy=cards", result.Translate("zh-CN"))

	// An error log written before the refusal kept its code stores only the
	// text, under the generic code and the channel chosen before the charge.
	logged := Classify(Input{Raw: "status_code=403, not enough video cards: 1 needed, 0 held", ErrorCode: "bad_response_status_code", ErrorType: "openai_error", StatusCode: 403, Model: "muse-video-2-MF"})
	assert.Equal(t, CodeVideoCardsInsufficient, logged.Code)
	assert.Equal(t, "1", logged.Params["required"])
	assert.Equal(t, "0", logged.Params["remaining"])
	assert.False(t, logged.Unrecognized())
	assert.Equal(t, SeverityUser, logged.AlertSeverity())
}

// A prompt refusal that names the words it flagged shows them; one that does
// not keeps the general prompt message.
func TestClassifyPromptRefusalNamesFlaggedWords(t *testing.T) {
	bad := "bad_response_status_code"
	for _, tc := range []struct {
		name  string
		raw   string
		terms string
	}{
		{"supplier quote of the prompt", `[user_error:moderation_prompt] status_code=400, {"success":false,"code":"SENSITIVE_CONTENT","message":"涉及敏感内容，无法提交，请修改重试。命中的词：nude（原文「…rt set, nude heels,…」）。请按提示修改这几处后重新提交。"}`, "nude"},
		{"several words", `{"code":"SENSITIVE_CONTENT","message":"涉及敏感内容。命中的词：nude（原文「a, nude b」）、blood（原文「c。blood d」）。请修改。"}`, "nude, blood"},
		{"english marker", `{"error":{"code":"prompt_blocked","message":"Flagged words: gore, Gore, gore"}}`, "gore, Gore"},
		{"half-width bracket inside the quote", `[user_error:moderation_prompt] {"success":false,"code":"SENSITIVE_CONTENT","message":"涉及敏感内容，无法提交，请修改重试。命中的词：nude（原文「…ta hat (nude short m…」）。请按提示修改这几处后重新提交。"}`, "nude"},
		{"half-width bracket opens the quote", `[user_error:moderation_prompt] {"success":false,"code":"SENSITIVE_CONTENT","message":"涉及敏感内容，无法提交，请修改重试。命中的词：nude（原文「…(short nude manicur…」）。请按提示修改这几处后重新提交。"}`, "nude"},
		{"no words named", `status_code=400, {"success":false,"code":"SENSITIVE_CONTENT","message":"涉及敏感内容，无法提交，请修改重试。"}`, ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			result := Classify(Input{Raw: tc.raw, StatusCode: 400, ErrorCode: bad, ErrorType: "openai_error"})
			if tc.terms == "" {
				assert.Equal(t, CodeModerationPrompt, result.Code)
				assert.Nil(t, result.Params)
				return
			}
			assert.Equal(t, CodeModerationPromptTerms, result.Code)
			assert.Equal(t, map[string]any{"terms": tc.terms}, result.Params)
		})
	}
	require.NoError(t, i18n.Init())
	result := Classify(Input{Raw: `{"code":"SENSITIVE_CONTENT","message":"命中的词：nude（原文「nude heels」）。"}`, StatusCode: 400})
	assert.Equal(t, "提示词未通过审核，命中的词：nude。请修改这些词后重试。", result.Translate("zh-CN"))
	// Only prompt refusals name words; other refusals keep their own message.
	assert.Equal(t, CodeModerationOutput, Classify(Input{Raw: `审核判定 敏感词：x`, StatusCode: 400}).Code)
}

func TestClassifyModelParam(t *testing.T) {
	paused := Classify(Input{Raw: "x", ErrorCode: "model_paused", Model: "magi-2-12s-AM", StatusCode: 503})
	assert.Equal(t, CodeModelPaused, paused.Code)
	assert.Equal(t, "magi-2-12s-AM", paused.Params["model"])
	assert.Equal(t, CodeModelNotOffered, Classify(Input{Raw: "x", ErrorCode: "model_not_offered", Model: "claude-opus-5-5", StatusCode: 404}).Code)

	raw := `{"error":{"code":"model_not_found"}}`
	withName := Classify(Input{Raw: raw, Model: "G-seedance-2.5", StatusCode: 503})
	assert.Equal(t, CodeModelUnavailable, withName.Code)
	assert.Equal(t, "G-seedance-2.5", withName.Params["model"])
	assert.Equal(t, CodeServiceUnavailable, Classify(Input{Raw: raw, StatusCode: 503}).Code)
}

func TestClassifyFailReason(t *testing.T) {
	for reason, want := range map[string]string{
		"":    "",
		"   ": "",
		"视频任务提交超时（线路无响应），任务未开始生成，预扣费用已原路退回，请稍后重试或换线路": CodeSubmitTimeout,
		"提交10分钟仍未取得上游任务号，受理结果未确认，本次任务已失败":             CodeSubmitTimeout,
		"请求超时，请重新提交":     CodeSubmitTimeout,
		"Task timed out": CodeTaskTimeout,
		"素材文件尚未就绪、已失效或类型不匹配；本次任务积分已退回。": CodeMaterialProcessing,
		"出片超时，请重试":                                                                                                 CodeTaskTimeout,
		"The operation was aborted due to timeout":                                                                 CodeTaskTimeout,
		"This request could not be completed because it did not meet safety requirements.":                         CodeGenerationMaybeContent,
		"输入内容或生成结果未通过安全审核，请修改提示词或更换参考素材后重试。":                                                                       CodeGenerationMaybeContent,
		"Your request did not pass content safety review. Please adjust your prompt or input files and try again.": CodeGenerationMaybeContent,
		"下载不到参考素材，请检查链接地址；本次未生成、不扣费。":                                                                              CodeMaterialUnreachable,
		"平台将此任务标记为失败（平台代码 20114）：Generated audio copyright verification failed.":                                   CodeModerationMusicCopyright,
		"PROVIDER_REJECTED: 参数校验失败：提示词引用的参考素材未完整到达，请检查图片、视频和音频后重试。请检查上传的素材和引用的格式符合标准。": CodePromptRefMissing,
		`{"detail":"model 填写有误"}`: CodeTaskServiceUnavailable,
		`status_code=400, {"code":"invalid_video_compat_request","message":"提示词引用的图片没有对应素材，请删除无效引用或重新选择素材。","data":null,"error":{"message":"提示词引用的图片没有对应素材，请删除无效引用或重新选择素材。","type":"invalid_video_compat_request","code":"invalid_video_compat_request"}}`: CodePromptRefMissing,
		"本次生成未成功，未扣费，重新提交即可":                                                     CodeTaskServiceUnavailable,
		"生成失败，请重试":                                                               CodeTaskServiceUnavailable,
		"任务生成失败，请稍后重试":                                                           CodeTaskServiceUnavailable,
		"生成任务类型与请求不一致，请检查所选模型和生成模式。":                                             CodeTaskTypeMismatch,
		"Input text failed content moderation.":                                  CodeModerationPrompt,
		"平台将此任务标记为失败（平台代码 20115）：Generated video copyright verification failed.": CodeModerationOutput,
		"Generated content was blocked by safety filters (reason: SAFETY). Please modify the prompt or reference media and try again. You will not be charged.": CodeModerationOutput,
		"Upstream channel is temporarily unavailable. Please retry later or route to another channel.":                                                          CodeTaskServiceUnavailable,
		"生成结果未通过安全审核，请调整提示词或更换参考素材后重试。":                                                                                                                         CodeModerationOutput,
		"可能涉及版权限制，请更换提示词或参考后重试，音频方面上传参考音频或设置为无声输出后重试":                                                                                                           CodeModerationOutput,
		"文案在卧室场景中出现亲密描绘，未通过本次安全审核。":                                                                                                                             CodeModerationPrompt,
		"本次生成失败（未取得上游原始报错原因），费用已全额退回，请重新提交；若连续出现请联系客服核查上游日志":                                                                                                    CodeGenerationFailed,
		"生成的视频未通过版权校验，请更换参考素材或修改提示词":                                                                                                                            CodeModerationOutput,
		"plugin fenglang@1.8.0 hook parseSubmitResponse failed: Error: 涉及敏感内容，无法提交，请修改重试。":                                                                      CodeModerationPrompt,
		"提示词引用了「@Image1」，但只提供了 0 个参考图，请检查后重新提交；没有提交，没有扣费。":                                                                                                      CodePromptRefMissing,
		"上游审核未通过：参考视频条目 1 涉及真人或肖像。。不要重复提交相同提示词和素材，仍可能被拦截；请修改提示词或替换相关素材后再重新提交。":                                                                                  CodeModerationRealPerson,
		"本次生成未完成（上游原文：Generation already in final state），意为该任务已处于终态、多为重复提交，费用已全额退回，请重新提交":                                                                       CodeTaskServiceUnavailable,
		"服务在提交过程中重启，这次没有拿到渠道任务号，已自动退回本次扣费。":                                                                                                                     CodeTaskServiceUnavailable,
		"Task timed out (a task left by the old system is not refunded; contact the administrator)":                                                             CodeTaskTimeoutLegacy,
		"生成失败，请检查提示词和素材后请重新提交。":                                                                                                                                 CodeGenerationMaybeContent,
		"生成的视频：审核判定含敏感画面，请修改提示词或更换参考素材后重新提交":                                                                                                                    CodeModerationOutput,
		"请检查上传素材和提示词，图片宽度大于300，参考音视频时长必须为2至15秒，总时长不能高于15秒。":                                                                                                     CodeMaterialRequirements,
		"视频任务未被受理（请求参数或内容未通过校验），任务未开始生成，预扣费用已原路退回，请检查后重试。上游原因：内容未通过上游安全审核（素材疑似含真人人脸/隐私信息），请修改提示词或素材后重试":                                                         CodeModerationRealPerson,
		"按管理员要求驳回：当前未进入生成阶段":                                                                                                                                    CodeTaskCancelledByAdmin,
		"Upstream task not found": CodeTaskResultUnavailable,
		"系统有问题，请联系站长修复":           CodeGenerationFailed,
		"upstream_create_failed: [服务信息已隐藏] service temporarily unavailable": CodeGenerationFailed,
		"Video generation failed":    CodeGenerationFailed,
		"提示词共 6457 字符，最多允许 5000 字符。": CodePromptTooLong,
		"提示词过长：本单提示词 4241 字，单条上限 4000 字（超出 241 字）。请把提示词精简到 4000 字以内后重新提交。":                                                                                             CodePromptTooLong,
		"The content was blocked by content moderation: The request failed because the output video may contain sensitive information.":                                CodeModerationOutput,
		"The request failed because the input video 'content[9]' may contain sensitive information. Request id: 021797399304065f0c372f6e4f4854baf3c7c3163c5b79d52351f": CodeModerationInput,
		"The content was blocked by content moderation: The request failed because the input image may contain sensitive information.":                                 CodeModerationInput,
		"The request failed because the input text may contain sensitive information.":                                                                                 CodeModerationPrompt,
		"生成的视频可能涉及版权限制。":                                          CodeModerationOutput,
		"生成的视频：审核判定可能涉及版权，请修改提示词或更换参考素材后重新提交":                     CodeModerationOutput,
		"生成的音频被线路审核拦下，判定可能涉及音乐版权；可关闭生成音频，或去掉提示词里的音乐、歌曲、歌词描述后重新提交": CodeModerationMusicCopyright,
		"生成的音频：审核判定可能涉及版权，请更换参考视频/音频或修改提示词后重新提交":                  CodeModerationMusicCopyright,
		"生成的音频可能涉及版权限制，未通过审核，请调整提示词或更换已获授权的素材。":                   CodeModerationMusicCopyright,
		"生成的音频：审核判定含不宜内容，请修改提示词后重新提交":                             CodeModerationOutput,
		"参考素材或提示词未通过版权检查：参考图中的人物面部形象涉及明星名人未通过本次版权审核。":             CodeModerationCopyright,
		"第1项参考素材审核不通过，请重新提交或者更换素材":                                CodeModerationInput,
		"参考图片的宽高或像素数量不符合模型要求，请按该模型的尺寸限制调整后重新上传。":                  CodeMaterialPixels,
		"第 1 张参考图片传输失败，视频未提交生成。请稍后重试。":                            CodeMaterialProcessing,
		"第 1 张参考图片确认上传失败，视频未提交生成。请稍后重试。":                          CodeMaterialProcessing,
		"第6张图片未通过内容安全检查，请更换这张图片；尚未提交生成。":                          CodeModerationInput,
		"视频任务未被受理（请求参数或内容未通过校验），任务未开始生成，预扣费用已原路退回，请检查后重试。上游原因：参考视频：审核判定含不宜内容，请更换参考视频后重新提交":                                              CodeModerationInput,
		"第5个参考素材（视频）帧率不符合模型规范（需 24-60 fps），请调整后重新上传。":                                                                                   CodeMaterialFrameRate,
		"第 1 段参考视频：参考视频帧率 23.8 fps，低于最低 24 fps。请按要求重新导出。":                                                                               CodeMaterialFrameRate,
		"生成未完成，请查看任务中的具体失败原因。 原始原因：The referenced source video could not be resolved by the generation service, so I couldn't proceed.": CodeMaterialUnreachable,
		"生成未完成，请查看任务中的具体失败原因。 原始原因：The current video file cannot be read.":                                                              CodeMaterialUnreachable,
		"内容审核未通过：提示词或参考素材触发上游内容限制，生成已被拦截。上游未指出具体词句或素材。请修改提示词或参考素材后重新提交。":                                                                CodeModerationOutput,
		"视频内容可能不符合平台规范，请修改后重试。":                                                                                                         CodeModerationOutput,
		"upstream task failed (60109): 后审不通过": CodeModerationOutput,
		"生成未完成，请查看任务中的具体失败原因。 原始原因：The video generation was blocked by the service's safety checks, so no clip was created.": CodeModerationOutput,
		"视频素材不符合社区规范，素材上传失败。请更换符合规范的视频素材后重试。":                                                                                CodeModerationInput,
		"上游提交失败，已退回本次冻结额度":                                                                             CodeGenerationFailed,
		"upstream rejected (-6): shark block only":                                                     CodeGenerationMaybeContent,
		"生成时间已超过30分钟，系统自动熔断，请重新提交。":                                                                    CodeTaskTimeout,
		"生成超时（超过 18 分钟未出结果），已自动切换其他线路（CAV-UP-BUSY）":                                                    CodeTaskTimeout,
		`upstream status 503: {"error":{"code":"all_platforms_paused","message":"当前生成服务暂不可用，请稍后重试。"}}`: CodeTaskServiceUnavailable,
		"生成服务暂时不可用，请稍后重试。":                                                                             CodeTaskServiceUnavailable,
		"线路繁忙，上游生成失败：生成失败，已自动切换其他线路":                                                                   CodeTaskServiceUnavailable,
		"线路繁忙，上游生成失败：后审不通过":                                                                            CodeModerationOutput,
		"第1个视频素材：素材时长 49.834 秒，要求大于 0 且不超过 30 秒":                                                       CodeMaterialDuration30s,
		"第1个视频素材：素材时长 49.834 秒，要求大于 0 且不超过 15 秒":                                                       CodeMaterialDuration,
		"生成服务：第1个视频素材：上传资产库失败；素材上传失败：上传资产库失败":                                                          CodeMaterialProcessing,
		"生成请求确认未完成。":                                                                                   CodeGenerationFailed,
		"该线路上游将本单识别为视频编辑，已自动切换其他线路（CAV-UP-BUSY）":                                                       CodeTaskTypeMismatch,
		"视频可能不合规，请修改后重试":                                                                               CodeModerationOutput,
		"内容未通过审核，请调整提示词或参考素材。":                                                                         CodeModerationOutput,
		"内容未通过上游审核（输出视频/音频被判敏感），请修改提示词或更换素材后重试。预扣费用已全额退回，账单以最终扣费为准。": CodeModerationOutput,
		"内容违规": CodeModerationOutput,
		"素材准备超过300秒，尚未提交生成，已失败并释放积分。": CodeMaterialProcessing,
		"fetch failed": CodeTaskServiceUnavailable,
		"任务未完成，请重新提交；本次未生成、不扣费。":                                                                          CodeTaskServiceUnavailable,
		"服务临时波动，请稍后重试":                                                                                    CodeTaskServiceUnavailable,
		"任务请求失败，请直接重新提交":                                                                                  CodeTaskServiceUnavailable,
		"Task submission did not finish":                                                                  CodeTaskServiceUnavailable,
		"The task has no upstream task ID":                                                                CodeTaskServiceUnavailable,
		"生成未通过内容审核，请修改提示词或参考素材后重新提交（积分已退回）":                                                               CodeModerationOutput,
		"The reference video at materials[1] is 28017 ms long; the maximum allowed duration is 15400 ms.": CodeMaterialDuration,
		"生图超时（600 秒内没出图，最后状态 QUEUED）":                                                                     CodeTaskTimeout,
		"任务处理超时，请稍后重试":                                                                                    CodeTaskTimeout,
		"第 3 份图片素材处理失败或已过期；本次任务积分已退回。":                                                                    CodeMaterialProcessing,
		"查询生图任务失败（HTTP 429）":                                                                              CodeTaskServiceUnavailable,
		"服务在生成过程中重启，本次结果无法确认（上游可能已出图，可到控制台用量日志核对）。点「重试」可重新生成。":                                                                        CodeTaskServiceUnavailable,
		"This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.":           CodeTaskServiceUnavailable,
		"The task did not finish within the time limit. You can submit it again. Any deducted quota has been refunded automatically.": CodeTaskTimeout,
		"The generation task type does not match the requested type.":                                                                 CodeTaskTypeMismatch,
		"任务已取消": CodeTaskServiceUnavailable,
		"当前请求暂时无法处理，请联系管理员。":                                   CodeTaskServiceUnavailable,
		"向上游准备参考素材失败，视频生成尚未提交。":                                CodeMaterialProcessing,
		"Generation returned HTTP 429":                         CodeTaskServiceUnavailable,
		"Generation returned HTTP 400":                         CodeGenerationFailed,
		"生成的视频未通过内容安全审核，请调整画面描述或更换参考素材。":                       CodeModerationOutput,
		"参考音频未通过内容安全审核，请更换符合要求的音频。":                            CodeModerationInput,
		"参考图片未通过内容安全审核，请更换符合要求的图片。":                            CodeModerationInput,
		"参考音频时长为 1.856 秒，至少需要 2 秒。请延长该素材后重新提交。":                CodeMaterialDuration,
		"当前提示词官方生成的视频长度始终为30秒（已重试1次），不符合预期，请看是否调整请求视频的秒数为30秒。": CodeResultDurationMismatch,
		"videos[0]: 单个参考素材超过 40 MiB 限制":                        CodeMaterialTooLarge,
		"视频生成失败，请保留任务ID联系支持。":                                  CodeTaskServiceUnavailable,
		"Content was rejected by the safety filter.":           CodeGenerationMaybeContent,
		"生成失败，冻结积分已退回。":                                        CodeTaskServiceUnavailable,
		"<html>\r\n<head><title>502 Bad Gateway</title></head>\r\n<body>\r\n<center><h1>502 Bad Gateway</h1></center>\r\n<hr><center>openresty</center>\r\n</body>\r\n</html>": CodeTaskServiceUnavailable,
		"当前生成排队较多，稍后再试一次吧（额度已退回）":                                                                                                                                              CodeTaskServiceUnavailable,
		"下载参考素材超时，视频生成尚未提交。请检查素材链接的访问速度。":                                                                                                                                      CodeMaterialDownloadTimeout,
		"Muse 官方安全或版权审核未通过：这段视频没能生成：生成工具的安全检查拦截了本次请求，所以没有可交付的 MP4，整段 10 秒场景缺失。":                                                                                                CodeGenerationMaybeContent,
		"该提示词与参考素材组合已累计触发平台安全审核 3 次（最近原因：安全/完整性检查拦截），已自动拦截（指纹 1c8198bd4ae2），请修改提示词或更换参考素材后重试":                                                                                  CodeGenerationMaybeContent,
		"未能确认参考素材已转存，未向上游提交生成":                                                                                                                                                 CodeMaterialProcessing,
		"当前提示词官方生成的视频长度为30秒，不符合预期，请看是否调整请求视频的秒数为30秒。":                                                                                                                          CodeResultDurationMismatch,
		"Muse 上游请求暂时异常，请稍后重试":                                                                                                                                                  CodeTaskServiceUnavailable,
		"Timeout while downloading url=https://example.com/a.png Request id: 0217":                                                                                             CodeMaterialDownloadTimeout,
		"Timeout while downloading url: https://example.com/a.mp4 Request id: 0217":                                                                                            CodeMaterialDownloadTimeout,
		"File download timed out. Please check the image URL or try again later | 文件下载超时，请检查图片链接或稍后重试":                                                                         CodeMaterialDownloadTimeout,
		"参考图比例不符合要求：第 2 张参考图（按你提交的顺序，1088×320）宽 ÷ 高 = 3.40，超过了单张图的上限 2.5。 请把这张图左右两侧裁窄，或换一张 16:9 / 9:16 / 1:1 的图后重新提交；本次未生成、不扣费。":                                                                               CodeMaterialAspectRatio,
		"素材预检未通过：全部视频参考总时长为 10.000 秒，不能超过任务生成时长 3 秒。":                                                                                                                                                          CodeRefVideoOverOutput,
		"The parameters `ratio` and `duration` specified in the request are not valid. 上游 identified your task as video editing based on your prompt.":                                                         CodeTaskTypeMismatch,
		"上游生成失败：The parameter `inner_generation__classification` specified in the request is not valid: You requested the reference generation task type, but 上游 classified your task as first-frame-to-video": CodeTaskTypeMismatch,
	} {
		assert.Equal(t, want, ClassifyFailReason(reason).Code, reason)
	}
}

// The supplier words its 30-minute stop like a content failure, so only the
// task's running time tells them apart.
func TestClassifyTaskFailureTellsTimeoutFromContent(t *testing.T) {
	worded := "生成失败，请检查提示词和素材后请重新提交。"
	for _, tc := range []struct {
		reason  string
		elapsed int64
		want    string
	}{
		{worded, 1802, CodeTaskTimeout},
		{worded, 1819, CodeTaskTimeout},
		{worded, 1739, CodeGenerationMaybeContent},
		{worded, 2101, CodeGenerationMaybeContent},
		{worded, 0, CodeGenerationMaybeContent},
		{"upstream rejected (-6): shark block only", 1802, CodeGenerationMaybeContent},
		{"后审不通过", 1802, CodeModerationOutput},
	} {
		assert.Equal(t, tc.want, ClassifyTaskFailure(tc.reason, tc.elapsed).Code, "%s after %d", tc.reason, tc.elapsed)
	}
}

// Every code reaches clients through the backend locales and the web console
// through its locale files; a missing entry would show the raw key or English.
func TestEveryCodeIsTranslated(t *testing.T) {
	require.NoError(t, i18n.Init())
	for code := range messages {
		for _, lang := range []string{"en", "zh-CN", "zh-TW"} {
			rendered := Result{Code: code, Params: map[string]any{"model": "m", "remaining": "1", "required": "2", "terms": "t", "n": 2, "url": "u"}}.Translate(lang)
			assert.NotContains(t, rendered, "user_error.", "%s in %s", code, lang)
			assert.NotContains(t, rendered, "{{", "%s in %s", code, lang)
		}
	}
	for _, locale := range []string{"en", "zh", "zh-TW", "fr", "ru", "ja", "vi"} {
		content, err := os.ReadFile(filepath.Join("..", "..", "web", "src", "i18n", "locales", locale+".json"))
		require.NoError(t, err)
		var file struct {
			Translation map[string]string `json:"translation"`
		}
		require.NoError(t, json.Unmarshal(content, &file))
		for code, english := range messages {
			translated, ok := file.Translation[english]
			require.True(t, ok, "%s is missing %s", locale, code)
			if locale != "en" {
				assert.NotEqual(t, english, translated, "%s has not translated %s", locale, code)
			}
			assert.Equal(t, strings.Count(english, "{{"), strings.Count(translated, "{{"), "%s %s", locale, code)
		}
	}
}

// Every code must say who caused it, or a new code would be alerted with the
// wrong urgency; every category needs its alert label in each language.
func TestEveryCodeHasAnAlertClass(t *testing.T) {
	for code := range messages {
		class, ok := alertClasses[code]
		require.True(t, ok, "code %s has no alert class", code)
		assert.Contains(t, AlertCategories, class.category, code)
	}
	for _, lang := range []string{"en", "zh-CN", "zh-TW"} {
		for _, category := range AlertCategories {
			key := "task_error_alert.category." + category
			assert.NotEqual(t, key, i18n.Translate(lang, key, nil), lang)
		}
	}
	assert.Equal(t, SeverityUser, Result{Code: CodeModerationInput}.AlertSeverity())
	assert.Equal(t, SeverityCritical, Result{Code: CodeServiceCannotProcess}.AlertSeverity())
	assert.Equal(t, SeverityUpstream, Result{Code: "not_a_code"}.AlertSeverity())
}

func TestDeclaredCodeWinsOverTextRules(t *testing.T) {
	// The raw text alone would read as a moderation refusal; the plugin knows better.
	raw := Declare(CodeServiceUnavailable, "sensitive_content: line under maintenance")
	assert.True(t, strings.HasPrefix(raw, "[user_error:service_unavailable] "))

	assert.Equal(t, CodeServiceUnavailable, Classify(Input{Raw: raw, StatusCode: 400}).Code)
	assert.Equal(t, CodeServiceUnavailable, ClassifyFailReason(raw).Code)
	assert.Equal(t, CodeServiceUnavailable, ClassifyTaskFailure(raw, 400).Code)
	known, ok := ClassifyKnown(Input{Raw: raw})
	require.True(t, ok)
	assert.Equal(t, CodeServiceUnavailable, known.Code)

	without := "sensitive_content: line under maintenance"
	assert.Equal(t, CodeModerationPrompt, Classify(Input{Raw: without, StatusCode: 400}).Code)
}

// Task plugins' own validation texts seen in production. Each states a known
// error, so its owner reads it in their language instead of the English text.
func TestClassifyKnownPluginValidationTexts(t *testing.T) {
	for raw, want := range map[string]string{
		"prompt is required": CodePromptRequired,
		"JSON body required; pass reference media as https URLs":                                          CodeJSONBodyRequired,
		"aimasker, fenglang: JSON body required; pass reference media as https URLs":                      CodeJSONBodyRequired,
		"prompt must be at most 1900 characters":                                                          CodePromptTooLong,
		"seedance-2.5-AM ratio must be one of 21:9, 16:9, 4:3, 1:1, 3:4, 9:16":                            CodeInvalidResolution,
		"magi-2-MF resolution must be one of 1080p":                                                       CodeInvalidResolution,
		"seedance-2.0-YH seconds must be an integer between 4 and 15":                                     CodeInvalidDuration,
		"images must hold public http(s) URLs":                                                            CodeMaterialPublicURL,
		"first_image_url must hold public http(s) URLs":                                                   CodeMaterialPublicURL,
		"first/last frame images cannot be combined with reference media in one request":                  CodeFramesWithReferences,
		"seedance-2.5-deal2-YH does not take reference videos":                                            CodeNoReferenceVideo,
		"dola-seedream-5.5-t2i-YH generates one image per request; send several requests for more images": CodeSingleImageOnly,
	} {
		known, ok := ClassifyKnown(Input{Raw: raw})
		require.True(t, ok, raw)
		assert.Equal(t, want, known.Code, raw)
	}
	_, ok := ClassifyKnown(Input{Raw: "magi-2-AM takes at most 5 reference videos"})
	assert.False(t, ok, "text no rule states stays as the plugin wrote it")
}

func TestClassifyUnreachableReferenceNamesWhichOne(t *testing.T) {
	const tail = "（域名 a.b.c.dev）。这个地址在我们这边打不开（连接被重置 / 传输中断），可能是临时链接过期、有防盗链，或屏蔽了外部访问。"
	for _, tc := range []struct {
		raw    string
		result Result
	}{
		{"plugin fenglang@1.16.0 hook parseSubmitResponse failed: Error: 参考图无法访问：第 1 张参考图" + tail, Result{Code: CodeMaterialUnreachableImage, Params: map[string]any{"n": 1}}},
		{"参考视频无法访问：第 2 个参考视频" + tail, Result{Code: CodeMaterialUnreachableVideo, Params: map[string]any{"n": 2}}},
		{"参考音频无法访问：第 3 段参考音频" + tail, Result{Code: CodeMaterialUnreachableAudio, Params: map[string]any{"n": 3}}},
		// Without a place the customer still learns it is the link.
		{"参考图无法访问，请更换链接", Result{Code: CodeMaterialUnreachable}},
	} {
		assert.Equal(t, tc.result, Classify(Input{Raw: tc.raw, StatusCode: 502}), tc.raw)
		known, ok := ClassifyKnown(Input{Raw: tc.raw})
		assert.True(t, ok, tc.raw)
		assert.Equal(t, tc.result, known, tc.raw)
	}
	require.NoError(t, i18n.Init())
	result := Classify(Input{Raw: "参考图无法访问：第 1 张参考图" + tail, StatusCode: 502})
	assert.Contains(t, result.Translate("zh-CN"), "第 1 张参考图的链接打不开")
	assert.Equal(t, SeverityUser, result.AlertSeverity())
	assert.Equal(t, CodeMaterialUnreachable, ClassifyFailReason("参考图无法访问：第 1 张参考图"+tail).Code, "fail reasons carry no params")
}

func TestDeclareIgnoresUndeclarableCodes(t *testing.T) {
	for _, code := range []string{"", "not_a_code", CodeFallback, CodeGenerationFailed, CodeBalanceInsufficientDetail} {
		assert.Equal(t, "raw text", Declare(code, "raw text"), code)
	}
	assert.Equal(t, "[user_error:moderation_prompt] raw", Declare(" moderation_prompt ", "raw"))
}

func TestUnrecognizedMarksFallbacks(t *testing.T) {
	assert.True(t, Classify(Input{Raw: "something nobody has seen before"}).Unrecognized())
	assert.True(t, ClassifyFailReason("something nobody has seen before").Unrecognized())
	assert.False(t, Classify(Input{Raw: "涉及敏感内容", StatusCode: 400}).Unrecognized())
	assert.Equal(t, AlertCategoryUnrecognized, Result{Code: CodeFallback}.AlertCategory())
	assert.Equal(t, AlertCategoryUnrecognized, Result{Code: CodeGenerationFailed}.AlertCategory())
}

func TestNoFramesSaysWhetherItWasCharged(t *testing.T) {
	text := "该线路只支持参考素材，不支持首帧/尾帧"
	assert.Equal(t, CodeNoFrames, Classify(Input{Raw: text, StatusCode: 400}).Code)
	assert.Contains(t, messages[CodeNoFrames], "You were not charged")
	assert.Equal(t, CodeNoFramesRefunded, ClassifyFailReason(text).Code)
	assert.Contains(t, messages[CodeNoFramesRefunded], "refunded")
}
