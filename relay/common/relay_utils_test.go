package common

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestSanitizeURLForLogMasksSensitiveQueryValues(t *testing.T) {
	rawURL := "https://example.test/v1beta/models/gemini:streamGenerateContent?alt=sse&key=sk-secret&access_token=ya29-secret&api-version=2024-02-01"

	got := SanitizeURLForLog(rawURL)

	assert.NotContains(t, got, "sk-secret")
	assert.NotContains(t, got, "ya29-secret")
	parsedURL, err := url.Parse(got)
	require.NoError(t, err)
	query := parsedURL.Query()
	assert.Equal(t, "***masked***", query.Get("key"))
	assert.Equal(t, "***masked***", query.Get("access_token"))
	assert.Equal(t, "sse", query.Get("alt"))
	assert.Equal(t, "2024-02-01", query.Get("api-version"))
}

func TestSanitizeURLForLogMasksAWSAndSecretLikeQueryKeys(t *testing.T) {
	rawURL := "https://example.test/path?X-Amz-Credential=credential&X-Amz-Signature=signature&session_token=session&client_secret=secret&model=gpt-test"

	got := SanitizeURLForLog(rawURL)

	assert.NotContains(t, got, "X-Amz-Credential=credential")
	assert.NotContains(t, got, "X-Amz-Signature=signature")
	assert.NotContains(t, got, "session_token=session")
	assert.NotContains(t, got, "client_secret=secret")
	parsedURL, err := url.Parse(got)
	require.NoError(t, err)
	query := parsedURL.Query()
	assert.Equal(t, "***masked***", query.Get("X-Amz-Credential"))
	assert.Equal(t, "***masked***", query.Get("X-Amz-Signature"))
	assert.Equal(t, "***masked***", query.Get("session_token"))
	assert.Equal(t, "***masked***", query.Get("client_secret"))
	assert.Equal(t, "gpt-test", query.Get("model"))
}

func TestSanitizeURLForLogKeepsURLWithoutSensitiveQuery(t *testing.T) {
	rawURL := "https://example.test/v1/chat/completions?api-version=2024-02-01&alt=sse"

	got := SanitizeURLForLog(rawURL)

	assert.Equal(t, rawURL, got)
}

func TestValidateMultipartDirectNormalizesImageField(t *testing.T) {
	gin.SetMode(gin.TestMode)
	body := strings.NewReader(`{"model":"wan2.7-i2v","prompt":"animate","image":" https://example.com/first.png "}`)
	request := httptest.NewRequest(http.MethodPost, "/v1/video/generations", body)
	request.Header.Set("Content-Type", "application/json")
	recorder := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(recorder)
	context.Request = request
	info := &RelayInfo{
		TaskRelayInfo: &TaskRelayInfo{},
	}

	taskErr := ValidateMultipartDirect(context, info)

	require.Nil(t, taskErr)
	storedReq, err := GetTaskRequest(context)
	require.NoError(t, err)
	require.Equal(t, []string{"https://example.com/first.png"}, storedReq.Images)
	require.Equal(t, constant.TaskActionImageToVideo, info.Action)
}

// TestTaskDurationBounds guards the billing invariant that user-supplied
// video duration (a quota multiplier via OtherRatio "seconds") is bounded, so
// it can never overflow quota calculation into a negative charge.
func TestTaskDurationBounds(t *testing.T) {
	gin.SetMode(gin.TestMode)

	newContext := func(t *testing.T, body string) (*gin.Context, *RelayInfo) {
		request := httptest.NewRequest(http.MethodPost, "/v1/video/generations", strings.NewReader(body))
		request.Header.Set("Content-Type", "application/json")
		context, _ := gin.CreateTestContext(httptest.NewRecorder())
		context.Request = request
		return context, &RelayInfo{TaskRelayInfo: &TaskRelayInfo{}}
	}

	tests := []struct {
		name    string
		body    string
		wantErr bool
	}{
		{
			name:    "huge duration is rejected",
			body:    `{"model":"sora-2","prompt":"a cat","duration":9999999999}`,
			wantErr: true,
		},
		{
			name:    "huge seconds string is rejected",
			body:    `{"model":"sora-2","prompt":"a cat","seconds":"9999999999"}`,
			wantErr: true,
		},
		{
			name:    "negative duration is rejected",
			body:    `{"model":"sora-2","prompt":"a cat","duration":-8}`,
			wantErr: true,
		},
		{
			name: "normal duration is accepted",
			body: `{"model":"sora-2","prompt":"a cat","seconds":"8"}`,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name+" (multipart direct)", func(t *testing.T) {
			context, info := newContext(t, tt.body)
			taskErr := ValidateMultipartDirect(context, info)
			if tt.wantErr {
				require.NotNil(t, taskErr)
				require.Equal(t, "invalid_seconds", taskErr.Code)
			} else {
				require.Nil(t, taskErr)
			}
		})
		t.Run(tt.name+" (basic task request)", func(t *testing.T) {
			context, info := newContext(t, tt.body)
			taskErr := ValidateBasicTaskRequest(context, info, constant.TaskActionImageToVideo)
			if tt.wantErr {
				require.NotNil(t, taskErr)
				require.Equal(t, "invalid_seconds", taskErr.Code)
			} else {
				require.Nil(t, taskErr)
			}
		})
	}
}

