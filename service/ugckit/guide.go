package ugckit

import (
	_ "embed"
	"strings"

	"github.com/QuantumNous/new-api/common"
)

// guide.json keeps the kit server-side, so only users who unlocked it get
// the text. It holds several templates, one per video format. Prompts stay in
// English; the rest is given per interface language.
//
//go:embed guide.json
var guideJSON []byte

type localized map[string]string

// StudioPreset is what the creation page loads for a step's prompt.
type StudioPreset struct {
	Kind  string `json:"kind"`
	Model string `json:"model"`
	Mode  string `json:"mode,omitempty"`
	Ratio string `json:"ratio,omitempty"`
}

// Example is a short clip or still that shows what a step makes.
type Example struct {
	Type   string `json:"type"` // video or image
	Src    string `json:"src"`
	Poster string `json:"poster,omitempty"`
}

type lessonSource struct {
	Id      string        `json:"id"`
	Title   localized     `json:"title"`
	Body    localized     `json:"body"`
	Tool    localized     `json:"tool"`
	Prompt  string        `json:"prompt"`
	Studio  *StudioPreset `json:"studio"`
	Example *Example      `json:"example"`
}

type guideSource struct {
	Templates []struct {
		Id      string         `json:"id"`
		Title   localized      `json:"title"`
		Summary localized      `json:"summary"`
		Lessons []lessonSource `json:"lessons"`
	} `json:"templates"`
	Tips []localized `json:"tips"`
}

// Lesson is one guide step in the reader's language.
type Lesson struct {
	Id      string        `json:"id"`
	Title   string        `json:"title"`
	Body    string        `json:"body"`
	Tool    string        `json:"tool,omitempty"`
	Prompt  string        `json:"prompt,omitempty"`
	Studio  *StudioPreset `json:"studio,omitempty"`
	Example *Example      `json:"example,omitempty"`
}

// Template is one video format with its own steps; the first is the
// default walkthrough.
type Template struct {
	Id      string   `json:"id"`
	Title   string   `json:"title"`
	Summary string   `json:"summary"`
	Lessons []Lesson `json:"lessons"`
}

// Guide is the unlocked kit in the reader's language.
type Guide struct {
	Templates []Template `json:"templates"`
	Tips      []string   `json:"tips"`
}

var source = mustLoadGuide()

func mustLoadGuide() guideSource {
	var guide guideSource
	if err := common.Unmarshal(guideJSON, &guide); err != nil {
		panic("ugckit: invalid guide.json: " + err.Error())
	}
	return guide
}

// pick returns the text for lang, falling back to English.
func (text localized) pick(lang string) string {
	if value, ok := text[lang]; ok && value != "" {
		return value
	}
	return text["en"]
}

// guideLanguage maps an interface language such as zh-CN or en-US to a key
// of guide.json.
func guideLanguage(lang string) string {
	lang = strings.ToLower(strings.TrimSpace(lang))
	switch {
	case lang == "zh-tw" || lang == "zh-hk" || lang == "zhtw" || strings.HasPrefix(lang, "zh-hant"):
		return "zh-TW"
	case strings.HasPrefix(lang, "zh"):
		return "zh"
	}
	base, _, _ := strings.Cut(lang, "-")
	return base
}

// GuideFor returns the guide in lang, English where a text has no translation.
func GuideFor(lang string) Guide {
	key := guideLanguage(lang)
	guide := Guide{Templates: make([]Template, 0, len(source.Templates)), Tips: make([]string, 0, len(source.Tips))}
	for _, template := range source.Templates {
		lessons := make([]Lesson, 0, len(template.Lessons))
		for _, lesson := range template.Lessons {
			lessons = append(lessons, Lesson{
				Id:      lesson.Id,
				Title:   lesson.Title.pick(key),
				Body:    lesson.Body.pick(key),
				Tool:    lesson.Tool.pick(key),
				Prompt:  lesson.Prompt,
				Studio:  lesson.Studio,
				Example: lesson.Example,
			})
		}
		guide.Templates = append(guide.Templates, Template{
			Id:      template.Id,
			Title:   template.Title.pick(key),
			Summary: template.Summary.pick(key),
			Lessons: lessons,
		})
	}
	for _, tip := range source.Tips {
		guide.Tips = append(guide.Tips, tip.pick(key))
	}
	return guide
}

// KnownStep reports whether id names a step of any template.
func KnownStep(id string) bool {
	for _, template := range source.Templates {
		for _, lesson := range template.Lessons {
			if lesson.Id == id {
				return true
			}
		}
	}
	return false
}
