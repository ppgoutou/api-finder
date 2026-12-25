package router

import (
	"fmt"
	"image"
	_ "image/jpeg"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const seoTestIndex = `<html><head><!--seo:start--><title>X</title><!--seo:end--></head><body><div id="root"></div></body></html>`

func setupSEOTest(t *testing.T, homeContent string, refundPolicy string) *gin.Engine {
	t.Helper()
	gin.SetMode(gin.TestMode)

	prevName, prevAddr, prevFooter, prevMap := common.SystemName, system_setting.ServerAddress, common.Footer, common.OptionMap
	prevLegal := *system_setting.GetLegalSettings()
	prevPricing := loadVisitorPricing
	t.Cleanup(func() {
		common.SystemName, system_setting.ServerAddress, common.Footer, common.OptionMap = prevName, prevAddr, prevFooter, prevMap
		*system_setting.GetLegalSettings() = prevLegal
		loadVisitorPricing = prevPricing
	})
	loadVisitorPricing = func() []model.Pricing {
		return []model.Pricing{
			{ModelName: "seedance-2.5", DisplayName: "Seedance 2.5", Description: "<!-- lang:zh -->\n中文说明\n<!-- lang:en -->\nByteDance Seedance 2.5 video model, 4–30 seconds per clip."},
			{ModelName: "gpt-image-2"},
			{ModelName: "seedance-2.0-fast-YH", DisplayName: "Seedance 2.0 Fast (F)", Description: "Seedance 2.0 Fast video model."},
		}
	}

	common.SystemName = "Acme <Video>"
	system_setting.ServerAddress = "https://video.example.com/"
	common.Footer = "<!-- lang:en -->\n<span>support@example.com</span>\n<!-- lang:zh -->\n<span>客服</span>"
	common.OptionMap = map[string]string{"HomePageContent": homeContent}
	*system_setting.GetLegalSettings() = system_setting.LegalSettings{PrivacyPolicy: "p", RefundPolicy: refundPolicy}

	engine := gin.New()
	engine.GET("/robots.txt", serveRobotsTxt)
	engine.GET("/sitemap.xml", serveSitemapXML)
	engine.NoRoute(func(c *gin.Context) {
		if redirectToCanonicalHost(c) || redirectMovedPage(c) {
			return
		}
		status, page := renderIndexPage(c, []byte(seoTestIndex), c.Request.URL.Path)
		c.Data(status, "text/html", page)
	})
	return engine
}

func getBody(t *testing.T, engine *gin.Engine, path string) string {
	t.Helper()
	rec := httptest.NewRecorder()
	engine.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
	require.Equal(t, http.StatusOK, rec.Code)
	return rec.Body.String()
}

func TestRenderIndexPageServesSameMetadataAndHomeCopyToEveryone(t *testing.T) {
	engine := setupSEOTest(t, "", "r")

	home := getBody(t, engine, "/")
	assert.Contains(t, home, "<title>AI Video Generator powered by Seedance | Acme &lt;Video&gt;</title>")
	assert.Contains(t, home, `<link rel="canonical" href="https://video.example.com/" />`)
	assert.Contains(t, home, `<meta name="twitter:card" content="summary_large_image" />`)
	assert.Contains(t, home, `<meta name="twitter:site" content="@APIfinder_AI" />`)
	assert.Contains(t, home, `<meta property="og:image" content="https://video.example.com/share-card-v24-models-lineup.jpg" />`)
	assert.Contains(t, home, `<meta name="twitter:image" content="https://video.example.com/share-card-v24-models-lineup.jpg" />`)
	assert.Contains(t, home, `"logo":"https://video.example.com/api-finder-logo.png"`)
	assert.Contains(t, home, `<script type="application/ld+json">{`)
	assert.Contains(t, home, `"@type":"Organization"`)
	assert.Contains(t, home, `"@id":"https://video.example.com/#organization"`)
	assert.NotContains(t, home, `"name":"Acme <Video`)
	assert.Contains(t, home, `<div id="prerender"`)
	assert.Contains(t, home, "<span>support@example.com</span>")
	assert.NotContains(t, home, "客服")
	assert.Contains(t, home, `<a href="/refund-policy">Refund Policy</a>`)
	assert.Less(t, strings.Index(home, `id="prerender"`), strings.Index(home, `<div id="root"></div>`))
	// Browsers running scripts must hide the copy before it is parsed.
	assert.Less(t, strings.Index(home, `classList.add('js')`), strings.Index(home, `id="prerender"`))
	assert.Contains(t, home, `html.js #prerender{display:none}`)

	pricing := getBody(t, engine, "/pricing")
	assert.Contains(t, pricing, "<title>Seedance AI Video Pricing per Second | Acme &lt;Video&gt;</title>")
	assert.Contains(t, pricing, `"@type":"BreadcrumbList"`)
	assert.Contains(t, pricing, `<li><a href="/pricing/gpt-image-2">gpt-image-2</a></li>`)
	assert.Contains(t, pricing, `<li><a href="/pricing/seedance-2.5">Seedance 2.5</a> — ByteDance Seedance 2.5 video model, 4–30 seconds per clip.</li>`)
	assert.NotContains(t, pricing, "中文说明")
	assert.Less(t, strings.Index(pricing, `id="prerender"`), strings.Index(pricing, `<div id="root"></div>`))

	landing := getBody(t, engine, "/landing")
	assert.Contains(t, landing, "<title>Cinematic AI Video, Billed per Second | Acme &lt;Video&gt;</title>")
	assert.Contains(t, landing, `<link rel="canonical" href="https://video.example.com/landing" />`)
	assert.NotContains(t, landing, `id="prerender"`)

	assert.Equal(t, seoTestIndex, getBody(t, engine, "/dashboard"))
}

func TestCommercialDisclosureIsLinkedOnlyWhenConfigured(t *testing.T) {
	engine := setupSEOTest(t, "", "")
	assert.NotContains(t, getBody(t, engine, "/"), `href="/commercial-disclosure"`)

	system_setting.GetLegalSettings().CommercialDisclosure = "販売事業者: Acme"
	assert.Contains(t, getBody(t, engine, "/"), `<a href="/commercial-disclosure">特定商取引法に基づく表記</a>`)
	assert.Contains(t, getBody(t, engine, "/commercial-disclosure"), "<title>特定商取引法に基づく表記 | Acme &lt;Video&gt;</title>")
}

func TestShareCardFollowsVersionQuery(t *testing.T) {
	engine := setupSEOTest(t, "", "")
	// Redrawn cards get new file names, so the n-th card's file is read from
	// the list rather than built from n.
	imageTag := func(n int) string {
		return fmt.Sprintf(`<meta property="og:image" content="https://video.example.com%s" />`, seoShareCards[n-1].Path)
	}

	for n := 1; n <= len(seoShareCards); n++ {
		page := getBody(t, engine, fmt.Sprintf("/pricing?v=%d", n))
		assert.Contains(t, page, imageTag(n))
		assert.Contains(t, page, fmt.Sprintf(`<meta property="og:url" content="https://video.example.com/pricing?v=%d" />`, n))
		// Search engines keep one copy of the page.
		assert.Contains(t, page, `<link rel="canonical" href="https://video.example.com/pricing" />`)
	}
	past := fmt.Sprintf("?v=%d", len(seoShareCards)+1)
	for _, query := range []string{"", "?v=0", "?v=-1", past, "?v=abc", "?v=99999999999999999999"} {
		page := getBody(t, engine, "/pricing"+query)
		assert.Contains(t, page, fmt.Sprintf(`<meta property="og:image" content="https://video.example.com%s" />`, seoDefaultShareCard.Path), query)
		assert.Contains(t, page, `<meta property="og:url" content="https://video.example.com/pricing" />`, query)
	}
}

func TestShareCardsMatchTheSizeThePageDeclares(t *testing.T) {
	page := getBody(t, setupSEOTest(t, "", ""), "/pricing")
	assert.Contains(t, page, `<meta property="og:image:type" content="image/jpeg" />`)
	for _, card := range seoShareCards {
		file, err := os.Open(filepath.Join("..", "web", "public", filepath.FromSlash(card.Path)))
		require.NoError(t, err)
		config, format, err := image.DecodeConfig(file)
		require.NoError(t, file.Close())
		require.NoError(t, err)
		assert.Equal(t, "jpeg", format, card.Path)
		assert.Contains(t, page, fmt.Sprintf(`<meta property="og:image:width" content="%d" />`, config.Width), card.Path)
		assert.Contains(t, page, fmt.Sprintf(`<meta property="og:image:height" content="%d" />`, config.Height), card.Path)
	}
}

func TestRenderIndexPageSkipsHomeCopyWhenCustomHomeIsConfigured(t *testing.T) {
	engine := setupSEOTest(t, "# Custom", "")

	home := getBody(t, engine, "/")
	assert.Contains(t, home, "<title>AI Video Generator powered by Seedance | ")
	assert.NotContains(t, home, `id="prerender"`)
}

func TestRobotsAndSitemapListOnlyConfiguredPublicPages(t *testing.T) {
	engine := setupSEOTest(t, "", "")

	robots := getBody(t, engine, "/robots.txt")
	assert.Contains(t, robots, "Disallow: /api/\n")
	// Crawlers render the public pages, so the data those pages load stays fetchable.
	assert.Contains(t, robots, "Allow: /api/seo/\n")
	assert.Contains(t, robots, "Allow: /api/pricing$\n")
	assert.Contains(t, robots, "Allow: /api/status$\n")
	assert.Contains(t, robots, "Sitemap: https://video.example.com/sitemap.xml\n")

	sitemap := getBody(t, engine, "/sitemap.xml")
	assert.Contains(t, sitemap, "<loc>https://video.example.com/</loc>")
	assert.Contains(t, sitemap, "<loc>https://video.example.com/landing</loc>")
	assert.Contains(t, sitemap, "<loc>https://video.example.com/faq</loc>")
	assert.Contains(t, sitemap, "<loc>https://video.example.com/privacy-policy</loc>")
	assert.Contains(t, sitemap, "<loc>https://video.example.com/docs</loc>")
	assert.Contains(t, sitemap, "<loc>https://video.example.com/pricing</loc>")
	assert.Contains(t, sitemap, "<loc>https://video.example.com/pricing/seedance-2.5</loc>")
	assert.NotContains(t, sitemap, "/refund-policy")
	assert.NotContains(t, sitemap, "/about")

	// The VIP page is listed only while the VIP program runs.
	membership := operation_setting.GetMembershipSetting()
	previousEnabled := membership.Enabled
	t.Cleanup(func() { membership.Enabled = previousEnabled })
	membership.Enabled = true
	assert.Contains(t, getBody(t, engine, "/sitemap.xml"), "<loc>https://video.example.com/vip</loc>")
	membership.Enabled = false
	assert.NotContains(t, getBody(t, engine, "/sitemap.xml"), "/vip")
}

func TestIndexPageStatusIsNotFoundOutsideAppRoutes(t *testing.T) {
	cases := map[string]int{
		"/":                          http.StatusOK,
		"/pricing":                   http.StatusOK,
		"/pricing/seedance-2.0":      http.StatusOK,
		"/sign-in":                   http.StatusOK,
		"/usage-logs/audit":          http.StatusOK,
		"/video-api/seedance-2-0":    http.StatusOK,
		"/ja/video-api":              http.StatusOK,
		"/ja/video-api/happywan":     http.StatusOK,
		"/ja/image-api/gpt-image":    http.StatusOK,
		"/ja/pricing":                http.StatusGone,
		"/best-for/no-api-key":       http.StatusGone,
		"/zh/privacy":                http.StatusGone,
		"/ja/compare/giphy-vs-klipy": http.StatusGone,
		"/directory":                 http.StatusGone,
		"/pricing-old":               http.StatusNotFound,
		"/unknown":                   http.StatusNotFound,
	}
	for path, want := range cases {
		assert.Equal(t, want, indexPageStatus(path), path)
	}
}

// Every route the React app defines must be served with 200, or the page
// would answer crawlers with 404 while rendering fine in a browser.
func TestSPARouteRootsCoverEveryFrontendRoute(t *testing.T) {
	routePattern := regexp.MustCompile(`createFileRoute\('([^']+)'\)`)
	var files []string
	err := filepath.WalkDir("../web/src/routes", func(path string, d os.DirEntry, err error) error {
		if err == nil && !d.IsDir() && strings.HasSuffix(path, ".tsx") {
			files = append(files, path)
		}
		return err
	})
	require.NoError(t, err)

	seen := 0
	for _, file := range files {
		src, err := os.ReadFile(file)
		require.NoError(t, err)
		for _, m := range routePattern.FindAllStringSubmatch(string(src), -1) {
			var segments []string
			for segment := range strings.SplitSeq(strings.Trim(m[1], "/"), "/") {
				// Layout and group segments do not appear in the URL; "/" has none.
				if segment == "" || strings.HasPrefix(segment, "_") || strings.HasPrefix(segment, "(") {
					continue
				}
				segments = append(segments, segment)
			}
			seen++
			if len(segments) == 0 {
				continue
			}
			if "/"+segments[0] == seoLandingJAPrefix && len(segments) > 1 {
				assert.True(t, localizedRouteRoots[segments[1]], "route %s (%s) is missing from localizedRouteRoots", m[1], file)
				continue
			}
			assert.True(t, spaRouteRoots[segments[0]], "route %s (%s) is missing from spaRouteRoots", m[1], file)
		}
	}
	assert.Greater(t, seen, 40)
}

// A folder in web/public named like a page (web/public/ugc-kit for /ugc-kit)
// makes the static file server answer the page with a redirect to "/ugc-kit/",
// which redirects back, so the page never loads.
func TestPublicFoldersDoNotShadowPageRoutes(t *testing.T) {
	entries, err := os.ReadDir(filepath.Join("..", "web", "public"))
	require.NoError(t, err)
	for _, entry := range entries {
		if entry.IsDir() {
			assert.False(t, spaRouteRoots[entry.Name()], "web/public/%s has the name of a page route", entry.Name())
		}
	}
}

func TestModelPagesGetTheirOwnMetadataAndUnknownModelsAreNotFound(t *testing.T) {
	engine := setupSEOTest(t, "", "")

	page := getBody(t, engine, "/pricing/seedance-2.5")
	assert.Contains(t, page, "<title>Seedance 2.5 API Pricing | Acme &lt;Video&gt;</title>")
	assert.Contains(t, page, `<meta name="description" content="ByteDance Seedance 2.5 video model, 4–30 seconds per clip." />`)
	assert.Contains(t, page, `<link rel="canonical" href="https://video.example.com/pricing/seedance-2.5" />`)
	assert.Contains(t, page, `"position":3`)
	assert.Contains(t, page, "<h1 style=\"font-size:2rem;line-height:1.2;margin:16px 0\">Seedance 2.5 API pricing</h1>")
	assert.Contains(t, page, "<code>seedance-2.5</code>")

	noDescription := getBody(t, engine, "/pricing/gpt-image-2/")
	assert.Contains(t, noDescription, `<meta name="description" content="gpt-image-2 pricing, capabilities and API model ID.`)
	assert.Contains(t, noDescription, `<link rel="canonical" href="https://video.example.com/pricing/gpt-image-2" />`)

	rec := httptest.NewRecorder()
	engine.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/pricing/retired-model", nil))
	assert.Equal(t, http.StatusNotFound, rec.Code)
}

func TestPricingPagesStayGenericWhenPricingNeedsSignIn(t *testing.T) {
	engine := setupSEOTest(t, "", "")
	common.OptionMap["HeaderNavModules"] = `{"pricing":{"enabled":true,"requireAuth":true},"docs":false}`

	pricing := getBody(t, engine, "/pricing")
	assert.NotContains(t, pricing, `id="prerender"`)
	assert.Equal(t, seoTestIndex, getBody(t, engine, "/pricing/seedance-2.5"))

	sitemap := getBody(t, engine, "/sitemap.xml")
	assert.NotContains(t, sitemap, "/pricing")
	assert.NotContains(t, sitemap, "/docs")
}

func TestWWWPageRequestsRedirectToServerAddress(t *testing.T) {
	engine := setupSEOTest(t, "", "")
	cases := []struct {
		method, host, path, location string
	}{
		{http.MethodGet, "www.video.example.com", "/pricing?view=table", "https://video.example.com/pricing?view=table"},
		{http.MethodGet, "WWW.video.example.com", "/", "https://video.example.com/"},
		{http.MethodGet, "www.video.example.com", "/oauth/github?code=x", ""},
		{http.MethodPost, "www.video.example.com", "/pricing", ""},
		{http.MethodGet, "video.example.com", "/pricing", ""},
	}
	for _, tc := range cases {
		req := httptest.NewRequest(tc.method, tc.path, nil)
		req.Host = tc.host
		rec := httptest.NewRecorder()
		engine.ServeHTTP(rec, req)
		if tc.location == "" {
			assert.NotEqual(t, http.StatusMovedPermanently, rec.Code, "%s %s%s", tc.method, tc.host, tc.path)
			continue
		}
		assert.Equal(t, http.StatusMovedPermanently, rec.Code, tc.path)
		assert.Equal(t, tc.location, rec.Header().Get("Location"))
	}
}

func TestFooterContactHTMLLinksAddressesInPlainTextFooter(t *testing.T) {
	footer := "© 2026 A & B\nPartner: PX Show https://p.example.com/?a=1&b=2\nhttps://t.me/Support\nhelp@example.com"
	assert.Equal(t,
		`© 2026 A &amp; B · <a href="https://p.example.com/?a=1&amp;b=2">Partner: PX Show</a> · <a href="https://t.me/Support">t.me/Support</a> · <a href="mailto:help@example.com">help@example.com</a>`,
		string(footerContactHTML(footer)))

	legacy := "<span>support@example.com</span>"
	assert.Equal(t, legacy, string(footerContactHTML(legacy)))
}

func TestJapaneseLandingPages(t *testing.T) {
	engine := setupSEOTest(t, "", "")

	page := getBody(t, engine, "/ja/video-api/seedance-2-0")
	// The page language follows the path in a document that declares one.
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodGet, "/ja/video-api/seedance-2-0", nil)
	_, declared := renderIndexPage(c, []byte(strings.Replace(seoTestIndex, "<html>", `<html lang="en">`, 1)), "/ja/video-api/seedance-2-0")
	assert.Contains(t, string(declared), `<html lang="ja">`)
	assert.Contains(t, page, "<title>Seedance 2.0 API：秒単位の料金・ドキュメント・サンプル | Acme &lt;Video&gt;</title>")
	assert.Contains(t, page, `<link rel="canonical" href="https://video.example.com/ja/video-api/seedance-2-0" />`)
	assert.Contains(t, page, `<link rel="alternate" hreflang="en" href="https://video.example.com/video-api/seedance-2-0" />`)
	assert.Contains(t, page, `<link rel="alternate" hreflang="ja" href="https://video.example.com/ja/video-api/seedance-2-0" />`)
	assert.Contains(t, page, `<link rel="alternate" hreflang="x-default" href="https://video.example.com/video-api/seedance-2-0" />`)
	assert.Contains(t, page, "<h3>Seedance 2.0 はオープンソースですか？</h3>")
	assert.Contains(t, page, `"name":"BytePlus、Volcano Engine、Alibaba Cloud のアカウントは必要ですか？"`)
	assert.Contains(t, page, `<a href="/video-api/seedance-2-0" hreflang="en">English</a>`)
	assert.Contains(t, page, `"item":"https://video.example.com/ja/video-api"`)
	assert.NotContains(t, page, "Is Seedance 2.0 open source?")

	english := getBody(t, engine, "/video-api/seedance-2-0")
	assert.Contains(t, english, `<link rel="alternate" hreflang="ja" href="https://video.example.com/ja/video-api/seedance-2-0" />`)
	assert.Contains(t, english, `<a href="/ja/video-api/seedance-2-0" hreflang="ja">日本語</a>`)

	hub := getBody(t, engine, "/ja/video-api")
	assert.Contains(t, hub, `<li><a href="/ja/video-api/seedance-2-0">Seedance 2.0 API</a>`)
	assert.Contains(t, hub, `<link rel="alternate" hreflang="en" href="https://video.example.com/video-api" />`)

	sitemap := getBody(t, engine, "/sitemap.xml")
	assert.Contains(t, sitemap, "<loc>https://video.example.com/ja/video-api</loc>")
	assert.Contains(t, sitemap, "<loc>https://video.example.com/ja/video-api/seedance-2-0</loc>")

	for _, path := range []string{"/ja/video-api/happywan", "/ja/video-api/nope", "/ja/compare"} {
		rec := httptest.NewRecorder()
		engine.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
		assert.NotEqual(t, http.StatusOK, rec.Code, path)
	}

	image := getBody(t, engine, "/ja/image-api/gpt-image")
	assert.Contains(t, image, "<title>GPT Image API：GPT Image 2・2.5・2.6 の料金とドキュメント | Acme &lt;Video&gt;</title>")
	assert.Contains(t, image, `<link rel="alternate" hreflang="en" href="https://video.example.com/image-api/gpt-image" />`)
	assert.Contains(t, image, `<a href="/ja/image-api">画像 API</a>`)
	assert.Contains(t, image, `"name":"OpenAI、Google Cloud、Midjourney のアカウントは必要ですか？"`)
	assert.Contains(t, image, `"item":"https://video.example.com/ja/image-api"`)
	assert.Contains(t, getBody(t, engine, "/ja/image-api"), `<li><a href="/ja/image-api/gpt-image">GPT Image API</a>`)
	assert.Contains(t, sitemap, "<loc>https://video.example.com/ja/image-api/gpt-image</loc>")

	// Every landing page has a Japanese version.
	for _, landing := range seoLandings {
		assert.Contains(t, seoLandingJA, landing.Slug)
	}
}

