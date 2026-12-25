package service

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/pkg/usererror"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
)

func TestApplyUserFacingTaskErrorStatus(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for name, test := range map[string]struct {
		taskErr dto.TaskError
		code    string
		want    int
	}{
		"the supplier refuses the request itself": {dto.TaskError{Code: "plugin_submit_response_failed", Message: "[user_error:ratio_required] no ratio", StatusCode: http.StatusBadGateway}, usererror.CodeRatioRequired, http.StatusBadRequest},
		"any other status is kept":                {dto.TaskError{Code: "plugin_submit_response_failed", Message: "[user_error:ratio_required] no ratio", StatusCode: http.StatusServiceUnavailable}, usererror.CodeRatioRequired, http.StatusServiceUnavailable},
	} {
		t.Run(name, func(t *testing.T) {
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			c.Request = httptest.NewRequest(http.MethodPost, "/pg/videos", nil)
			taskErr := test.taskErr
			ApplyUserFacingTaskError(c, &taskErr)
			assert.Equal(t, test.code, taskErr.Code)
			assert.Equal(t, test.want, taskErr.StatusCode)
		})
	}

	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodPost, "/pg/videos", nil)
	broken := &dto.TaskError{Code: "plugin_submit_response_failed", Message: "some unknown failure", StatusCode: http.StatusBadGateway}
	ApplyUserFacingTaskError(c, broken)
	assert.Equal(t, http.StatusBadGateway, broken.StatusCode, "a supplier fault is still retryable")
}
