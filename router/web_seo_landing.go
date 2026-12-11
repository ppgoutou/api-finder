package router

import (
	"net/http"
	"slices"
	"strings"

	"github.com/gin-gonic/gin"
)

// Model family landing pages live under /video-api and /image-api: one page
// per model family (every line and variant of Seedance 2.0 on one page, and so
// on), written for the searches people make ("seedance 2.0 api", "is seedance
// 2.0 open source"). The server renders their copy for crawlers and serves the
// same copy to the React page, so this file is the only place it is written.
// Prices are not part of the copy: the React page shows them from /api/pricing.

// seoLandingRoots are the index paths of the landing page kinds.
var seoLandingRoots = map[string]string{"video": "/video-api", "image": "/image-api"}

// seoLandingKinds are the landing page kinds in the order sites list them.
var seoLandingKinds = []string{"video", "image"}

// seoLandingJAPrefix puts a landing page in Japanese: /ja/video-api/happywan
// is the Japanese version of /video-api/happywan.
const seoLandingJAPrefix = "/ja"

// landingPath is a landing page address taken apart: its language ("en" or
// "ja"), its kind ("video" or "image") and its family slug, empty for the
// kind's index.
type landingPath struct {
	lang string
	kind string
	slug string
}

// parseLandingPath reads a landing page address; ok is false for any other path.
func parseLandingPath(path string) (landingPath, bool) {
	path = strings.TrimSuffix(path, "/")
	lang := "en"
	if rest, found := strings.CutPrefix(path, seoLandingJAPrefix); found && strings.HasPrefix(rest, "/") {
		lang, path = "ja", rest
	}
	for _, kind := range seoLandingKinds {
		rest, found := strings.CutPrefix(path, seoLandingRoots[kind])
		if !found || (rest != "" && !strings.HasPrefix(rest, "/")) {
			continue
		}
		return landingPath{lang: lang, kind: kind, slug: strings.TrimPrefix(rest, "/")}, true
	}
	return landingPath{lang: "en"}, false
}

// landingHref is the address of a landing page of kind in lang; an empty slug
// is the kind's index.
func landingHref(lang string, kind string, slug string) string {
	href := seoLandingRoots[kind]
	if slug != "" {
		href += "/" + slug
	}
	if lang == "ja" {
		href = seoLandingJAPrefix + href
	}
	return href
}

// landingHub returns the title and description of the index of kind in lang.
func landingHub(lang string, kind string) (title string, description string) {
	hub := seoLandingHubs[kind]
	if lang == "ja" {
		hub = seoLandingHubsJA[kind]
	}
	return hub.title, hub.description
}

// otherLandingLang is the language a landing page in lang links to.
func otherLandingLang(lang string) string {
	if lang == "ja" {
		return "en"
	}
	return "ja"
}

// landingCommonFAQ returns the questions that follow every page's own, in lang.
func landingCommonFAQ(lang string, kind string) []seoLandingFAQ {
	if lang == "ja" {
		return seoLandingCommonFAQJA[kind]
	}
	return seoLandingCommonFAQ[kind]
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
	// Kind is "video" or "image": the index the page belongs to.
	Kind string `json:"kind"`
	// prefixes pick the family's models out of the visitor pricing list.
	prefixes []string
}

// seoLandingHub is the title and description of one kind's index.
type seoLandingHub struct {
	title       string
	description string
}