func TestModelFamilyLandingPages(t *testing.T) {
	engine := setupSEOTest(t, "", "")

	page := getBody(t, engine, "/video-api/seedance-2-0")
	assert.Contains(t, page, "<title>Seedance 2.0 API: Pricing per Second, Docs and Examples | Acme &lt;Video&gt;</title>")
	assert.Contains(t, page, `<link rel="canonical" href="https://video.example.com/video-api/seedance-2-0" />`)
	assert.Contains(t, page, `>Seedance 2.0 API</h1>`)
	assert.Contains(t, page, `<li><a href="/pricing/seedance-2.0-fast-YH">Seedance 2.0 Fast (F)</a>`)
	assert.Contains(t, page, `&#34;model&#34;: &#34;seedance-2.0-fast-YH&#34;`)
	assert.Contains(t, page, "<h3>Is Seedance 2.0 open source?</h3>")
	assert.Contains(t, page, `"@type":"FAQPage"`)
	assert.Contains(t, page, `"name":"Do I need a BytePlus, Volcano Engine or Alibaba Cloud account?"`)
	// Only families with a model on sale are linked.
	assert.NotContains(t, page, "/video-api/happywan")

	hub := getBody(t, engine, "/video-api")
	assert.Contains(t, hub, `<li><a href="/video-api/seedance-2-0">Seedance 2.0 API</a>`)

	// A model page drops the line marker from its title and links its family.
	model := getBody(t, engine, "/pricing/seedance-2.0-fast-YH")
	assert.Contains(t, model, "<title>Seedance 2.0 Fast API Pricing | Acme &lt;Video&gt;</title>")
	assert.Contains(t, model, `<a href="/video-api/seedance-2-0">Seedance 2.0 API guide</a>`)
	assert.Contains(t, getBody(t, engine, "/"), `<li><a href="/video-api/seedance-2-0">Seedance 2.0 API</a></li>`)

	sitemap := getBody(t, engine, "/sitemap.xml")
	assert.Contains(t, sitemap, "<loc>https://video.example.com/video-api/seedance-2-0</loc>")
	assert.NotContains(t, sitemap, "/video-api/wan-3")

	// Image families have their own index; pages link only families of their kind.
	image := getBody(t, engine, "/image-api/gpt-image")
	assert.Contains(t, image, "<title>GPT Image API: GPT Image 2, 2.5 and 2.6 Pricing and Docs | Acme &lt;Video&gt;</title>")
	assert.Contains(t, image, `<a href="/image-api">Image APIs</a>`)
	assert.Contains(t, image, `/v1/images/generations`)
	assert.Contains(t, image, `"name":"Do I need an OpenAI, Google Cloud or Midjourney account?"`)
	assert.NotContains(t, image, "/video-api/seedance-2-0")
	assert.NotContains(t, page, "/image-api/gpt-image")
	assert.Contains(t, getBody(t, engine, "/image-api"), `<li><a href="/image-api/gpt-image">GPT Image API</a>`)
	assert.Contains(t, getBody(t, engine, "/pricing/gpt-image-2"), `<a href="/image-api/gpt-image">GPT Image API guide</a>`)
	assert.Contains(t, sitemap, "<loc>https://video.example.com/image-api/gpt-image</loc>")
	assert.NotContains(t, sitemap, "/image-api/midjourney")

	for _, path := range []string{"/video-api/happywan", "/video-api/nope", "/video-apix", "/image-api/midjourney", "/video-api/gpt-image"} {
		rec := httptest.NewRecorder()
		engine.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
		assert.Equal(t, http.StatusNotFound, rec.Code, path)
	}

	rec := httptest.NewRecorder()
	engine.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/terms", nil))
	assert.Equal(t, http.StatusMovedPermanently, rec.Code)
	assert.Equal(t, "/user-agreement", rec.Header().Get("Location"))
}
