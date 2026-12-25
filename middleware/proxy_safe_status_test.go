package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
)

func TestProxySafeStatusKeepsTheErrorBodyReadable(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, test := range []struct{ answered, sent int }{
		{http.StatusBadGateway, http.StatusServiceUnavailable},
		{http.StatusGatewayTimeout, http.StatusServiceUnavailable},
		{http.StatusServiceUnavailable, http.StatusServiceUnavailable},
		{http.StatusInternalServerError, http.StatusInternalServerError},
		{http.StatusBadRequest, http.StatusBadRequest},
		{http.StatusOK, http.StatusOK},
	} {
		engine := gin.New()
		engine.Use(ProxySafeStatus())
		engine.GET("/", func(c *gin.Context) { c.JSON(test.answered, gin.H{"message": "why it failed"}) })
		recorder := httptest.NewRecorder()
		engine.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/", nil))
		assert.Equal(t, test.sent, recorder.Code, "answered %d", test.answered)
		assert.JSONEq(t, `{"message":"why it failed"}`, recorder.Body.String())
	}
}
