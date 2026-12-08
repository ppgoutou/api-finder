package controller

import (
	"net/url"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestPasswordResetLinkKeepsPlusAddressedEmail(t *testing.T) {
	link := passwordResetLink("https://example.com", "a+b@gmail.com", "tok&en")

	parsed, err := url.Parse(link)
	require.NoError(t, err)
	assert.Equal(t, "/user/reset", parsed.Path)
	assert.Equal(t, "a+b@gmail.com", parsed.Query().Get("email"))
	assert.Equal(t, "tok&en", parsed.Query().Get("token"))
}
