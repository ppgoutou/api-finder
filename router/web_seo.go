package router

import (
	"bytes"
	"cmp"
	"fmt"
	"html/template"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/controller"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
)

// The built index.html wraps its default title and description in these
// markers so the server can swap in page-specific metadata. Every visitor,
// crawler or browser, receives the same document for the same path.
var (
	seoHeadStart = []byte("<!--seo:start-->")
	seoHeadEnd   = []byte("<!--seo:end-->")
	rootDiv      = []byte(`<div id="root"`)
)

type seoPage struct {
	// Title is followed by the system name, e.g. "Pricing | API-Finder", so
	// the words a page ranks for lead its search result.
	Title       string
	Description string
}

const seoHomeDescription = "AI video creation platform powered by ByteDance Seedance. Turn a prompt, an image or a reference clip into cinematic video up to 4K and 30 seconds, billed by the second."

// seoShareCard is a 1200x630 link preview image in web/public. Social sites
// keep their copy by URL, so a changed picture needs a new file name.
type seoShareCard struct {
	Path string
	Alt  string
}

// seoShareCards are the pictures a shared link can show. Adding ?v=2 to a page
// address picks the second card, and so on; any other address shows
// seoDefaultShareCard.
// Cards 5-7, 10, 11, 13 and 16-23 carry dated prices and cards 8 and 9 measured figures (from
// /api/perf-metrics): redraw them under new file names when those change.
var seoShareCards = []seoShareCard{
	{"/share-card-v1.jpg", "Turn one sentence into cinematic video: an animated swimmer waves as a shark fin surfaces at sunset"},
	{"/share-card-v2.jpg", "Blockbuster scenes from one prompt: a lone figure on broken concrete faces a giant stone hand"},
	{"/share-card-v3.jpg", "One prompt box, every style: four clips, live action, period drama, fantasy and animation"},
	{"/share-card-v4.jpg", "Type the effect, see it happen: a street gang before and after becoming brides"},
	{"/share-card-v5-seedance25-vip.jpg", "Seedance 2.5 at 720p, 73% off: VIP from $0.06 per second, list price $0.23, December 2026"},
	{"/share-card-v6-seedance20-vip.jpg", "Seedance 2.0 at 720p, 69% off: VIP from $0.05 per second, list price $0.15, December 2026"},
	{"/share-card-v7-per-second-vip.jpg", "AI video per second at 720p, VIP, December 2026: Seedance 2.5 $0.06, Seedance 2.0 $0.05, Seedance 2.0 Fast $0.03"},
	{"/share-card-v8.jpg", "Seedance 2.5 success rate 93.5%, measured November 18 to 25, 2026. Failed videos are refunded."},
	{"/share-card-v9.jpg", "Average Seedance 2.5 wait 7 minutes 23 seconds, measured November 18 to 25, 2026"},
	{"/share-card-v10-10s-clip-vip.jpg", "A 10-second Seedance 2.5 clip at 720p for $0.63 VIP, list price $2.31, December 2026"},
	{"/share-card-v11-magi2-12s.jpg", "MAGI-2 at 1080p for $0.29 per video, 4 to 12 seconds, official price $0.99 for a 12-second clip, November 2026"},
	{"/share-card-v12-affiliate-1000.jpg", "Christmas referral special: friends top up $10,000, you earn $1,000 at 10% commission until December 31, 2026. Cash out from $100."},
	{"/share-card-v13-affiliate-prices-vip.jpg", "AI video from $0.026 per second VIP, up to 77% below official prices, and 10% referral commission until December 31, 2026"},
	{"/share-card-v14-affiliate-ladder.jpg", "Referral earnings at 10%: 10 friends spending $100 earn you $100, 50 friends spending $200 earn you $1,000, until December 31, 2026"},
	{"/share-card-v15-affiliate-christmas-vip.jpg", "Merry Christmas: share AI video at up to 77% off and keep 10% of your friends' top-ups until December 31, 2026"},
	{"/share-card-v16-happywan-price-720p.jpg", "HappyWan at 720p for $0.040 per second VIP, 54% below the official $0.088, up to 45 seconds per clip, December 2026"},
	{"/share-card-v17-happywan-compare-vip.jpg", "HappyWan VIP vs official per second, December 2026: 1080p $0.070 vs $0.176, 720p $0.040 vs $0.088, 480p $0.020 vs $0.044"},
	{"/share-card-v18-happywan-45s.jpg", "HappyWan clips up to 45 seconds, 54% off: 720p $0.040 per second VIP, official $0.088, December 2026"},
	{"/share-card-v19-happywan-receipt-vip.jpg", "A 45-second 1080p HappyWan video for $3.17 VIP instead of $7.94 official, reference images free, December 2026"},
	{"/share-card-v20-happywan-en-spec-720p.jpg", "HappyWan (Wan 4.0): up to 45 seconds, 50 image, 10 video and 10 audio references, 720p $0.040 per second VIP vs $0.088 official, December 2026"},
	{"/share-card-v21-happywan-en-ref-images.jpg", "HappyWan reference images cost $0.00; 720p $0.040 per second VIP vs $0.088 official, December 2026"},
	{"/share-card-v22-happywan-zh-480p-vip.jpg", "HappyWan 参考图片免费用，480p VIP 价每秒 ¥0.137，官方 ¥0.3，4.6 折，2026 年 12 月"},
	{"/share-card-v23-happywan-zh-720p-45s-vip.jpg", "一条 45 秒 720p HappyWan 视频 VIP 价 ¥12.31，官方 ¥27，参考图片 ¥0，2026 年 12 月"},
	{"/share-card-v24-models-lineup.jpg", "Every top AI video model in one place: Seedance 2.5, Kling 4.5, HappyWan, Seedance 2.0 and Gemini Omni, over stills from generated videos"},
}

