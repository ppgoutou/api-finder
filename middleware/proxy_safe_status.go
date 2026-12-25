package middleware

import (
	"net/http"

	"github.com/gin-gonic/gin"
)

// ProxySafeStatus answers 503 where a handler answers 502 or 504. Cloudflare,
// like other proxies, takes those two from the origin as its own failure and
// replaces the body with its error page, so the customer never reads why the
// request failed. It passes a 503 through, and clients retry all three alike.
// Logs and routing keep the status the supplier sent.
func ProxySafeStatus() gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Writer = &proxySafeWriter{ResponseWriter: c.Writer}
		c.Next()
	}
}

type proxySafeWriter struct {
	gin.ResponseWriter
}

func (w *proxySafeWriter) WriteHeader(status int) {
	if status == http.StatusBadGateway || status == http.StatusGatewayTimeout {
		status = http.StatusServiceUnavailable
	}
	w.ResponseWriter.WriteHeader(status)
}
