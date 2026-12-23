package service

import (
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestBrandedEmailEscapesTextAndKeepsLinesShort(t *testing.T) {
	require.NoError(t, i18n.Init())
	content := NewBrandedEmail("en", "<b>title</b>", "a & b").
		AddCode("123456").
		AddButton("Open", `https://site.test/?a=1&b="2"`).
		AddNote("note", "link", "https://site.test/x").
		String()

	assert.Contains(t, content, "&lt;b&gt;title&lt;/b&gt;")
	assert.Contains(t, content, "a &amp; b")
	assert.Contains(t, content, `href="https://site.test/?a=1&amp;b=&#34;2&#34;"`)
	for line := range strings.SplitSeq(content, "\n") {
		assert.Less(t, len(line), 998, "mail servers may refuse longer lines")
	}
}

func TestQuotaNotifyContentFollowsTheChannel(t *testing.T) {
	require.NoError(t, i18n.Init())
	previous := system_setting.ServerAddress
	system_setting.ServerAddress = "https://site.test"
	t.Cleanup(func() { system_setting.ServerAddress = previous })
	remaining := int(common.QuotaPerUnit) * 2

	title, content, values := quotaNotifyContent(dto.UserSetting{Language: "zh-CN"}, i18n.MsgNotifyQuotaLowTitle, remaining)
	assert.Equal(t, "你的余额不足", title)
	assert.NotRegexp(t, `[¥$＄]|\d+\.\d{2}`, content, "the email names no amount")
	assert.Contains(t, content, `href="https://site.test/wallet"`)
	assert.Empty(t, values)

	title, content, _ = quotaNotifyContent(dto.UserSetting{Language: "zh-CN"}, i18n.MsgNotifySubscriptionQuotaLowTitle, remaining)
	assert.Contains(t, title, "订阅额度")
	assert.NotRegexp(t, `[¥$＄]|\d+\.\d{2}`, content)

	title, content, values = quotaNotifyContent(dto.UserSetting{Language: "zh-CN", NotifyType: dto.NotifyTypeWebhook}, i18n.MsgNotifyQuotaLowTitle, remaining)
	assert.Equal(t, "你的余额即将用完", title)
	assert.Contains(t, content, "https://site.test/wallet")
	assert.Len(t, values, 4)
}
