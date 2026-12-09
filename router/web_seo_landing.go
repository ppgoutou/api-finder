package router

import (
	"net/http"
	"slices"
	"strings"

	"github.com/gin-gonic/gin"
)

// Model family landing pages live under /video-api: one page per model family
// (every line and variant of Seedance 2.0 on one page, and so on), written for
// the searches people make ("seedance 2.0 api", "is seedance 2.0 open
// source"). The server renders their copy for crawlers and serves the same
// copy to the React page, so this file is the only place it is written.
// Prices are not part of the copy: the React page shows them from /api/pricing.

const seoLandingRoot = "/video-api"

// seoLandingJAPrefix puts a landing page in Japanese: /ja/video-api/happywan
// is the Japanese version of /video-api/happywan.
const seoLandingJAPrefix = "/ja"

// splitLandingLang returns the language of a landing page path ("en" or "ja")
// and the path without its language prefix.
func splitLandingLang(path string) (lang string, rest string) {
	rest, ok := strings.CutPrefix(path, seoLandingJAPrefix)
	if ok && (rest == seoLandingRoot || strings.HasPrefix(rest, seoLandingRoot+"/")) {
		return "ja", rest
	}
	return "en", path
}

// landingHref is the address of a landing page in lang; an empty slug is the
// /video-api index.
func landingHref(lang string, slug string) string {
	href := seoLandingRoot
	if slug != "" {
		href += "/" + slug
	}
	if lang == "ja" {
		href = seoLandingJAPrefix + href
	}
	return href
}

// landingHub returns the title and description of the /video-api index in lang.
func landingHub(lang string) (title string, description string) {
	if lang == "ja" {
		return seoLandingHubTitleJA, seoLandingHubDescriptionJA
	}
	return seoLandingHubTitle, seoLandingHubDescription
}

// otherLandingLang is the language a landing page in lang links to.
func otherLandingLang(lang string) string {
	if lang == "ja" {
		return "en"
	}
	return "ja"
}

// landingCommonFAQ returns the questions that follow every page's own, in lang.
func landingCommonFAQ(lang string) []seoLandingFAQ {
	if lang == "ja" {
		return seoLandingCommonFAQJA
	}
	return seoLandingCommonFAQ
}

type seoLandingSection struct {
	Heading string `json:"heading"`
	Body    string `json:"body"`
}

type seoLandingFAQ struct {
	Question string `json:"question"`
	Answer   string `json:"answer"`
}

type seoLanding struct {
	Slug string `json:"slug"`
	// Name is the family as people search for it, e.g. "Seedance 2.0".
	Name        string              `json:"name"`
	Title       string              `json:"title"`
	Description string              `json:"description"`
	Intro       string              `json:"intro"`
	Highlights  []string            `json:"highlights"`
	Sections    []seoLandingSection `json:"sections"`
	FAQ         []seoLandingFAQ     `json:"faq"`
	// prefixes pick the family's models out of the visitor pricing list.
	prefixes []string
}

// seoLandingCommonFAQ follows each family's own questions.
var seoLandingCommonFAQ = []seoLandingFAQ{
	{
		Question: "Do I need a BytePlus, Volcano Engine or Alibaba Cloud account?",
		Answer:   "No. Sign up with an email or Google account, top up your balance by card and call the API with one API key. There is no enterprise contract, monthly fee or minimum spend.",
	},
	{
		Question: "Can I use it without writing code?",
		Answer:   "Yes. The browser video studio runs the same models: write a prompt, add reference images or clips and download the result. The API is there when you want to automate it.",
	},
	{
		Question: "What happens if a generation fails?",
		Answer:   "Failed tasks are refunded to your balance automatically, and the error message tells you whether to change the request or simply try again.",
	},
}

