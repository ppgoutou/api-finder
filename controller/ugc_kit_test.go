package controller

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/service/ugckit"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

type ugcKitReply struct {
	Success    bool   `json:"success"`
	MessageKey string `json:"message_key"`
	Data       struct {
		Stage int      `json:"stage"`
		Post  string   `json:"post"`
		Done  []string `json:"done"`
		State struct {
			Stage int `json:"stage"`
		} `json:"state"`
		Guide ugckit.Guide `json:"guide"`
	} `json:"data"`
}

// setupUgcKit gives the test an empty database and an X embed stub that
// knows post 100 by our account and post 200 by someone else.
func setupUgcKit(t *testing.T) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	previousDB, previousType, previousEndpoint := model.DB, common.MainDatabaseType(), ugckit.OEmbedEndpoint
	db, err := gorm.Open(sqlite.Open("file::memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	common.SetMainDatabaseType(common.DatabaseTypeSQLite)
	model.DB = db
	require.NoError(t, db.AutoMigrate(&model.UgcKitUnlock{}))

	stub := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Query().Get("url") {
		case "https://x.com/i/status/100":
			_, _ = w.Write([]byte(`{"url":"https://x.com/APIfinder_AI/status/100","author_url":"https://x.com/APIfinder_AI"}`))
		case "https://x.com/i/status/200":
			_, _ = w.Write([]byte(`{"url":"https://x.com/jack/status/200","author_url":"https://x.com/jack"}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	ugckit.OEmbedEndpoint = stub.URL
	service.InitHttpClient()
	t.Cleanup(func() {
		stub.Close()
		_ = sqlDB.Close()
		model.DB = previousDB
		common.SetMainDatabaseType(previousType)
		ugckit.OEmbedEndpoint = previousEndpoint
	})
}

func callUgcKit(t *testing.T, handler gin.HandlerFunc, method, target, body string) ugcKitReply {
	t.Helper()
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(method, target, bytes.NewBufferString(body))
	c.Request.Header.Set("Content-Type", "application/json")
	c.Set("id", 7)
	handler(c)
	var reply ugcKitReply
	require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &reply))
	return reply
}

func TestUgcKitPostMustBeARealPostByOurAccount(t *testing.T) {
	setupUgcKit(t)
	cases := []struct {
		name    string
		post    string
		wantKey string
	}{
		{"not an X link", "https://example.com/APIfinder_AI/status/100", "Paste the link of a public post on X."},
		{"profile instead of post", "https://x.com/APIfinder_AI", "Paste the link of a public post on X."},
		{"made-up post id", "https://x.com/APIfinder_AI/status/999", "X couldn't find a public post at that link. Copy the link of a public post by {{handle}} again."},
		{"real post by another account under our name", "https://x.com/APIfinder_AI/status/200", "X shows that post belongs to another account. Copy a post by {{handle}}."},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			reply := callUgcKit(t, VerifyUgcKitPost, http.MethodPost, "/", `{"post":"`+tc.post+`"}`)
			assert.False(t, reply.Success)
			assert.Equal(t, tc.wantKey, reply.MessageKey)
		})
	}

	reply := callUgcKit(t, VerifyUgcKitPost, http.MethodPost, "/", `{"post":"https://twitter.com/someone/status/100?s=20"}`)
	require.True(t, reply.Success)
	assert.Equal(t, 1, reply.Data.Stage)
	assert.Equal(t, "https://x.com/APIfinder_AI/status/100", reply.Data.Post)
}

func TestUgcKitStepsMustHappenInOrder(t *testing.T) {
	setupUgcKit(t)

	reply := callUgcKit(t, OpenUgcKitProfile, http.MethodPost, "/", "")
	assert.False(t, reply.Success, "profile visit before a verified post")
	reply = callUgcKit(t, GetUgcKitGuide, http.MethodGet, "/", "")
	assert.False(t, reply.Success, "guide before the follow")

	require.True(t, callUgcKit(t, VerifyUgcKitPost, http.MethodPost, "/", `{"post":"https://x.com/APIfinder_AI/status/100"}`).Success)
	reply = callUgcKit(t, ConfirmUgcKitFollow, http.MethodPost, "/", "")
	assert.False(t, reply.Success, "follow confirmed without opening the profile")
	assert.Equal(t, "Open {{handle}} on X and follow, then confirm here.", reply.MessageKey)

	require.True(t, callUgcKit(t, OpenUgcKitProfile, http.MethodPost, "/", "").Success)
	reply = callUgcKit(t, ConfirmUgcKitFollow, http.MethodPost, "/", "")
	require.True(t, reply.Success)
	assert.Equal(t, 2, reply.Data.Stage)

	reply = callUgcKit(t, GetUgcKitGuide, http.MethodGet, "/?lang=zh-CN", "")
	require.True(t, reply.Success)
	assert.Equal(t, 3, reply.Data.State.Stage)
	require.Len(t, reply.Data.Guide.Templates, 8)
	defaultTemplate := reply.Data.Guide.Templates[0]
	require.Len(t, defaultTemplate.Lessons, 6)
	assert.Equal(t, "带货口播", defaultTemplate.Title)
	assert.Equal(t, "选一个产品、一句钩子", defaultTemplate.Lessons[0].Title)
	assert.True(t, strings.HasPrefix(defaultTemplate.Lessons[1].Prompt, "Character reference sheet"))
	assert.Equal(t, "痛点 → 解决", reply.Data.Guide.Templates[1].Title)
}

func TestUgcKitDoneKeepsOnlyKnownSteps(t *testing.T) {
	setupUgcKit(t)
	require.NoError(t, (&model.UgcKitUnlock{UserId: 7, PostUrl: "https://x.com/APIfinder_AI/status/100", ProfileOpenedAt: 1, FollowedAt: 1, OpenedAt: 1}).Save())

	reply := callUgcKit(t, UpdateUgcKitDone, http.MethodPut, "/", `{"done":["hook","hook","nope","post","sketch.scene","sketch.nope"]}`)

	require.True(t, reply.Success)
	assert.Equal(t, []string{"hook", "post", "sketch.scene"}, reply.Data.Done)
	assert.Equal(t, []string{"hook", "post", "sketch.scene"}, callUgcKit(t, GetUgcKit, http.MethodGet, "/", "").Data.Done)
}

func TestUgcKitGuideFallsBackToEnglish(t *testing.T) {
	assert.Equal(t, "Pick one product and one hook", ugckit.GuideFor("de").Templates[0].Lessons[0].Title)
	assert.Equal(t, "選一個產品、一句鉤子", ugckit.GuideFor("zh-TW").Templates[0].Lessons[0].Title)
	assert.Equal(t, "Script template", ugckit.GuideFor("").Templates[0].Lessons[0].Tool)
}

func TestUgcKitGuideExamplesPointAtShippedFiles(t *testing.T) {
	examples := 0
	for _, template := range ugckit.GuideFor("en").Templates {
		for _, lesson := range template.Lessons {
			if lesson.Example == nil {
				continue
			}
			examples++
			assert.Contains(t, []string{"video", "image"}, lesson.Example.Type, lesson.Id)
			for _, src := range []string{lesson.Example.Src, lesson.Example.Poster} {
				if src == "" {
					continue
				}
				_, err := os.Stat(filepath.Join("..", "web", "public", filepath.FromSlash(src)))
				assert.NoError(t, err, "%s: %s", lesson.Id, src)
			}
		}
	}
	assert.Positive(t, examples)
}
