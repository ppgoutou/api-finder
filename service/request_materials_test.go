package service

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestRequestMaterialsFromJSON(t *testing.T) {
	tests := []struct {
		name string
		body string
		want *RequestMaterials
	}{
		{
			name: "studio request with image, video and audio lists",
			body: `{"model":"magi-2-12s-AM","prompt":"和参考一样的声音@音频1","seconds":10,
				"images":["https://cn-media.example/a.png"],"videos":["https://cn-media.example/b.mp4"],
				"audios":["https://cn-media.example/c.wav"],"callback_url":"https://hook.example/done"}`,
			want: &RequestMaterials{Prompt: "和参考一样的声音@音频1", References: []RequestMaterialReference{
				{Kind: "audio", URL: "https://cn-media.example/c.wav"},
				{Kind: "image", URL: "https://cn-media.example/a.png"},
				{Kind: "video", URL: "https://cn-media.example/b.mp4"},
			}},
		},
		{
			name: "first and last frames, inline file counted",
			body: `{"prompt":"p","first_image_url":"https://x.example/1.jpg","last_image_url":"data:image/png;base64,AAAA"}`,
			want: &RequestMaterials{Prompt: "p", InlineFiles: 1, References: []RequestMaterialReference{
				{Kind: "first_frame", URL: "https://x.example/1.jpg"},
			}},
		},
		{
			name: "typed reference objects under metadata",
			body: `{"prompt":"p","metadata":{"references":[{"type":"video","role":"reference","url":"https://x.example/v"},{"type":"image","role":"last_frame","url":"https://x.example/l"}]}}`,
			want: &RequestMaterials{Prompt: "p", References: []RequestMaterialReference{
				{Kind: "video", URL: "https://x.example/v"},
				{Kind: "last_frame", URL: "https://x.example/l"},
			}},
		},
		{name: "chat request without a prompt", body: `{"messages":[{"role":"user","content":"hi"}]}`, want: nil},
		{name: "not JSON", body: `prompt=hi`, want: nil},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := RequestMaterialsFromJSON([]byte(tc.body))
			if tc.want == nil {
				assert.Nil(t, got)
				return
			}
			require.NotNil(t, got)
			assert.Equal(t, tc.want.Prompt, got.Prompt)
			assert.Equal(t, tc.want.InlineFiles, got.InlineFiles)
			assert.ElementsMatch(t, tc.want.References, got.References)
		})
	}

	t.Run("long prompt and many references are bounded", func(t *testing.T) {
		urls := make([]string, 0, maxMaterialsReferences+5)
		for range maxMaterialsReferences + 5 {
			urls = append(urls, `"https://x.example/a.png"`)
		}
		body := `{"prompt":"` + strings.Repeat("长", maxMaterialsPromptRune+10) + `","images":[` + strings.Join(urls, ",") + `]}`
		got := RequestMaterialsFromJSON([]byte(body))
		require.NotNil(t, got)
		assert.Equal(t, maxMaterialsPromptRune, len([]rune(got.Prompt)))
		assert.Len(t, got.References, maxMaterialsReferences)
		assert.True(t, got.Truncated)
	})
}
