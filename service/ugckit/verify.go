// Package ugckit holds the AI UGC video kit: checking a post on X and the
// guide it unlocks.
package ugckit

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/service"
)

// XHandle is the account a user follows to open the kit.
const XHandle = "APIfinder_AI"

// OEmbedEndpoint is X's public embed lookup, a variable so tests can point it
// at a stub. It answers for public posts only and resolves a post by its id,
// whatever account the link names.
var OEmbedEndpoint = "https://publish.x.com/oembed"

var xHosts = map[string]bool{
	"x.com": true, "www.x.com": true, "mobile.x.com": true,
	"twitter.com": true, "www.twitter.com": true, "mobile.twitter.com": true,
}

var postPath = regexp.MustCompile(`^/(?:[A-Za-z0-9_]{1,15}|i(?:/web)?)/status(?:es)?/(\d{1,25})(?:/|$)`)

// Messages shown to the user; the web console translates them.
var (
	ErrNotPostLink  = common.NewMessage("Paste the link of a public post on X.")
	ErrPostNotFound = common.NewMessage("X couldn't find a public post at that link. Copy the link of a public post by {{handle}} again.", map[string]any{"handle": "@" + XHandle})
	ErrOtherAccount = common.NewMessage("X shows that post belongs to another account. Copy a post by {{handle}}.", map[string]any{"handle": "@" + XHandle})
	ErrXUnavailable = common.NewMessage("Couldn't reach X. Try again in a moment.")
)

type oembedResponse struct {
	URL       string `json:"url"`
	AuthorURL string `json:"author_url"`
}

// VerifyPost asks X who published the post at link and returns its canonical
// link when it is a public post by XHandle.
func VerifyPost(ctx context.Context, link string) (string, error) {
	parsed, err := url.Parse(strings.TrimSpace(link))
	if err != nil || (parsed.Scheme != "https" && parsed.Scheme != "http") || !xHosts[strings.ToLower(parsed.Hostname())] {
		return "", ErrNotPostLink
	}
	match := postPath.FindStringSubmatch(parsed.Path)
	if match == nil {
		return "", ErrNotPostLink
	}
	postID := match[1]

	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	query := url.Values{"url": {"https://x.com/i/status/" + postID}, "omit_script": {"1"}}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, OEmbedEndpoint+"?"+query.Encode(), nil)
	if err != nil {
		return "", err
	}
	resp, err := service.GetHttpClient().Do(req)
	if err != nil {
		common.SysLog(common.LogText("ugc kit: X post lookup failed: %s", err.Error()))
		return "", ErrXUnavailable
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return "", ErrXUnavailable
	}
	switch {
	case resp.StatusCode == http.StatusNotFound || resp.StatusCode == http.StatusForbidden:
		return "", ErrPostNotFound
	case resp.StatusCode != http.StatusOK:
		common.SysLog(common.LogText("ugc kit: X post lookup returned status %d", resp.StatusCode))
		return "", ErrXUnavailable
	}
	var embed oembedResponse
	if err := common.Unmarshal(body, &embed); err != nil {
		return "", ErrXUnavailable
	}
	author, err := url.Parse(embed.AuthorURL)
	if err != nil {
		return "", ErrXUnavailable
	}
	if !strings.EqualFold(strings.Trim(author.Path, "/"), XHandle) {
		return "", ErrOtherAccount
	}
	return fmt.Sprintf("https://x.com/%s/status/%s", XHandle, postID), nil
}