// seoDefaultShareCard is the card a link without ?v= shows: the model line-up.
var seoDefaultShareCard = seoShareCards[23]

var seoPages = map[string]seoPage{
	"/": {
		Title:       "AI Video Generator powered by Seedance",
		Description: seoHomeDescription,
	},
	"/landing": {
		Title:       "Cinematic AI Video, Billed per Second",
		Description: "Create cinematic AI video with ByteDance Seedance: text-to-video, image-to-video and reference video up to 4K, pay as you go with no subscription.",
	},
	"/pricing": {
		Title:       "Seedance AI Video Pricing per Second",
		Description: "Per-second prices for Seedance 2.0 text-to-video, image-to-video and reference-video generation, below official list prices. Pay as you go with no subscription or minimum spend.",
	},
	"/vip": {
		Title:       "VIP Membership: Lower Prices, Higher Concurrency",
		Description: "VIP members pay less on every model, run more generation tasks at once on dedicated priority lines and get 24/7 support. Upgrade automatically once your top-ups reach the threshold.",
	},
	"/docs": {
		Title:       "Seedance Video API Documentation",
		Description: "Generate Seedance AI video from code: authentication, creating text-to-video, image-to-video and reference-video tasks, polling results and request examples.",
	},
	"/sign-in": {
		Title:       "Sign In",
		Description: "Sign in to create AI video with Seedance and manage your balance and API keys.",
	},
	"/sign-up": {
		Title:       "Sign Up Free",
		Description: "Create a free account to generate AI video with ByteDance Seedance. Pay as you go, no subscription.",
	},
	"/affiliate": {
		Title:       "Affiliate Program: Earn 10% Referral Commission",
		Description: "Share your referral link and earn 10% of your friends' top-ups in their first 30 days during the Christmas special, then 2% for life. Cash out from $100 by PayPal, USDT or Alipay.",
	},
	"/ugc-kit": {
		Title:       "Free AI UGC Video Kit: Make AI UGC Videos with an AI Creator",
		Description: "A free step-by-step kit for short AI UGC videos: hook script, AI creator character sheet, product shots and talking clips with Seedance, with copy-ready prompts. Follow us on X to unlock it.",
	},
	"/faq": {
		Title:       "FAQ",
		Description: "Answers about billing, resolutions and durations, top-ups, VIP membership, refunds and getting help.",
	},
	"/about": {
		Title:       "About",
		Description: "About our AI video creation platform, the team behind it and how to contact us.",
	},
	"/privacy-policy": {
		Title:       "Privacy Policy",
		Description: "How we collect, use and protect your personal data.",
	},
	"/user-agreement": {
		Title:       "Terms of Service",
		Description: "The terms that govern use of our AI video creation platform.",
	},
	"/refund-policy": {
		Title:       "Refund Policy",
		Description: "When and how unused balance can be refunded.",
	},
	"/commercial-disclosure": {
		Title:       "特定商取引法に基づく表記",
		Description: "Seller, prices, payment, delivery and refund terms under the Japanese Act on Specified Commercial Transactions.",
	},
}

var seoHeadTemplate = template.Must(template.New("seo-head").Parse(`<title>{{.FullTitle}}</title>
    <meta name="title" content="{{.FullTitle}}" />
    <meta name="description" content="{{.Description}}" />
    {{- if .URL}}
    <link rel="canonical" href="{{.URL}}" />
    {{- range .Alternates}}
    <link rel="alternate" hreflang="{{.Lang}}" href="{{.URL}}" />
    {{- end}}
    <meta property="og:url" content="{{.ShareURL}}" />
    {{- end}}
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="{{.SiteName}}" />
    <meta property="og:title" content="{{.FullTitle}}" />
    <meta property="og:description" content="{{.Description}}" />
    <meta property="og:image" content="{{.ShareImage}}" />
    <meta property="og:image:type" content="image/jpeg" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="{{.ShareAlt}}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:site" content="@APIfinder_AI" />
    <meta name="twitter:title" content="{{.FullTitle}}" />
    <meta name="twitter:description" content="{{.Description}}" />
    <meta name="twitter:image" content="{{.ShareImage}}" />
    <meta name="twitter:image:alt" content="{{.ShareAlt}}" />
    {{- if .JSONLD}}
    <script type="application/ld+json">{{.JSONLD}}</script>
    {{- end}}
    `))