// seoLandingCommonFAQ follows each family's own questions, by kind.
var seoLandingCommonFAQ = map[string][]seoLandingFAQ{
	"video": {{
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
		}},
	"image": {
		{
			Question: "Do I need an OpenAI, Google Cloud or Midjourney account?",
			Answer:   "No. Sign up with an email or Google account, top up your balance by card and call every model with one API key. There is no subscription, monthly fee or minimum spend.",
		},
		{
			Question: "Can I use it without writing code?",
			Answer:   "Yes. The browser studio runs the same image models: write a prompt, add reference images and download the result. The API is there when you want to automate it.",
		},
		{
			Question: "What happens if a generation fails?",
			Answer:   "Failed requests are not charged, and the error message tells you whether to change the request or simply try again.",
		},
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
		Kind:     "video",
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
		Kind:     "video",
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
		Kind:     "video",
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
		Kind:     "video",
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
		Kind:     "video",
		prefixes: []string{"wan3-"},
	},
	{
		Slug:        "nano-banana",
		Name:        "Nano Banana",
		Kind:        "image",
		Title:       "Nano Banana API: Pricing, Docs and Examples for Every Version",
		Description: "Use Google's Nano Banana image models with one API key: Nano Banana 3, 2.1, 2, Pro and Lite, text-to-image and image editing with up to 14 reference images, 1K to 4K, billed per image.",
		Intro:       "Nano Banana is the name of Google's Gemini image generation models, known for following instructions closely and editing photos while keeping faces and products intact. Every version runs behind one OpenAI-compatible Images API.",
		Highlights: []string{
			"Nano Banana 3, 2.1, 2, Pro and Lite in one place",
			"1K, 2K and 4K output (512 and 1K on Lite)",
			"Text to image and image to image with up to 14 reference images",
			"Aspect ratios from 1:1 to 21:9, or let the model decide",
			"OpenAI Images API: /v1/images/generations and /v1/images/edits",
		},
		Sections: []seoLandingSection{
			{
				Heading: "What you can do with the Nano Banana API",
				Body:    "Edit a photo by describing the change, put a product into a new scene, keep one character consistent across a whole set of images, or combine several reference images into one picture. It handles text inside images well, which suits posters, banners and thumbnails.",
			},
			{
				Heading: "Which Nano Banana version to choose",
				Body:    "Nano Banana 3 and 2.1 take the most reference images, up to 14. Pro and 2 are well-tested all-rounders with up to 9. Lite is the lowest-cost option for drafts and high volume at 512 or 1K. All versions take the same request format, so switching is a change to the model field.",
			},
			{
				Heading: "How billing works",
				Body:    "Nano Banana is billed per generated image; most versions are priced by resolution. There is no subscription, and failed requests are not charged.",
			},
		},
		FAQ: []seoLandingFAQ{
			{
				Question: "What is Nano Banana?",
				Answer:   "Nano Banana is the popular name of Google's Gemini image generation and editing models. Each version here is one of those models.",
			},
			{
				Question: "Can I send my own images to edit?",
				Answer:   "Yes. Pass public HTTPS links or Base64 images in the image field, or upload files to /v1/images/edits. Describe the change in the prompt.",
			},
		},
		prefixes: []string{"nanobanana-"},
	},
	{
		Slug:        "gpt-image",
		Name:        "GPT Image",
		Kind:        "image",
		Title:       "GPT Image API: GPT Image 2, 2.5 and 2.6 Pricing and Docs",
		Description: "Use OpenAI's GPT Image models with one API key: GPT Image 2.6, 2.5 Flare and Sunburst, and GPT Image 2. Up to 16 reference images, up to 4K, quality levels, billed per image.",
		Intro:       "GPT Image is OpenAI's image generation model family, strong at following long prompts, rendering text and editing images. Call it through the same OpenAI Images API you may already use.",
		Highlights: []string{
			"GPT Image 2.6, 2.5 Flare, 2.5 Sunburst and GPT Image 2",
			"Up to 4K, with quality from low to max",
			"Text to image and image to image with up to 16 reference images",
			"Transparent backgrounds on GPT Image 2 and 2.6",
			"Drop-in for the OpenAI Images API: change the base URL and key",
		},
		Sections: []seoLandingSection{
			{
				Heading: "What GPT Image is good at",
				Body:    "Layouts with readable text, such as posters, menus, slides and UI mockups; detailed scenes from long prompts; and edits that change one part of an image and leave the rest alone. Transparent output makes stickers, icons and product cut-outs easy.",
			},
			{
				Heading: "Which GPT Image version to choose",
				Body:    "GPT Image 2.6 is the newest and lets you pick the Flare or Sunburst series per request. GPT Image 2.5 Flare and Sunburst take up to 16 reference images and charge one price at every resolution and quality. GPT Image 2 adds output format control.",
			},
			{
				Heading: "How billing works",
				Body:    "GPT Image is billed per generated image. There is no subscription or token accounting to track, and failed requests are not charged.",
			},
		},
		FAQ: []seoLandingFAQ{
			{
				Question: "Is this compatible with the OpenAI SDK?",
				Answer:   "Yes. Point the OpenAI SDK's base URL at this site, use your API key here, and call images.generate or images.edit with a GPT Image model ID.",
			},
			{
				Question: "How long does one image take?",
				Answer:   "The API answers synchronously and high-quality 4K images can take minutes, so set your client timeout to 300 seconds or more.",
			},
		},
		prefixes: []string{"gpt-image-"},
	},
	{
		Slug:        "seedream",
		Name:        "Seedream",
		Kind:        "image",
		Title:       "Seedream 5.5 API: ByteDance Image Generation Pricing and Docs",
		Description: "Use the ByteDance Seedream 5.5 image API with one API key: 2K images from text or up to 10 reference images, wide and vertical formats, billed per image.",
		Intro:       "Seedream is ByteDance's image generation model, the image counterpart of Seedance. It makes 2K images from a prompt or from reference images, and pairs well with Seedance when you turn stills into video.",
		Highlights: []string{
			"2K output in 16:9, 9:16 and 21:9",
			"Text to image and image to image with up to 10 reference images",
			"A text-to-image line from 1K to 2K",
			"Prompts up to 1,900 characters",
		},
		Sections: []seoLandingSection{
			{
				Heading: "Seedream and Seedance together",
				Body:    "Design a key visual with Seedream, then use it as the first frame of a Seedance video. Both are ByteDance models, so the look carries over from still to motion.",
			},
			{
				Heading: "How billing works",
				Body:    "Seedream is billed per generated image. There is no subscription, and failed requests are not charged.",
			},
		},
		FAQ: []seoLandingFAQ{
			{
				Question: "Is Seedream open source?",
				Answer:   "No. Seedream is a proprietary ByteDance model; it is available through APIs only.",
			},
		},
		prefixes: []string{"seedream-", "dola-seedream-"},
	},
	{
		Slug:        "midjourney",
		Name:        "Midjourney",
		Kind:        "image",
		Title:       "Midjourney API: Generate Midjourney Images over HTTP",
		Description: "Generate Midjourney images through an OpenAI-compatible API: text to image or up to 4 reference images, ten aspect ratios, billed per image with no Midjourney subscription.",
		Intro:       "Midjourney is known for its artistic, polished look. Here you call it like any other image model, with one HTTP request and an API key, instead of working through Discord or the Midjourney website.",
		Highlights: []string{
			"Text to image and image to image with up to 4 reference images",
			"Aspect ratios from 1:1 to 21:9, including 9:16 for phones",
			"No Discord bot and no Midjourney subscription",
			"OpenAI Images API format",
		},
		Sections: []seoLandingSection{
			{
				Heading: "When to choose Midjourney",
				Body:    "Concept art, illustration, mood boards and editorial images where style matters more than exact layout or text. For precise edits or text in the image, try Nano Banana or GPT Image.",
			},
			{
				Heading: "How billing works",
				Body:    "Midjourney is billed per generated image. Your balance is charged only for images you receive, and failed requests are not charged.",
			},
		},
		FAQ: []seoLandingFAQ{
			{
				Question: "Do I need a Midjourney subscription?",
				Answer:   "No. You pay per image from your balance here; there is no Midjourney plan to buy.",
			},
			{
				Question: "How long does one image take?",
				Answer:   "Around a minute and a half in our tests. The API answers synchronously, so set your client timeout to 150 seconds or more.",
			},
		},
		prefixes: []string{"midjourney-"},
	},
	{
		Slug:        "qwen-image",
		Name:        "Qwen Image",
		Kind:        "image",
		Title:       "Qwen Image API: Fast, Low-Cost Image Generation",
		Description: "Use the Alibaba Qwen Image 2.1 Turbo API: text to image or up to 4 reference images, 720P to 2K, ten aspect ratios, billed per image.",
		Intro:       "Qwen Image is Alibaba Tongyi's image generation model. The Turbo line returns an image in about 20 seconds at a low price, which suits drafts and high-volume work.",
		Highlights: []string{
			"720P, 1K and 2K output",
			"Text to image and image to image with up to 4 reference images",
			"Aspect ratios from 1:1 to 21:9",
			"About 20 seconds per image in our tests",
		},
		Sections: []seoLandingSection{
			{
				Heading: "When to choose Qwen Image",
				Body:    "When speed and cost matter most: batches of product variations, social posts and drafts you will refine later with a larger model.",
			},
			{
				Heading: "How billing works",
				Body:    "Qwen Image is billed per generated image, priced by resolution. Failed requests are not charged.",
			},
		},
		FAQ: []seoLandingFAQ{
			{
				Question: "Does Qwen Image handle Japanese and Chinese text?",
				Answer:   "Qwen models are trained on Chinese and other Asian languages as well as English, so prompts in those languages work. Check text rendered inside images before you publish.",
			},
		},
		prefixes: []string{"qwen-image-"},
	},
	{
		Slug:        "kling-image",
		Name:        "Kling Image",
		Kind:        "image",
		Title:       "Kling 4.0 Image API: 2K and 4K Image Generation",
		Description: "Use the Kuaishou Kling 4.0 Image API: 2K and 4K images from text, ten aspect ratios, billed per image.",
		Intro:       "Kling Image is the image model from Kuaishou's Kling team. Version 4.0 renders text-to-image at 2K or 4K for sharp, print-ready results.",
		Highlights: []string{
			"2K and 4K output",
			"Aspect ratios from 1:1 to 21:9",
			"Text to image (reference images are not supported)",
		},
		Sections: []seoLandingSection{
			{
				Heading: "When to choose Kling Image",
				Body:    "When you need large, detailed images from a prompt alone, such as wallpapers, key visuals and print. For edits from reference images, use Nano Banana or GPT Image.",
			},
			{
				Heading: "How billing works",
				Body:    "Kling Image is billed per generated image, priced by resolution. Failed requests are not charged.",
			},
		},
		FAQ: []seoLandingFAQ{
			{
				Question: "Is this the same Kling as the video model?",
				Answer:   "It comes from the same Kuaishou team. This page covers the image model; it makes still images, not video.",
			},
		},
		prefixes: []string{"kling-v4-image"},
	},
}