func TestValidateTaskPromptLength(t *testing.T) {
	atLimit := strings.Repeat("猫", operation_setting.MaxTaskPromptLength)
	for _, tc := range []struct {
		name    string
		request any
		model   string
		wantErr bool
	}{
		{"legacy request at the limit", TaskSubmitReq{Prompt: atLimit}, "nanobanana-2-MF", false},
		{"legacy request one over", TaskSubmitReq{Prompt: atLimit + "猫"}, "nanobanana-2-MF", true},
		{"decoded body one over", map[string]any{"prompt": atLimit + "a"}, "", true},
		{"surrounding spaces are not counted", map[string]any{"prompt": "  " + atLimit + "\n"}, "", false},
		{"seedance at its limit", map[string]any{"prompt": strings.Repeat("猫", 8000)}, "seedance-2.5-stable-YH", false},
		{"seedance one over", map[string]any{"prompt": strings.Repeat("猫", 8001)}, "C-seedance-2.0", true},
		{"a model's own limit wins over its family's", map[string]any{"prompt": strings.Repeat("猫", 4000)}, "seedance-2.0-fast-YH", false},
		{"seedance 2.0 fast one over", map[string]any{"prompt": strings.Repeat("猫", 4001)}, "seedance-2.0-fast-YH", true},
		{"magi-2 at its limit", map[string]any{"prompt": strings.Repeat("猫", 15000)}, "magi-2-MF", false},
		{"magi-2 one over", map[string]any{"prompt": strings.Repeat("猫", 15001)}, "magi-2-MF", true},
		{"wan3 at its limit", map[string]any{"prompt": strings.Repeat("猫", 8000)}, "wan3-YH", false},
		{"wan 3.0 one over", map[string]any{"prompt": strings.Repeat("猫", 8001)}, "D-wan-3.0-P", true},
		{"happywan at its limit", map[string]any{"prompt": strings.Repeat("猫", 10000)}, "happywan-AM", false},
		{"happywan one over", map[string]any{"prompt": strings.Repeat("猫", 10001)}, "happywan-AM", true},
		{"muse video 2 x at its limit", map[string]any{"prompt": strings.Repeat("猫", 25000)}, "muse-video-2-x-MF", false},
		{"muse video 2 x one over", map[string]any{"prompt": strings.Repeat("猫", 25001)}, "muse-video-2-x-MF", true},
		{"other muse line one over its own limit", map[string]any{"prompt": strings.Repeat("猫", 10001)}, "muse-video-2-MF", true},
		{"seedream 5.5 at its limit", map[string]any{"prompt": strings.Repeat("猫", 1900)}, "seedream-5.5-MF", false},
		{"seedream 5.5 one over", map[string]any{"prompt": strings.Repeat("猫", 1901)}, "seedream-5.5-MF", true},
		{"body without a prompt", map[string]any{"model": "m"}, "m", false},
		{"no request", nil, "", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			taskErr := ValidateTaskPromptLength(tc.request, tc.model)
			if !tc.wantErr {
				assert.Nil(t, taskErr)
				return
			}
			require.NotNil(t, taskErr)
			assert.Equal(t, "prompt_too_long", taskErr.Code)
			assert.Equal(t, http.StatusBadRequest, taskErr.StatusCode)
			assert.True(t, taskErr.LocalError)
		})
	}
}