// seoHomeTemplate is a static rendering of the home page copy for crawlers
// and clients without JavaScript; it mirrors the React home page. Browsers
// that run scripts hide it at once, so a first visit waiting on uncached
// bundles never shows it unstyled, and main.tsx removes it before mounting.
var seoHomeTemplate = template.Must(template.New("seo-home").Parse(`<style>html.js #prerender{display:none}</style>
    <script>document.documentElement.classList.add('js')</script>
    <div id="prerender" style="max-width:960px;margin:0 auto;padding:96px 24px 48px;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;line-height:1.6">
      <header>
        <p style="font-weight:600">{{.SiteName}}</p>
        <h1 style="font-size:2.5rem;line-height:1.15;margin:16px 0">Turn one sentence into cinematic video</h1>
        <p>An AI video creation platform powered by ByteDance Seedance. Turn a prompt, an image or a reference clip into a finished video in the browser, billed by the second.</p>
        <p><a href="/sign-up">Sign up free and start creating</a> · <a href="/pricing">View pricing</a></p>
        <ul>
          <li>Up to 4K resolution</li>
          <li>4–30 seconds per clip</li>
          <li>Text, image or reference-video input</li>
          <li>Top up by card, use instantly</li>
        </ul>
      </header>
      <section>
        <h2>Three ways to generate</h2>
        <ul>
          <li><strong>Text to video</strong> — describe the scene in words and get a video.</li>
          <li><strong>Image to video (first frame)</strong> — upload an image as the first frame to keep the scene and characters consistent.</li>
          <li><strong>Reference video</strong> — provide a reference clip to mimic its motion and camera work.</li>
        </ul>
      </section>
      <section>
        <h2>Video for every team that creates</h2>
        <ul>
          <li><strong>Product and e-commerce ads</strong> — turn a product photo into a polished commercial shot for your store or listing.</li>
          <li><strong>Social media shorts</strong> — make eye-catching vertical clips for TikTok, Reels and Shorts in minutes.</li>
          <li><strong>Film and storyboards</strong> — preview scenes, camera moves and pacing before you shoot anything.</li>
          <li><strong>Anime and game art</strong> — animate characters and worlds from concept art while keeping their look.</li>
        </ul>
      </section>
      <section>
        <h2>Models and pricing</h2>
        <p>seedance-2.0: 480p to 4K, 4–15 seconds per clip. seedance-2.5: 480p to 1080p, 4–30 seconds per clip.</p>
        <p>Billed per generated second, below official list prices. No monthly fee or minimum spend. <a href="/pricing">See all prices</a>.</p>
      </section>
      <section>
        <h2>For developers</h2>
        <p>Prefer code? Create an API key in the console and generate the same videos with the <a href="/docs">video API</a>.</p>
        {{- if .Landings}}
        <ul>
          {{- range .Landings}}
          <li><a href="{{.Href}}">{{.Name}} API</a></li>
          {{- end}}
        </ul>
        {{- end}}
      </section>
      <footer>
        {{- if .Contact}}
        <p>{{.Contact}}</p>
        {{- end}}
        <p><a href="/faq">FAQ</a> · <a href="/about">About</a>{{range .LegalLinks}} · <a href="{{.Href}}">{{.Label}}</a>{{end}}</p>
      </footer>
    </div>
    `))

// seoCatalogTemplate is a static rendering of the pricing page, or of one
// model's page, for crawlers and clients without JavaScript. It lists names
// and descriptions only: prices stay in the app.
var seoCatalogTemplate = template.Must(template.New("seo-catalog").Parse(`<style>html.js #prerender{display:none}</style>
    <script>document.documentElement.classList.add('js')</script>
    <div id="prerender" style="max-width:960px;margin:0 auto;padding:96px 24px 48px;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;line-height:1.6">
      <nav><a href="/">{{.SiteName}}</a> · <a href="/pricing">Pricing</a> · <a href="/docs">API docs</a></nav>
      {{- if .Model}}
      <h1 style="font-size:2rem;line-height:1.2;margin:16px 0">{{.Model.Name}} API pricing</h1>
      {{- if .Model.Description}}
      <p>{{.Model.Description}}</p>
      {{- end}}
      <p>Model ID: <code>{{.Model.ID}}</code>. Billed per use with no subscription or minimum spend.</p>
      <p><a href="/sign-up">Sign up to try {{.Model.Name}}</a> · <a href="/pricing">Compare all models</a>{{if .ModelLanding}} · <a href="{{.ModelLanding.Href}}">{{.ModelLanding.Label}} guide</a>{{end}}</p>
      {{- else}}
      <h1 style="font-size:2rem;line-height:1.2;margin:16px 0">AI video and image model pricing</h1>
      <p>{{.Description}}</p>
      <ul>
        {{- range .Models}}
        <li><a href="{{.Href}}">{{.Name}}</a>{{if .Summary}} — {{.Summary}}{{end}}</li>
        {{- end}}
      </ul>
      {{- if .Landings}}
      <h2>Video and image API guides</h2>
      <ul>
        {{- range .Landings}}
        <li><a href="{{.Href}}">{{.Name}} API</a></li>
        {{- end}}
      </ul>
      {{- end}}
      <p><a href="/sign-up">Sign up free</a> · <a href="/docs">Read the API docs</a></p>
      {{- end}}
    </div>
    `))

