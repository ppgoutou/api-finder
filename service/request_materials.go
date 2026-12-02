package service

import (
	"io"
	"strings"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

// Bounds on what a log keeps of one request's materials. Bodies above
// maxMaterialsBodyBytes are skipped rather than parsed: they carry inline
// files, which are counted only through the JSON walk of smaller bodies.
const (
	maxMaterialsBodyBytes  = 4 << 20
	maxMaterialsPromptRune = 4000
	maxMaterialsReferences = 30
	maxMaterialsURLBytes   = 2048
)

// RequestMaterialReference is one reference file a generation request named,
// by address only.
type RequestMaterialReference struct {
	Kind string `json:"kind"`
	URL  string `json:"url"`
}

// RequestMaterials is what an admin sees of a generation request's inputs:
// the prompt and the addresses of the reference media.
type RequestMaterials struct {
	Prompt      string                     `json:"prompt,omitempty"`
	References  []RequestMaterialReference `json:"references,omitempty"`
	InlineFiles int                        `json:"inline_files,omitempty"`
	Truncated   bool                       `json:"truncated,omitempty"`
}

// AppendRequestMaterialsAdminInfo records the prompt and reference media
// addresses of a generation request (one whose JSON body has a top-level
// prompt) under admin_info.materials, so an admin can see what a failed or
// billed request was made from. Chat and other requests are left as they are.
func AppendRequestMaterialsAdminInfo(c *gin.Context, other *model.LogOther) {
	if c == nil || c.Request == nil || other == nil {
		return
	}
	if !strings.HasPrefix(c.Request.Header.Get("Content-Type"), "application/json") {
		return
	}
	storage, err := common.GetBodyStorage(c)
	if err != nil || storage.Size() == 0 || storage.Size() > maxMaterialsBodyBytes {
		return
	}
	reader, err := storage.NewReader()
	if err != nil {
		return
	}
	defer reader.Close()
	body, err := io.ReadAll(io.LimitReader(reader, maxMaterialsBodyBytes))
	if err != nil {
		return
	}
	if materials := RequestMaterialsFromJSON(body); materials != nil {
		other.SetAdmin("materials", materials)
	}
}

// RequestMaterialsFromJSON extracts the prompt and reference addresses of a
// generation request body. It returns nil when the body is not a JSON object
// with a non-empty top-level prompt.
func RequestMaterialsFromJSON(body []byte) *RequestMaterials {
	var request map[string]any
	if err := common.Unmarshal(body, &request); err != nil {
		return nil
	}
	prompt, _ := request["prompt"].(string)
	prompt = strings.TrimSpace(prompt)
	if prompt == "" {
		return nil
	}
	materials := &RequestMaterials{Prompt: prompt}
	if utf8.RuneCountInString(prompt) > maxMaterialsPromptRune {
		materials.Prompt = string([]rune(prompt)[:maxMaterialsPromptRune])
		materials.Truncated = true
	}
	materials.collect(request, "")
	return materials
}

// collect walks a decoded JSON value and keeps every http(s) address found
// under a media-like name. hint is the lowercased name of the member the value
// sits in, or the type of the reference object it belongs to.
func (m *RequestMaterials) collect(value any, hint string) {
	switch typed := value.(type) {
	case map[string]any:
		// A reference object like {type: "video", role: "first_frame", url}
		// names its kind itself.
		objectHint := hint
		if kind, ok := typed["type"].(string); ok && kind != "" {
			objectHint = strings.ToLower(kind)
			if role, ok := typed["role"].(string); ok && role != "" {
				objectHint += " " + strings.ToLower(role)
			}
		}
		for key, item := range typed {
			if key == "prompt" || key == "type" || key == "role" {
				continue
			}
			name := strings.ToLower(key)
			if isNonMaterialName(name) {
				continue
			}
			childHint := name
			if name == "url" || name == "uri" || name == "file" {
				childHint = objectHint
			}
			m.collect(item, childHint)
		}
	case []any:
		for _, item := range typed {
			m.collect(item, hint)
		}
	case string:
		m.addAddress(strings.TrimSpace(typed), hint)
	}
}

func (m *RequestMaterials) addAddress(address string, hint string) {
	lower := strings.ToLower(address)
	if strings.HasPrefix(lower, "data:") {
		m.InlineFiles++
		return
	}
	if !strings.HasPrefix(lower, "https://") && !strings.HasPrefix(lower, "http://") {
		return
	}
	kind := materialKind(hint, lower)
	if kind == "" {
		return
	}
	if len(m.References) >= maxMaterialsReferences || len(address) > maxMaterialsURLBytes {
		m.Truncated = true
		return
	}
	m.References = append(m.References, RequestMaterialReference{Kind: kind, URL: address})
}

// isNonMaterialName reports members whose addresses are not inputs, such as
// where to deliver a result.
func isNonMaterialName(name string) bool {
	for _, word := range []string{"callback", "webhook", "notify", "return_url", "redirect"} {
		if strings.Contains(name, word) {
			return true
		}
	}
	return false
}

// materialKind names a reference from the member it was found in, falling
// back to the file extension; an address under no media-like name is not kept.
func materialKind(hint string, address string) string {
	switch {
	case strings.Contains(hint, "first"):
		return "first_frame"
	case strings.Contains(hint, "last"):
		return "last_frame"
	case strings.Contains(hint, "video"):
		return "video"
	case strings.Contains(hint, "audio"):
		return "audio"
	case strings.Contains(hint, "image"), strings.Contains(hint, "img"), strings.Contains(hint, "frame"):
		return "image"
	}
	path := address
	if before, _, found := strings.Cut(path, "?"); found {
		path = before
	}
	for _, ext := range []string{".mp4", ".mov", ".webm"} {
		if strings.HasSuffix(path, ext) {
			return "video"
		}
	}
	for _, ext := range []string{".mp3", ".wav", ".m4a", ".aac", ".ogg"} {
		if strings.HasSuffix(path, ext) {
			return "audio"
		}
	}
	for _, ext := range []string{".jpg", ".jpeg", ".png", ".webp", ".gif"} {
		if strings.HasSuffix(path, ext) {
			return "image"
		}
	}
	if strings.Contains(hint, "reference") || strings.Contains(hint, "media") || strings.Contains(hint, "file") || strings.Contains(hint, "input") {
		return "file"
	}
	return ""
}