var seoLandingHubs = map[string]seoLandingHub{
	"video": {
		title:       "AI Video Generation APIs: Seedance, HappyWan, MAGI-2 and Wan",
		description: "Compare the AI video APIs available with one key: ByteDance Seedance 2.0 and 2.5, HappyWan (Wan 4.0), MAGI-2 and Wan 3.0. Resolutions, clip lengths, reference media and billing.",
	},
	"image": {
		title:       "AI Image Generation APIs: Nano Banana, GPT Image, Seedream and Midjourney",
		description: "Compare the AI image APIs available with one key: Google Nano Banana, OpenAI GPT Image, ByteDance Seedream, Midjourney, Qwen Image and Kling Image. Resolutions, reference images and billing.",
	},
}

// seoLandingView is a landing page with the visitor models it covers.
type seoLandingView struct {
	seoLanding
	Href   string     `json:"href"`
	Models []seoModel `json:"models"`
	// Related are the other families of the same kind, for links between pages.
	Related []seoLink `json:"related"`
	// Sample creates a video or an image with the family's first model.
	Sample string `json:"sample"`
	// Alternate is the same page in the other language, if it has one.
	Alternate string `json:"alternate,omitempty"`
}

// visibleLandings lists the landing pages of kind in lang that cover at least
// one model a visitor can see, so a family taken off sale drops out of the
// site. An empty kind lists every kind.
func visibleLandings(models []seoModel, lang string, kind string) []seoLandingView {
	var views []seoLandingView
	for _, landing := range seoLandings {
		if kind != "" && landing.Kind != kind {
			continue
		}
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
		view := seoLandingView{seoLanding: landing, Href: landingHref(lang, landing.Kind, landing.Slug), Models: covered}
		switch {
		case lang == "ja":
			view.Title, view.Description, view.Intro = translation.Title, translation.Description, translation.Intro
			view.Highlights, view.Sections, view.FAQ = translation.Highlights, translation.Sections, translation.FAQ
			view.Alternate = landingHref("en", landing.Kind, landing.Slug)
		case translated:
			view.Alternate = landingHref("ja", landing.Kind, landing.Slug)
		}
		views = append(views, view)
	}
	for i := range views {
		for j, other := range views {
			if i != j && other.Kind == views[i].Kind {
				views[i].Related = append(views[i].Related, seoLink{Href: other.Href, Label: other.Name + " API"})
			}
		}
	}
	return views
}