// seoLandingTemplate is a static rendering of a model family landing page, or
// of the /video-api or /image-api index, for crawlers and clients without
// JavaScript.
var seoLandingTemplate = template.Must(template.New("seo-landing").Parse(`<style>html.js #prerender{display:none}</style>
    <script>document.documentElement.classList.add('js')</script>
    <div id="prerender" style="max-width:960px;margin:0 auto;padding:96px 24px 48px;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;line-height:1.6">
      <nav><a href="/">{{.SiteName}}</a> · <a href="{{.Text.HubHref}}">{{.Text.HubLabel}}</a> · <a href="/pricing">{{.Text.Pricing}}</a> · <a href="/docs">{{.Text.APIDocs}}</a>{{if .LanguageLink}} · <a href="{{.LanguageLink.Href}}" hreflang="{{.LanguageLink.Lang}}">{{.LanguageLink.Label}}</a>{{end}}</nav>
      {{- with .Landing}}
      <h1 style="font-size:2rem;line-height:1.2;margin:16px 0">{{.Name}} API</h1>
      <p>{{.Intro}}</p>
      <ul>
        {{- range .Highlights}}
        <li>{{.}}</li>
        {{- end}}
      </ul>
      <p><a href="/sign-up">{{printf $.Text.SignUpTry .Name}}</a> · <a href="/docs">{{$.Text.ReadDocs}}</a></p>
      {{- range .Sections}}
      <section>
        <h2>{{.Heading}}</h2>
        <p>{{.Body}}</p>
      </section>
      {{- end}}
      <section>
        <h2>{{printf $.Text.ModelsAndPrices .Name}}</h2>
        <ul>
          {{- range .Models}}
          <li><a href="{{.Href}}">{{.Name}}</a>{{if .Summary}} — {{.Summary}}{{end}}</li>
          {{- end}}
        </ul>
      </section>
      <section>
        <h2>{{$.Text.QuickStart}}</h2>
        <pre><code>{{.Sample}}</code></pre>
      </section>
      <section>
        <h2>{{$.Text.FAQ}}</h2>
        {{- range .FAQ}}
        <h3>{{.Question}}</h3>
        <p>{{.Answer}}</p>
        {{- end}}
      </section>
      {{- if .Related}}
      <section>
        <h2>{{$.Text.OtherAPIs}}</h2>
        <ul>
          {{- range .Related}}
          <li><a href="{{.Href}}">{{.Label}}</a></li>
          {{- end}}
        </ul>
      </section>
      {{- end}}
      {{- else}}
      <h1 style="font-size:2rem;line-height:1.2;margin:16px 0">{{.Text.HubHeading}}</h1>
      <p>{{.Description}}</p>
      <ul>
        {{- range .Landings}}
        <li><a href="{{.Href}}">{{.Name}} API</a> — {{.Description}}</li>
        {{- end}}
      </ul>
      <p><a href="/sign-up">{{.Text.SignUp}}</a> · <a href="/pricing">{{.Text.SeePrices}}</a></p>
      {{- end}}
    </div>
    `))

// seoLandingText is the fixed wording of the landing page template in one
// language, for one kind of page. Formats take the model family name.
type seoLandingText struct {
	HubHref         string
	HubLabel        string
	Pricing         string
	APIDocs         string
	SignUpTry       string
	ReadDocs        string
	ModelsAndPrices string
	QuickStart      string
	FAQ             string
	OtherAPIs       string
	HubHeading      string
	SignUp          string
	SeePrices       string
	Home            string
}

var seoLandingTexts = map[string]seoLandingText{
	"en": {
		Pricing: "Pricing", APIDocs: "API docs",
		SignUpTry: "Sign up free and try %s", ReadDocs: "Read the API docs",
		ModelsAndPrices: "%s models and prices", QuickStart: "Quick start", FAQ: "FAQ",
		SignUp: "Sign up free", SeePrices: "See all prices", Home: "Home",
	},
	"ja": {
		Pricing: "料金", APIDocs: "API ドキュメント",
		SignUpTry: "無料登録して %s を試す", ReadDocs: "API ドキュメントを読む",
		ModelsAndPrices: "%s のモデルと料金", QuickStart: "クイックスタート", FAQ: "よくある質問",
		SignUp: "無料で登録", SeePrices: "すべての料金を見る", Home: "ホーム",
	},
}

// seoLandingKindTexts are the words of seoLandingText that name the kind of
// page, by language and kind: HubLabel, OtherAPIs and HubHeading.
var seoLandingKindTexts = map[string]map[string][3]string{
	"en": {
		"video": {"Video APIs", "Other video APIs", "AI video generation APIs"},
		"image": {"Image APIs", "Other image APIs", "AI image generation APIs"},
	},
	"ja": {
		"video": {"動画 API", "その他の動画 API", "AI 動画生成 API"},
		"image": {"画像 API", "その他の画像 API", "AI 画像生成 API"},
	},
}

// landingText is the wording of a landing page of kind in lang.
func landingText(lang string, kind string) seoLandingText {
	text := seoLandingTexts[lang]
	words := seoLandingKindTexts[lang][kind]
	text.HubHref = landingHref(lang, kind, "")
	text.HubLabel, text.OtherAPIs, text.HubHeading = words[0], words[1], words[2]
	return text
}

// seoAlternate is a language version of the page, for hreflang links.
type seoAlternate struct {
	Lang string
	URL  string
	// Href and Label are set for the visible link to the other version.
	Href  string
	Label string
}

// seoModel is one model an anonymous visitor sees on the pricing page.
type seoModel struct {
	ID          string `json:"id"`
	Href        string `json:"href"`
	Name        string `json:"name"`
	Description string `json:"description"`
	// Summary is the description cut to the length of a meta description.
	Summary string `json:"summary"`
}

// loadVisitorPricing is swapped in tests, which have no pricing database.
var loadVisitorPricing = controller.VisitorPricing

// visitorModels lists the models the pricing page shows a visitor who is not
// signed in, or nil when the pricing page itself needs a sign-in.
func visitorModels() []seoModel {
	if !middleware.HeaderNavModuleIsPublic("pricing") {
		return nil
	}
	pricing := loadVisitorPricing()
	models := make([]seoModel, 0, len(pricing))
	for _, item := range pricing {
		// The pricing page has no page for a model sold for video cards.
		if item.VideoCard == nil {
			models = append(models, newSEOModel(item))
		}
	}
	slices.SortFunc(models, func(a, b seoModel) int { return cmp.Compare(a.ID, b.ID) })
	return models
}

// seoSearchName drops the one-letter line marker from a display name, such as
// the "(F)" in "Seedance 2.0 (F)", which nobody searches for.
func seoSearchName(name string) string {
	if n := len(name); n > 4 && name[n-4] == ' ' && name[n-3] == '(' && name[n-1] == ')' && name[n-2] >= 'A' && name[n-2] <= 'Z' {
		return name[:n-4]
	}
	return name
}

