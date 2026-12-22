package service

import (
	"fmt"
	"html"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/setting/system_setting"
)

// supportTelegramURL is the customer support chat, the same one the website
// links to (SUPPORT_TELEGRAM in web/src/features/home/lib/video-home.ts).
const supportTelegramURL = "https://t.me/APIFinder_Support"

// BrandedEmail builds the one layout every customer email shares: the logo, a
// title and a card, with the support contact below. All text is escaped; only
// AddHTML takes markup. Styles are inline because mail apps drop style blocks.
type BrandedEmail struct {
	lang string
	card strings.Builder
}

func NewBrandedEmail(lang string, title string, intro string) *BrandedEmail {
	email := &BrandedEmail{lang: lang}
	fmt.Fprintf(&email.card, `<h1 style="margin:0 0 8px;font-size:22px;line-height:30px;color:#0a0a0a;">%s</h1>`, html.EscapeString(title))
	fmt.Fprintf(&email.card, `<p style="margin:0 0 20px;font-size:15px;line-height:24px;color:#0a0a0a;">%s</p>`, html.EscapeString(intro))
	return email
}

// AddCode shows a verification code large enough to read off a phone.
func (email *BrandedEmail) AddCode(code string) *BrandedEmail {
	fmt.Fprintf(&email.card, `<div style="margin:0 0 20px;padding:18px;border-radius:12px;background:#eff6ff;text-align:center;font-family:Menlo,Consolas,monospace;font-size:32px;line-height:36px;letter-spacing:6px;color:#0a0a0a;"><strong>%s</strong></div>`, html.EscapeString(code))
	return email
}

// AddFigure shows one labelled amount.
func (email *BrandedEmail) AddFigure(label string, value string) *BrandedEmail {
	fmt.Fprintf(&email.card, `<div style="margin:0 0 20px;padding:16px 20px;border-radius:12px;background:#f1f2f6;"><div style="font-size:14px;line-height:22px;color:#52525b;">%s</div><div style="font-size:30px;line-height:38px;font-weight:700;color:#0a0a0a;">%s</div></div>`, html.EscapeString(label), html.EscapeString(value))
	return email
}

func (email *BrandedEmail) AddButton(label string, link string) *BrandedEmail {
	fmt.Fprintf(&email.card, `<p style="margin:0 0 20px;"><a href="%s" style="display:inline-block;padding:12px 24px;border-radius:10px;background:#2563eb;color:#ffffff;font-size:15px;line-height:24px;font-weight:600;text-decoration:none;">%s</a></p>`, html.EscapeString(link), html.EscapeString(label))
	return email
}

// AddNote adds small grey text, followed by a link when one is given.
func (email *BrandedEmail) AddNote(text string, linkLabel string, link string) *BrandedEmail {
	fmt.Fprintf(&email.card, `<p style="margin:0 0 12px;font-size:13px;line-height:20px;color:#52525b;word-break:break-all;">%s`, html.EscapeString(text))
	if link != "" {
		fmt.Fprintf(&email.card, ` <a href="%s" style="color:#1d4ed8;">%s</a>`, html.EscapeString(link), html.EscapeString(linkLabel))
	}
	email.card.WriteString("</p>")
	return email
}

// AddHTML adds markup the caller has already escaped.
func (email *BrandedEmail) AddHTML(markup string) *BrandedEmail {
	email.card.WriteString(markup)
	return email
}

func (email *BrandedEmail) String() string {
	name := html.EscapeString(common.SystemName)
	logo := common.Logo
	if !strings.HasPrefix(logo, "https://") {
		logo = ""
		if address := strings.TrimRight(system_setting.ServerAddress, "/"); strings.HasPrefix(address, "https://") {
			logo = address + "/icon-192.png"
		}
	}
	brand := fmt.Sprintf(`<span style="vertical-align:middle;font-size:16px;line-height:24px;font-weight:600;color:#0a0a0a;">%s</span>`, name)
	if logo != "" {
		brand = fmt.Sprintf(`<img src="%s" width="24" height="24" alt="" style="vertical-align:middle;margin-right:8px;border:0;border-radius:6px;">`, html.EscapeString(logo)) + brand
	}
	page := fmt.Sprintf(`<div style="margin:0;padding:24px 12px;background:#f1f2f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',Roboto,Arial,sans-serif;">`+
		`<table role="presentation" width="100%%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;"><tr>`+
		`<td style="padding:28px 28px 16px;border-radius:16px;background:#ffffff;"><div style="margin:0 0 24px;">%s</div>%s</td></tr><tr>`+
		`<td style="padding:16px 4px;font-size:13px;line-height:20px;color:#52525b;">%s <a href="%s" style="color:#1d4ed8;">%s</a></td>`+
		`</tr></table></div>`,
		brand, email.card.String(),
		html.EscapeString(i18n.Translate(email.lang, i18n.MsgEmailFooter)), supportTelegramURL,
		html.EscapeString(i18n.Translate(email.lang, i18n.MsgEmailFooterSupport)))
	// Mail servers may cut or refuse lines longer than 998 bytes.
	return strings.ReplaceAll(page, "><", ">\n<")
}

// SendPasswordResetNotice tells the owner that a reset link was used, so a
// reset they did not make does not go unnoticed. It never holds the password.
func SendPasswordResetNotice(receiver string, lang string) error {
	address := strings.TrimRight(system_setting.ServerAddress, "/")
	content := NewBrandedEmail(lang, i18n.Translate(lang, i18n.MsgEmailPasswordChangedTitle), i18n.Translate(lang, i18n.MsgEmailPasswordChangedIntro)).
		AddButton(i18n.Translate(lang, i18n.MsgEmailPasswordChangedButton), address+"/sign-in").
		AddNote(i18n.Translate(lang, i18n.MsgEmailPasswordChangedNotYou), i18n.Translate(lang, i18n.MsgEmailPasswordChangedReset), address+"/forgot-password")
	return common.SendEmail(i18n.Translate(lang, i18n.MsgEmailPasswordChangedSubject, map[string]any{"SystemName": common.SystemName}), receiver, content.String())
}