var seoLandings = []seoLanding{
	{
		Slug:        "seedance-2-0",
		Name:        "Seedance 2.0",
		Title:       "Seedance 2.0 API: Pricing per Second, Docs and Examples",
		Description: "Use the ByteDance Seedance 2.0 video API with one API key: text-to-video, first and last frames and reference media at 480p to 1080p, 4–15 seconds, billed per second.",
		Intro:       "Seedance 2.0 is ByteDance's video generation model. Call it through one OpenAI-style video API, or use it in the browser studio, and pay only for the seconds you generate.",
		Highlights: []string{
			"480p, 720p and 1080p, 4 to 15 seconds per clip",
			"Aspect ratios 16:9, 9:16, 1:1, 4:3, 3:4, 21:9 and 9:21",
			"Text to video, first frame, or first and last frames",
			"Reference media: up to 9 images, 3 videos and 3 audio clips",
			"Standard, Fast and Mini lines for quality, speed or cost",
		},
		Sections: []seoLandingSection{
			{
				Heading: "What you can build with the Seedance 2.0 API",
				Body:    "Product shots and e-commerce ads from one photo, vertical clips for TikTok, Reels and Shorts, storyboards and previs, and animated characters that keep their look across shots. Give it a prompt, pin the opening frame with an image, or point it at reference clips to copy their motion and camera work.",
			},
			{
				Heading: "Which Seedance 2.0 line to choose",
				Body:    "The standard line gives the best image quality up to 1080p. Fast returns results sooner at 480p or 720p, and Mini costs the least for drafts and high-volume work. All three take the same request format, so switching is a one-word change to the model field.",
			},
			{
				Heading: "How billing works",
				Body:    "Seedance 2.0 is billed per generated second, priced by resolution. There is no subscription; your balance is charged when a video finishes, and failed tasks are refunded. VIP members pay less on every line.",
			},
		},
		FAQ: []seoLandingFAQ{
			{
				Question: "Is Seedance 2.0 open source?",
				Answer:   "No. Seedance 2.0 is a proprietary ByteDance model and its weights are not released, so you cannot run it on your own GPUs. You use it through an API like this one.",
			},
			{
				Question: "How long can a Seedance 2.0 video be?",
				Answer:   "Each clip is 4 to 15 seconds. For longer videos, generate several clips and join them, using the last frame of one clip as the first frame of the next.",
			},
			{
				Question: "Can I mix reference media with a first frame?",
				Answer:   "No. A request uses either a first frame (optionally with a last frame) or reference media, not both. Reference media must be public HTTPS links that download directly.",
			},
		},
		prefixes: []string{"seedance-2.0-"},
	},
	{
		Slug:        "seedance-2-5",
		Name:        "Seedance 2.5",
		Title:       "Seedance 2.5 API: Pricing, Docs and Examples",
		Description: "Generate up to 30-second videos with the ByteDance Seedance 2.5 API: 480p to 1080p, up to 30 reference images and 10 reference videos, billed per second or per video.",
		Intro:       "Seedance 2.5 is ByteDance's newest video model, with clips up to 30 seconds and far more reference media than 2.0. Several lines run behind one API key, from the official model to faster and flat-priced lines.",
		Highlights: []string{
			"480p, 720p and 1080p (4K on the flat-priced line), 4 to 30 seconds",
			"Up to 30 reference images, 10 videos and 10 audio clips",
			"Text to video, first frame, or first and last frames",
			"Flash for speed, Stable for high concurrency, Flat for one price per video",
			"The official model also edits and extends existing videos",
		},
		Sections: []seoLandingSection{
			{
				Heading: "Why Seedance 2.5",
				Body:    "Longer clips mean fewer cuts: a full 30-second ad or scene comes out of one request. The larger reference budget keeps characters, products and voices consistent across a whole campaign.",
			},
			{
				Heading: "Which Seedance 2.5 line to choose",
				Body:    "The standard line is the default for quality. Flash is faster and cheaper at 480p and 720p. Stable is built for high concurrency when you run many jobs at once. Flat charges one price per video whatever the length, which suits long clips. The official Doubao model is billed by tokens and adds video editing and extension.",
			},
			{
				Heading: "How billing works",
				Body:    "Most lines are billed per generated second, priced by resolution; the Flat line is billed per video and the official model by tokens. Your balance is charged when the video finishes and failed tasks are refunded.",
			},
		},
		FAQ: []seoLandingFAQ{
			{
				Question: "What is the difference between Seedance 2.5 and 2.0?",
				Answer:   "Seedance 2.5 makes clips up to 30 seconds instead of 15 and accepts up to 30 reference images, 10 videos and 10 audio clips instead of 9, 3 and 3. Seedance 2.0 remains cheaper for short clips.",
			},
			{
				Question: "Is Seedance 2.5 open source?",
				Answer:   "No. Seedance 2.5 is a proprietary ByteDance model; it is available through APIs only.",
			},
		},
		prefixes: []string{"seedance-2.5-", "doubao-seedance-2-5"},
	},
	{
		Slug:        "happywan",
		Name:        "HappyWan",
		Title:       "HappyWan (Wan 4.0) API: Pricing, Docs and Examples",
		Description: "Use the HappyWan (Wan 4.0) video API: up to 45-second clips at 480p to 1080p with up to 50 reference images, 10 videos and 10 audio clips, billed per second.",
		Intro:       "HappyWan is the Wan 4.0 video model from Alibaba's Tongyi Wan team. It makes the longest clips on this site, up to 45 seconds, and takes the largest set of reference media.",
		Highlights: []string{
			"480p, 720p and 1080p, 2 to 45 seconds per clip",
			"Aspect ratios 16:9, 9:16, 1:1, 4:3 and 3:4",
			"Up to 50 reference images, 10 videos and 10 audio clips",
			"Text to video and reference media; no first or last frame",
		},
		Sections: []seoLandingSection{
			{
				Heading: "What HappyWan is good at",
				Body:    "Long, consistent scenes: a 45-second product story, a talking presenter or a music clip in one request, with characters and products held steady by dozens of reference images.",
			},
			{
				Heading: "How billing works",
				Body:    "HappyWan is billed per generated second, priced by resolution. Your balance is charged when the video finishes and failed tasks are refunded.",
			},
		},
		FAQ: []seoLandingFAQ{
			{
				Question: "Is HappyWan the same as Wan 4.0?",
				Answer:   "Yes. HappyWan is the name of the Wan 4.0 video generation model.",
			},
			{
				Question: "Can I set a first frame with HappyWan?",
				Answer:   "No. HappyWan takes a text prompt and reference media. To pin the opening shot, use a Seedance line with a first frame instead.",
			},
		},
		prefixes: []string{"happywan-"},
	},
	{
		Slug:        "magi-2",
		Name:        "MAGI-2",
		Title:       "MAGI-2 API: 1080p Video with Native Audio, Priced per Video",
		Description: "Use the Sand AI MAGI-2 video API: 1080p clips with sound generated together, 4 to 30 seconds, reference images, videos and audio, one price per video.",
		Intro:       "MAGI-2 from Sand AI generates picture and sound together in a single pass, at 1080p. It is priced per video, so a long clip costs the same as a short one.",
		Highlights: []string{
			"1080p with native audio",
			"4 to 30 seconds per clip (a 4–12 second line is also available)",
			"Aspect ratios 16:9, 9:16, 21:9, 4:3, 1:1 and 3:4",
			"Up to 10 reference images, 5 videos and 5 audio clips",
			"One price per video, whatever the length",
		},
		Sections: []seoLandingSection{
			{
				Heading: "When to choose MAGI-2",
				Body:    "When you need sound without a separate audio step, such as dialogue, ambience or effects that match the picture, and when your clips run long, since the price does not grow with duration.",
			},
			{
				Heading: "How billing works",
				Body:    "MAGI-2 is billed once per generated video, independent of its length. Your balance is charged when the video finishes and failed tasks are refunded.",
			},
		},
		FAQ: []seoLandingFAQ{
			{
				Question: "Does MAGI-2 support a first or last frame?",
				Answer:   "No. MAGI-2 takes a text prompt and reference media, but not start or end frames.",
			},
		},
		prefixes: []string{"magi-2-"},
	},
	{
		Slug:        "wan-3",
		Name:        "Wan 3.0",
		Title:       "Wan 3.0 API: Low-Cost AI Video, Pricing and Docs",
		Description: "Use the Alibaba Tongyi Wan 3.0 video API: 480p and 720p clips of 2 to 30 seconds with reference images, videos and audio, billed per second.",
		Intro:       "Wan 3.0 is Alibaba Tongyi's video model and the lowest-cost way to make AI video here, at 480p or 720p with clips up to 30 seconds.",
		Highlights: []string{
			"480p and 720p, 2 to 30 seconds per clip",
			"Aspect ratios 16:9, 9:16, 1:1, 4:3, 3:4, 21:9 and 9:21",
			"Up to 10 reference images, 5 videos and 5 audio clips",
			"Text to video and reference media; no first or last frame",
		},
		Sections: []seoLandingSection{
			{
				Heading: "When to choose Wan 3.0",
				Body:    "Drafts, social clips and high-volume jobs where cost matters more than 1080p detail. Prototype with Wan 3.0, then render the final cut with Seedance or HappyWan.",
			},
			{
				Heading: "How billing works",
				Body:    "Wan 3.0 is billed per generated second, priced by resolution. Your balance is charged when the video finishes and failed tasks are refunded.",
			},
		},
		FAQ: []seoLandingFAQ{
			{
				Question: "What is the difference between Wan 3.0 and HappyWan?",
				Answer:   "HappyWan (Wan 4.0) goes up to 1080p and 45 seconds and takes far more reference media. Wan 3.0 stops at 720p and 30 seconds and costs less.",
			},
		},
		prefixes: []string{"wan3-"},
	},
}