func newSEOModel(item model.Pricing) seoModel {
	name := strings.TrimSpace(item.DisplayName)
	if name == "" {
		name = item.ModelName
	}
	description := strings.Join(strings.Fields(englishBlock(item.Description)), " ")
	summary := description
	if utf8.RuneCountInString(summary) > 155 {
		cut := string([]rune(summary)[:155])
		if space := strings.LastIndex(cut, " "); space > 80 {
			cut = cut[:space]
		}
		summary = strings.TrimRight(cut, " ,.;:") + "…"
	}
	return seoModel{
		ID:          item.ModelName,
		Href:        "/pricing/" + url.PathEscape(item.ModelName),
		Name:        name,
		Description: description,
		Summary:     summary,
	}
}

type seoLink struct {
	Href  string `json:"href"`
	Label string `json:"label"`
}

type seoView struct {
	SiteName    string
	FullTitle   string
	Description string
	URL         string
	// ShareURL is the address of the selected share card. Sites that re-read
	// og:url before drawing a preview would otherwise show the first card.
	ShareURL   string
	ShareImage string
	ShareAlt   string
	// JSONLD is schema.org data built by seoStructuredData.
	JSONLD     template.JS
	Contact    template.HTML
	LegalLinks []seoLink
	Models     []seoModel
	Model      *seoModel
	// ModelLanding links a model page to its family's landing page.
	ModelLanding *seoLink
	// Landings are the model family pages; Landing is the one being shown.
	Landings []seoLandingView
	Landing  *seoLandingView
	// Lang is the page language; Text is the landing wording in it.
	Lang string
	Text seoLandingText
	// LandingIndex is set on the /video-api and /image-api indexes.
	LandingIndex bool
	// Alternates are the language versions of the page, x-default included;
	// LanguageLink is the visible link to the other one.
	Alternates   []seoAlternate
	LanguageLink *seoAlternate
}

// seoSnapshot is the option state needed to render SEO output, read once
// under the option lock.
type seoSnapshot struct {
	siteName    string
	baseURL     string
	footer      string
	customHome  bool
	hasAbout    bool
	legalLinks  []seoLink
	sitemapURLs []string
}

func readSEOSnapshot(c *gin.Context) seoSnapshot {
	common.OptionMapRWMutex.RLock()
	defer common.OptionMapRWMutex.RUnlock()

	snap := seoSnapshot{
		siteName:   common.SystemName,
		baseURL:    strings.TrimRight(system_setting.ServerAddress, "/"),
		footer:     common.Footer,
		customHome: strings.TrimSpace(common.OptionMap["HomePageContent"]) != "",
		hasAbout:   strings.TrimSpace(common.OptionMap["About"]) != "",
	}
	if snap.baseURL == "" {
		scheme := "http"
		if c.Request.TLS != nil || c.GetHeader("X-Forwarded-Proto") == "https" {
			scheme = "https"
		}
		snap.baseURL = scheme + "://" + c.Request.Host
	}

	legal := system_setting.GetLegalSettings()
	if legal.UserAgreement != "" {
		snap.legalLinks = append(snap.legalLinks, seoLink{Href: "/user-agreement", Label: "Terms of Service"})
	}
	if legal.PrivacyPolicy != "" {
		snap.legalLinks = append(snap.legalLinks, seoLink{Href: "/privacy-policy", Label: "Privacy Policy"})
	}
	if legal.RefundPolicy != "" {
		snap.legalLinks = append(snap.legalLinks, seoLink{Href: "/refund-policy", Label: "Refund Policy"})
	}
	if legal.CommercialDisclosure != "" {
		snap.legalLinks = append(snap.legalLinks, seoLink{Href: "/commercial-disclosure", Label: "特定商取引法に基づく表記"})
	}

	snap.sitemapURLs = []string{"/", "/landing", "/faq", "/affiliate", "/ugc-kit"}
	if snap.hasAbout {
		snap.sitemapURLs = append(snap.sitemapURLs, "/about")
	}
	if operation_setting.GetMembershipSetting().Enabled {
		snap.sitemapURLs = append(snap.sitemapURLs, "/vip")
	}
	for _, link := range snap.legalLinks {
		snap.sitemapURLs = append(snap.sitemapURLs, link.Href)
	}
	return snap
}

// englishBlock returns the English block of admin text written in
// "<!-- lang:xx -->" blocks (or the whole text when it has no language
// blocks), such as the footer HTML or a model description.
func englishBlock(text string) string {
	const enMarker = "<!-- lang:en -->"
	_, after, found := strings.Cut(text, enMarker)
	if !found {
		if strings.Contains(text, "<!-- lang:") {
			return ""
		}
		return strings.TrimSpace(text)
	}
	block, _, _ := strings.Cut(after, "<!-- lang:")
	return strings.TrimSpace(block)
}

// footerContactHTML renders the admin's footer for the static page. The footer
// is plain text, one item per line: a line holding only a web or email address
// becomes a link, as does a line ending in one, with the text before it as the
// label. Footer HTML saved before the footer became plain text is kept as it
// was, since the app renders it unescaped too.
func footerContactHTML(footer string) template.HTML {
	if strings.Contains(footer, "<") {
		return template.HTML(footer)
	}
	var parts []string
	for line := range strings.SplitSeq(footer, "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		label, address := "", line
		if i := strings.LastIndexAny(line, " \t"); i >= 0 {
			label, address = strings.TrimSpace(line[:i]), line[i+1:]
		}
		href := ""
		user, domain, isEmail := strings.Cut(address, "@")
		if strings.HasPrefix(address, "https://") || strings.HasPrefix(address, "http://") {
			href = address
		} else if isEmail && user != "" && strings.Contains(domain, ".") && !strings.ContainsAny(domain, "@/") {
			href = "mailto:" + address
		}
		if href == "" {
			parts = append(parts, template.HTMLEscapeString(line))
			continue
		}
		if label == "" {
			label = strings.TrimPrefix(strings.TrimPrefix(address, "https://"), "http://")
		}
		parts = append(parts, fmt.Sprintf(`<a href="%s">%s</a>`, template.HTMLEscapeString(href), template.HTMLEscapeString(label)))
	}
	return template.HTML(strings.Join(parts, " · "))
}