// landingForPath returns the landing pages of the kind and language at path
// and the one path names; current is nil for the kind's index.
func landingForPath(at landingPath, models []seoModel) (views []seoLandingView, current *seoLandingView, found bool) {
	views = visibleLandings(models, at.lang, at.kind)
	if at.slug == "" {
		return views, nil, len(views) > 0
	}
	index := slices.IndexFunc(views, func(v seoLandingView) bool { return v.Slug == at.slug })
	if index < 0 {
		return views, nil, false
	}
	return views, &views[index], true
}

// landingSample is a curl request that creates a video or an image with modelID.
func landingSample(baseURL string, kind string, modelID string) string {
	if kind == "image" {
		return strings.Join([]string{
			"curl " + baseURL + "/v1/images/generations \\",
			`  -H "Authorization: Bearer $API_KEY" \`,
			`  -H "Content-Type: application/json" \`,
			"  -d '{",
			`    "model": "` + modelID + `",`,
			`    "prompt": "A glass perfume bottle on wet black stone, soft studio light, product photo",`,
			`    "aspect_ratio": "16:9"`,
			"  }'",
		}, "\n")
	}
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
// pages for the index when no slug is given; ?lang=ja serves the Japanese
// copy. The route says the kind: /api/seo/video-api or /api/seo/image-api.
func getSEOLanding(c *gin.Context) {
	models := visitorModels()
	at := landingPath{lang: "en", kind: "video", slug: c.Param("slug")}
	if c.Query("lang") == "ja" {
		at.lang = "ja"
	}
	if strings.HasPrefix(c.FullPath(), "/api/seo"+seoLandingRoots["image"]) {
		at.kind = "image"
	}
	views, current, found := landingForPath(at, models)
	if !found {
		c.JSON(http.StatusNotFound, gin.H{"success": false, "message": "Page not found"})
		return
	}
	if current == nil {
		title, description := landingHub(at.lang, at.kind)
		c.JSON(http.StatusOK, gin.H{"success": true, "data": gin.H{
			"title":       title,
			"description": description,
			"pages":       views,
			"alternate":   landingHref(otherLandingLang(at.lang), at.kind, ""),
		}})
		return
	}
	snap := readSEOSnapshot(c)
	current.Sample = landingSample(snap.baseURL, current.Kind, current.Models[0].ID)
	current.FAQ = append(slices.Clip(current.FAQ), landingCommonFAQ(at.lang, current.Kind)...)
	c.JSON(http.StatusOK, gin.H{"success": true, "data": current})
}