const seoLandingHubTitle = "AI Video Generation APIs: Seedance, HappyWan, MAGI-2 and Wan"
const seoLandingHubDescription = "Compare the AI video APIs available with one key: ByteDance Seedance 2.0 and 2.5, HappyWan (Wan 4.0), MAGI-2 and Wan 3.0. Resolutions, clip lengths, reference media and billing."

// seoLandingView is a landing page with the visitor models it covers.
type seoLandingView struct {
	seoLanding
	Href   string     `json:"href"`
	Models []seoModel `json:"models"`
	// Related are the other families, for links between pages.
	Related []seoLink `json:"related"`
	// Sample creates a video with the family's first model.
	Sample string `json:"sample"`
	// Alternate is the same page in the other language, if it has one.
	Alternate string `json:"alternate,omitempty"`
}

// visibleLandings lists the landing pages in lang that cover at least one
// model a visitor can see, so a family taken off sale drops out of the site.
func visibleLandings(models []seoModel, lang string) []seoLandingView {
	var views []seoLandingView
	for _, landing := range seoLandings {
		translation, translated := seoLandingJA[landing.Slug]
		if lang == "ja" && !translated {
			continue
		}
		var covered []seoModel
		for _, m := range models {
			if slices.ContainsFunc(landing.prefixes, func(prefix string) bool { return strings.HasPrefix(m.ID, prefix) }) {
				covered = append(covered, m)
			}
		}
		if len(covered) == 0 {
			continue
		}
		view := seoLandingView{seoLanding: landing, Href: landingHref(lang, landing.Slug), Models: covered}
		switch {
		case lang == "ja":
			view.Title, view.Description, view.Intro = translation.Title, translation.Description, translation.Intro
			view.Highlights, view.Sections, view.FAQ = translation.Highlights, translation.Sections, translation.FAQ
			view.Alternate = landingHref("en", landing.Slug)
		case translated:
			view.Alternate = landingHref("ja", landing.Slug)
		}
		views = append(views, view)
	}
	for i := range views {
		for j, other := range views {
			if i != j {
				views[i].Related = append(views[i].Related, seoLink{Href: other.Href, Label: other.Name + " API"})
			}
		}
	}
	return views
}

