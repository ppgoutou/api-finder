package common

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
)

func TestVisitorIPReadsCloudflareHeaderOnlyFromCloudflare(t *testing.T) {
	gin.SetMode(gin.TestMode)
	cases := []struct {
		name   string
		remote string
		header string
		want   string
	}{
		{name: "request through Cloudflare", remote: "172.71.98.102:443", header: "203.0.113.7", want: "203.0.113.7"},
		{name: "header from a direct caller is ignored", remote: "198.51.100.9:443", header: "203.0.113.7", want: "198.51.100.9"},
		{name: "IPv6 visitor is cut to its /64", remote: "172.71.98.102:443", header: "2001:db8:1:2:aaaa:bbbb:cccc:dddd", want: "2001:db8:1:2::/64"},
		{name: "Cloudflare without the header keeps the edge address", remote: "172.71.98.102:443", want: "172.71.98.102"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			c.Request = httptest.NewRequest(http.MethodPost, "/", nil)
			c.Request.RemoteAddr = tc.remote
			if tc.header != "" {
				c.Request.Header.Set("CF-Connecting-IP", tc.header)
			}
			assert.Equal(t, tc.want, VisitorIP(c))
		})
	}
}

func TestVisitorCountryAcceptsOnlyCloudflareCountryCodes(t *testing.T) {
	gin.SetMode(gin.TestMode)
	cases := map[string]string{"JP": "JP", " us ": "US", "T1": "T1", "XX": "", "": "", "USA": "", "J-": ""}
	for header, want := range cases {
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest(http.MethodGet, "/", nil)
		if header != "" {
			c.Request.Header.Set("CF-IPCountry", header)
		}
		assert.Equal(t, want, VisitorCountry(c), "header %q", header)
	}
}