// renderIndexPage returns the HTTP status and index document for path, with
// page-specific metadata and, for the home, pricing and model pages, a static
// rendering of their copy.
func renderIndexPage(c *gin.Context, indexPage []byte, path string) (int, []byte) {
	status := indexPageStatus(path)
	page, ok := seoPages[path]
	isPricing := path == "/pricing" || strings.HasPrefix(path, "/pricing/")
	at, isLanding := parseLandingPath(path)
	lang := at.lang
	var models []seoModel
	if isPricing || isLanding || path == "/" {
		models = visitorModels()
	}
	landings := visibleLandings(models, "en", "")
	var current *seoModel
	var modelLanding *seoLink
	var landing *seoLandingView
	// alternate is the page in the other language, when it has one.
	alternate := ""
	switch {
	case isLanding:
		views, found, exists := landingForPath(at, models)
		if !exists {
			return http.StatusNotFound, indexPage
		}
		landings = views
		if found == nil {
			title, description := landingHub(lang, at.kind)
			page = seoPage{Title: title, Description: description}
			path = landingHref(lang, at.kind, "")
			alternate = landingHref(otherLandingLang(lang), at.kind, "")
		} else {
			landing = found
			page = seoPage{Title: found.Title, Description: found.Description}
			path = found.Href
			alternate = found.Alternate
		}
	case !ok:
		modelID, isModelPage := strings.CutPrefix(strings.TrimSuffix(path, "/"), "/pricing/")
		if !isModelPage || models == nil {
			return status, indexPage
		}
		index := slices.IndexFunc(models, func(m seoModel) bool { return m.ID == modelID })
		if index < 0 {
			return http.StatusNotFound, indexPage
		}
		current = &models[index]
		name := seoSearchName(current.Name)
		page = seoPage{Title: name + " API Pricing", Description: current.Summary}
		if page.Description == "" {
			page.Description = name + " pricing, capabilities and API model ID. Pay as you go with no subscription."
		}
		path = current.Href
		for _, l := range landings {
			if slices.ContainsFunc(l.Models, func(m seoModel) bool { return m.ID == current.ID }) {
				modelLanding = &seoLink{Href: l.Href, Label: l.Name + " API"}
				break
			}
		}
	}
	start := bytes.Index(indexPage, seoHeadStart)
	end := bytes.Index(indexPage, seoHeadEnd)
	if start < 0 || end < start {
		return status, indexPage
	}

	snap := readSEOSnapshot(c)
	view := seoView{
		SiteName:     snap.siteName,
		FullTitle:    page.Title + " | " + snap.siteName,
		Description:  page.Description,
		URL:          snap.baseURL + path,
		ShareURL:     snap.baseURL + path,
		ShareImage:   snap.baseURL + seoDefaultShareCard.Path,
		ShareAlt:     seoDefaultShareCard.Alt,
		LegalLinks:   snap.legalLinks,
		Models:       models,
		Model:        current,
		ModelLanding: modelLanding,
		Landings:     landings,
		Landing:      landing,
		Lang:         lang,
		Text:         landingText(lang, at.kind),
		LandingIndex: isLanding && landing == nil,
	}
	if landing != nil {
		landing.Sample = landingSample(snap.baseURL, landing.Kind, landing.Models[0].ID)
		landing.FAQ = append(slices.Clip(landing.FAQ), landingCommonFAQ(lang, landing.Kind)...)
	}
	if alternate != "" {
		en, ja := path, alternate
		if lang == "ja" {
			en, ja = alternate, path
		}
		view.Alternates = []seoAlternate{
			{Lang: "en", URL: snap.baseURL + en},
			{Lang: "ja", URL: snap.baseURL + ja},
			{Lang: "x-default", URL: snap.baseURL + en},
		}
		view.LanguageLink = &seoAlternate{Lang: "ja", Href: ja, Label: "日本語"}
		if lang == "ja" {
			view.LanguageLink = &seoAlternate{Lang: "en", Href: en, Label: "English"}
		}
	}
	if v, err := strconv.Atoi(c.Query("v")); err == nil && v >= 1 && v <= len(seoShareCards) {
		card := seoShareCards[v-1]
		view.ShareURL = fmt.Sprintf("%s?v=%d", view.URL, v)
		view.ShareImage = snap.baseURL + card.Path
		view.ShareAlt = card.Alt
	}
	view.JSONLD = seoStructuredData(snap, view, path)
	view.Contact = footerContactHTML(englishBlock(snap.footer))

	var head bytes.Buffer
	if err := seoHeadTemplate.Execute(&head, view); err != nil {
		return status, indexPage
	}

	var out bytes.Buffer
	out.Grow(len(indexPage) + head.Len() + 8192)
	before := indexPage[:start]
	if lang == "ja" {
		before = bytes.Replace(before, []byte(`<html lang="en"`), []byte(`<html lang="ja"`), 1)
	}
	out.Write(before)
	out.Write(head.Bytes())
	rest := indexPage[end+len(seoHeadEnd):]

	var bodyTemplate *template.Template
	switch {
	case path == "/":
		if !snap.customHome {
			bodyTemplate = seoHomeTemplate
		}
	case isLanding:
		bodyTemplate = seoLandingTemplate
	case isPricing && models != nil:
		bodyTemplate = seoCatalogTemplate
	}
	rootAt := bytes.Index(rest, rootDiv)
	var body bytes.Buffer
	if bodyTemplate == nil || rootAt < 0 || bodyTemplate.Execute(&body, view) != nil {
		out.Write(rest)
		return status, out.Bytes()
	}
	out.Write(rest[:rootAt])
	out.Write(body.Bytes())
	out.Write(rest[rootAt:])
	return status, out.Bytes()
}