// landingForPath returns the landing page at path, in the language of its
// prefix; hub is true for the /video-api index itself.
func landingForPath(path string, models []seoModel) (views []seoLandingView, current *seoLandingView, hub bool, found bool) {
	lang, path := splitLandingLang(strings.TrimSuffix(path, "/"))
	rest, ok := strings.CutPrefix(path, seoLandingRoot)
	if !ok || (rest != "" && !strings.HasPrefix(rest, "/")) {
		return nil, nil, false, false
	}
	views = visibleLandings(models, lang)
	if rest == "" {
		return views, nil, true, len(views) > 0
	}
	slug := strings.TrimPrefix(rest, "/")
	index := slices.IndexFunc(views, func(v seoLandingView) bool { return v.Slug == slug })
	if index < 0 {
		return views, nil, false, false
	}
	return views, &views[index], false, true
}

func landingSample(baseURL string, modelID string) string {
	return strings.Join([]string{
		"curl " + baseURL + "/v1/videos \\",
		`  -H "Authorization: Bearer $API_KEY" \`,
		`  -H "Content-Type: application/json" \`,
		"  -d '{",
		`    "model": "` + modelID + `",`,
		`    "prompt": "A red sports car drifts through a rainy neon street at night, low tracking shot",`,
		`    "seconds": 5,`,
		`    "resolution": "720p",`,
		`    "ratio": "16:9"`,
		"  }'",
	}, "\n")
}

// getSEOLanding serves a landing page's copy to the React page, or the list of
// pages for the hub when no slug is given; ?lang=ja serves the Japanese copy.
func getSEOLanding(c *gin.Context) {
	models := visitorModels()
	lang := "en"
	if c.Query("lang") == "ja" {
		lang = "ja"
	}
	path := landingHref(lang, c.Param("slug"))
	views, current, hub, found := landingForPath(path, models)
	if !found {
		c.JSON(http.StatusNotFound, gin.H{"success": false, "message": "Page not found"})
		return
	}
	if hub {
		title, description := landingHub(lang)
		c.JSON(http.StatusOK, gin.H{"success": true, "data": gin.H{
			"title":       title,
			"description": description,
			"pages":       views,
			"alternate":   landingHref(otherLandingLang(lang), ""),
		}})
		return
	}
	snap := readSEOSnapshot(c)
	current.Sample = landingSample(snap.baseURL, current.Models[0].ID)
	current.FAQ = append(slices.Clip(current.FAQ), landingCommonFAQ(lang)...)
	c.JSON(http.StatusOK, gin.H{"success": true, "data": current})
}