// seoStructuredData returns schema.org JSON-LD for the page: the organization
// and website on the home page, and a breadcrumb trail on pricing pages.
func seoStructuredData(snap seoSnapshot, view seoView, path string) template.JS {
	home := snap.baseURL + "/"
	var data map[string]any
	switch {
	case path == "/":
		orgID := snap.baseURL + "/#organization"
		data = map[string]any{
			"@context": "https://schema.org",
			"@graph": []any{
				map[string]any{"@type": "Organization", "@id": orgID, "name": snap.siteName, "url": home, "logo": snap.baseURL + "/api-finder-logo.png"},
				map[string]any{"@type": "WebSite", "name": snap.siteName, "url": home, "publisher": map[string]any{"@id": orgID}},
				map[string]any{"@type": "WebApplication", "name": snap.siteName, "url": home, "applicationCategory": "MultimediaApplication", "operatingSystem": "Web", "publisher": map[string]any{"@id": orgID}},
			},
		}
	case view.Landing != nil || view.LandingIndex:
		crumbs := []any{
			map[string]any{"@type": "ListItem", "position": 1, "name": view.Text.Home, "item": home},
			map[string]any{"@type": "ListItem", "position": 2, "name": view.Text.HubLabel, "item": snap.baseURL + view.Text.HubHref},
		}
		graph := []any{}
		if view.Landing != nil {
			crumbs = append(crumbs, map[string]any{"@type": "ListItem", "position": 3, "name": view.Landing.Name + " API", "item": view.URL})
			questions := make([]any, 0, len(view.Landing.FAQ))
			for _, q := range view.Landing.FAQ {
				questions = append(questions, map[string]any{
					"@type":          "Question",
					"name":           q.Question,
					"acceptedAnswer": map[string]any{"@type": "Answer", "text": q.Answer},
				})
			}
			graph = append(graph, map[string]any{"@type": "FAQPage", "mainEntity": questions})
		}
		graph = append(graph, map[string]any{"@type": "BreadcrumbList", "itemListElement": crumbs})
		data = map[string]any{"@context": "https://schema.org", "@graph": graph}
	case strings.HasPrefix(path, "/pricing"):
		crumbs := []any{
			map[string]any{"@type": "ListItem", "position": 1, "name": "Home", "item": home},
			map[string]any{"@type": "ListItem", "position": 2, "name": "Pricing", "item": snap.baseURL + "/pricing"},
		}
		if view.Model != nil {
			crumbs = append(crumbs, map[string]any{"@type": "ListItem", "position": 3, "name": view.Model.Name, "item": view.URL})
		}
		data = map[string]any{"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": crumbs}
	default:
		return ""
	}
	encoded, err := common.Marshal(data)
	if err != nil {
		return ""
	}
	// Keep admin-provided names from closing the script element.
	return template.JS(strings.ReplaceAll(string(encoded), "<", `\u003c`))
}

// redirectToCanonicalHost answers a page request on the www host of the
// configured server address with a permanent redirect to the address itself,
// so search engines index one copy of each page. OAuth callbacks stay on the
// host the provider was given, where their state cookie lives.
func redirectToCanonicalHost(c *gin.Context) bool {
	if c.Request.Method != http.MethodGet && c.Request.Method != http.MethodHead {
		return false
	}
	if strings.HasPrefix(c.Request.URL.Path, "/oauth") {
		return false
	}
	common.OptionMapRWMutex.RLock()
	address := system_setting.ServerAddress
	common.OptionMapRWMutex.RUnlock()
	canonical, err := url.Parse(strings.TrimRight(address, "/"))
	if err != nil || canonical.Host == "" || !strings.EqualFold(c.Request.Host, "www."+canonical.Host) {
		return false
	}
	c.Redirect(http.StatusMovedPermanently, canonical.Scheme+"://"+canonical.Host+c.Request.URL.RequestURI())
	return true
}

// spaRouteRoots are the first path segments the React app routes, plus the
// old console paths it redirects. Any other path gets the app shell with a 404
// status, so crawlers drop URLs that never existed here (the domain served a
// different site before, and Google kept reporting its pages as soft 404s).
// A test keeps this list in step with web/src/routes.
var spaRouteRoots = map[string]bool{
	"401": true, "403": true, "404": true, "500": true, "503": true,
	"account": true,
	"about":   true, "affiliate": true, "commercial-disclosure": true, "channels": true, "chat": true, "chat2link": true,
	"console": true, "dashboard": true, "design": true, "docs": true, "errors": true, "faq": true,
	"forgot-password": true, "image-api": true, "keys": true, "landing": true, "login": true,
	"models": true, "my-works": true, "oauth": true, "otp": true, "playground": true,
	"pricing": true, "privacy-policy": true, "profile": true,
	"rankings": true, "redemption-codes": true, "referrals": true, "refund-policy": true,
	"register": true, "reset": true, "security": true, "setup": true,
	"sign-in": true, "sign-up": true, "subscriptions": true,
	"system-info": true, "system-settings": true, "task-plugins": true,
	"ugc-kit": true, "usage-logs": true, "user": true, "user-agreement": true, "users": true,
	"video-api": true, "video-cards": true, "video-studio": true, "vip": true, "wallet": true,
}

// legacySiteRoots are first path segments of the site this domain served
// before, including its language prefixes. They answer 410 Gone rather than
// 404, which tells search engines to drop them sooner.
var legacySiteRoots = map[string]bool{
	"alternatives": true, "analytics-setup": true, "api-shutdowns": true, "best-for": true,
	"categories": true, "compare": true, "directory": true, "migration-checklist": true,
	"source-monitor": true, "sources": true, "use-cases": true,
	"de": true, "es": true, "fr": true, "it": true, "ja": true, "ko": true, "pt": true, "ru": true, "zh": true,
}

// movedPages are old addresses of pages that now live elsewhere.
var movedPages = map[string]string{
	"/terms": "/user-agreement",
}

// redirectMovedPage answers a request for an old page address with a
// permanent redirect to where the page lives now.
func redirectMovedPage(c *gin.Context) bool {
	target, ok := movedPages[strings.TrimSuffix(c.Request.URL.Path, "/")]
	if !ok || (c.Request.Method != http.MethodGet && c.Request.Method != http.MethodHead) {
		return false
	}
	c.Redirect(http.StatusMovedPermanently, target)
	return true
}

// localizedRouteRoots are the app's first path segments that also exist
// under a language prefix, such as /ja/video-api.
var localizedRouteRoots = map[string]bool{"video-api": true, "image-api": true}

// indexPageStatus is the HTTP status for the app shell served at path.
func indexPageStatus(path string) int {
	first, rest, _ := strings.Cut(strings.TrimPrefix(path, "/"), "/")
	if first == "" || spaRouteRoots[first] {
		return http.StatusOK
	}
	if second, _, _ := strings.Cut(rest, "/"); "/"+first == seoLandingJAPrefix && localizedRouteRoots[second] {
		return http.StatusOK
	}
	if legacySiteRoots[first] {
		return http.StatusGone
	}
	return http.StatusNotFound
}

// Signed-in areas are disallowed so crawlers spend their budget on public pages.
var robotsDisallow = []string{
	"/api/", "/v1/", "/dashboard", "/keys", "/wallet", "/referrals", "/usage-logs",
	"/account", "/profile", "/security", "/system-settings", "/channels",
	"/users",
	"/models", "/redemption-codes", "/subscriptions", "/task-plugins",
	"/playground", "/chat", "/video-studio", "/my-works", "/setup", "/oauth",
	"/design",
}

// robotsAllow are the sign-in-free read endpoints the public pages load their
// content from. A crawler that renders a page must be able to fetch them:
// with all of /api/ blocked, the model family pages rendered as "not found"
// and Google reported them as soft 404s. The longer rule wins over
// "Disallow: /api/", and "$" keeps a rule from covering deeper paths.
var robotsAllow = []string{
	"/api/status$", "/api/seo/", "/api/pricing$", "/api/video-cards$", "/api/membership$",
	"/api/about$", "/api/user-agreement$", "/api/privacy-policy$",
	"/api/refund-policy$", "/api/commercial-disclosure$",
	"/api/home_page_content$", "/api/home_showcase$", "/api/studio_gallery$",
}

func serveRobotsTxt(c *gin.Context) {
	snap := readSEOSnapshot(c)
	var b strings.Builder
	b.WriteString("User-agent: *\nAllow: /\n")
	for _, path := range robotsAllow {
		b.WriteString("Allow: ")
		b.WriteString(path)
		b.WriteString("\n")
	}
	disallow := robotsDisallow
	if !operation_setting.GetVideoCardSetting().OpenToEveryone() {
		disallow = append(slices.Clone(disallow), "/video-cards")
	}
	for _, path := range disallow {
		b.WriteString("Disallow: ")
		b.WriteString(path)
		b.WriteString("\n")
	}
	fmt.Fprintf(&b, "\nSitemap: %s/sitemap.xml\n", snap.baseURL)
	c.Header("Cache-Control", "max-age=3600")
	c.Data(http.StatusOK, "text/plain; charset=utf-8", []byte(b.String()))
}

func serveSitemapXML(c *gin.Context) {
	snap := readSEOSnapshot(c)
	paths := snap.sitemapURLs
	if middleware.HeaderNavModuleIsPublic("docs") {
		paths = append(paths, "/docs")
	}
	if models := visitorModels(); models != nil {
		paths = append(paths, "/pricing")
		for _, m := range models {
			paths = append(paths, m.Href)
		}
		for _, lang := range []string{"en", "ja"} {
			for _, kind := range seoLandingKinds {
				landings := visibleLandings(models, lang, kind)
				if len(landings) == 0 {
					continue
				}
				paths = append(paths, landingHref(lang, kind, ""))
				for _, l := range landings {
					paths = append(paths, l.Href)
				}
			}
		}
	}
	var b strings.Builder
	b.WriteString(`<?xml version="1.0" encoding="UTF-8"?>` + "\n")
	b.WriteString(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">` + "\n")
	for _, path := range paths {
		b.WriteString("  <url><loc>")
		template.HTMLEscape(&b, []byte(snap.baseURL+path))
		b.WriteString("</loc></url>\n")
	}
	b.WriteString("</urlset>\n")
	c.Header("Cache-Control", "max-age=3600")
	c.Data(http.StatusOK, "application/xml; charset=utf-8", []byte(b.String()))
}
