package controller

import (
	"errors"
	"net/http"
	"net/url"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/oauth"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/console_setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"

	"github.com/bytedance/gopkg/util/gopool"
	"github.com/gin-gonic/gin"
)

func TestStatus(c *gin.Context) {
	err := model.PingDB()
	if err != nil {
		writeAccountStatusError(c, http.StatusServiceUnavailable, "Database connection failed")
		return
	}
	// 获取HTTP统计信息
	httpStats := middleware.GetStats()
	c.JSON(http.StatusOK, gin.H{
		"success":    true,
		"message":    "Server is running",
		"http_stats": httpStats,
	})
	return
}

func GetStatus(c *gin.Context) {

	cs := console_setting.GetConsoleSetting()
	passkeySetting := system_setting.PasskeySettingsSnapshot()
	common.OptionMapRWMutex.RLock()
	defer common.OptionMapRWMutex.RUnlock()

	legalSetting := system_setting.GetLegalSettings()

	data := gin.H{
		"email_verification":          common.EmailVerificationEnabled,
		"github_oauth":                common.GitHubOAuthEnabled,
		"github_client_id":            common.GitHubClientId,
		"discord_oauth":               system_setting.GetDiscordSettings().Enabled,
		"discord_client_id":           system_setting.GetDiscordSettings().ClientId,
		"linuxdo_oauth":               common.LinuxDOOAuthEnabled,
		"linuxdo_client_id":           common.LinuxDOClientId,
		"linuxdo_minimum_trust_level": common.LinuxDOMinimumTrustLevel,
		"telegram_oauth":              common.TelegramOAuthEnabled,
		"telegram_oauth_configured":   oauth.TelegramConfigurationError() == nil,
		"telegram_bot_name":           common.TelegramBotName,
		"theme":                       "default",
		"system_name":                 common.SystemName,
		"logo":                        common.Logo,
		"footer_html":                 common.Footer,
		"wechat_qrcode":               common.WeChatAccountQRCodeImageURL,
		"wechat_login":                common.WeChatAuthEnabled,
		"server_address":              system_setting.ServerAddress,
		"turnstile_check":             common.TurnstileCheckEnabled,
		"turnstile_site_key":          common.TurnstileSiteKey,
		"docs_link":                   operation_setting.GetGeneralSetting().DocsLink,
		"video_cards_open":            operation_setting.GetVideoCardSetting().OpenToEveryone(),
		"quota_per_unit":              common.QuotaPerUnit,
		// 兼容旧前端：保留 display_in_currency，同时提供新的 quota_display_type
		"display_in_currency":           operation_setting.IsCurrencyDisplay(),
		"quota_display_type":            operation_setting.GetQuotaDisplayType(),
		"custom_currency_symbol":        operation_setting.GetGeneralSetting().CustomCurrencySymbol,
		"custom_currency_exchange_rate": operation_setting.GetGeneralSetting().CustomCurrencyExchangeRate,
		"enable_batch_update":           common.BatchUpdateEnabled,
		"enable_drawing":                common.DrawingEnabled,
		"enable_task":                   common.TaskEnabled,
		"enable_data_export":            common.DataExportEnabled,
		"data_export_default_time":      common.DataExportDefaultTime,
		"default_collapse_sidebar":      common.DefaultCollapseSidebar,
		"mj_notify_enabled":             setting.MjNotifyEnabled,
		"demo_site_enabled":             operation_setting.DemoSiteEnabled,
		"self_use_mode_enabled":         operation_setting.SelfUseModeEnabled,
		"register_enabled":              common.RegisterEnabled,
		"password_login_enabled":        common.PasswordLoginEnabled,
		"password_register_enabled":     common.PasswordRegisterEnabled,
		"default_use_auto_group":        setting.DefaultUseAutoGroup,

		"password_login_encryption_enabled": common.PasswordLoginEncryptionEnabled,

		"usd_exchange_rate": operation_setting.USDExchangeRate,
		"jpy_exchange_rate": operation_setting.JPYExchangeRate,
		"price":             operation_setting.Price,
		"stripe_unit_price": setting.StripeUnitPrice,

		// 面板启用开关
		"api_info_enabled":      cs.ApiInfoEnabled,
		"uptime_kuma_enabled":   cs.UptimeKumaEnabled,
		"announcements_enabled": cs.AnnouncementsEnabled,
		"faq_enabled":           cs.FAQEnabled,

		// 模块管理配置
		"HeaderNavModules":    common.OptionMap["HeaderNavModules"],
		"SidebarModulesAdmin": common.OptionMap["SidebarModulesAdmin"],

		// Seasonal look; the page decides from its own date whether it is on.
		"holiday_theme": common.OptionMap[holidayThemeOptionKey],

		"oidc_enabled":                  system_setting.GetOIDCSettings().Enabled,
		"oidc_client_id":                system_setting.GetOIDCSettings().ClientId,
		"oidc_authorization_endpoint":   system_setting.GetOIDCSettings().AuthorizationEndpoint,
		"oidc_display_name":             system_setting.GetOIDCSettings().GetEffectiveDisplayName(),
		"passkey_login":                 passkeySetting.Enabled,
		"passkey_display_name":          passkeySetting.RPDisplayName,
		"passkey_rp_id":                 passkeySetting.EffectiveRPID(),
		"passkey_rp_ids":                passkeySetting.RelyingPartyIDs(),
		"passkey_allow_insecure":        passkeySetting.AllowInsecureOrigin,
		"passkey_user_verification":     passkeySetting.UserVerification,
		"passkey_attachment":            passkeySetting.AttachmentPreference,
		"setup":                         constant.Setup,
		"user_agreement_enabled":        legalSetting.UserAgreement != "",
		"privacy_policy_enabled":        legalSetting.PrivacyPolicy != "",
		"refund_policy_enabled":         legalSetting.RefundPolicy != "",
		"commercial_disclosure_enabled": legalSetting.CommercialDisclosure != "",
		"checkin_enabled":               operation_setting.GetCheckinSetting().Enabled,
		"log_export_enabled":            operation_setting.GetLogSetting().UserExportEnabled,
		"log_max_range_days":            operation_setting.GetLogSetting().MaxRangeDays,
		// Whether an account made now gets a welcome gift draw, so sign-up
		// buttons can say so.
		"welcome_gift_open": operation_setting.GetWelcomeGiftSetting().OpenAt(common.GetTimestamp(), common.GetTimestamp()),
	}

	// 根据启用状态注入可选内容
	if cs.ApiInfoEnabled {
		data["api_info"] = console_setting.GetApiInfo()
	}
	if cs.AnnouncementsEnabled {
		data["announcements"] = console_setting.GetAnnouncements()
	}
	if cs.FAQEnabled {
		data["faq"] = console_setting.GetFAQ()
	}

	// Add enabled custom OAuth providers
	customProviders := oauth.GetEnabledCustomProviders()
	if len(customProviders) > 0 {
		type CustomOAuthInfo struct {
			Id                    int    `json:"id"`
			Name                  string `json:"name"`
			Slug                  string `json:"slug"`
			Icon                  string `json:"icon"`
			ClientId              string `json:"client_id"`
			AuthorizationEndpoint string `json:"authorization_endpoint"`
			Scopes                string `json:"scopes"`
		}
		providersInfo := make([]CustomOAuthInfo, 0, len(customProviders))
		for _, p := range customProviders {
			config := p.GetConfig()
			providersInfo = append(providersInfo, CustomOAuthInfo{
				Id:                    config.Id,
				Name:                  config.Name,
				Slug:                  config.Slug,
				Icon:                  config.Icon,
				ClientId:              config.ClientId,
				AuthorizationEndpoint: config.AuthorizationEndpoint,
				Scopes:                config.Scopes,
			})
		}
		data["custom_oauth_providers"] = providersInfo
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    data,
	})
	return
}

// GetPrivateStatus returns the status fields that are only useful to signed-in
// users, so the public /api/status does not expose the server version, uptime
// or the client deep-link presets to anonymous visitors.
func GetPrivateStatus(c *gin.Context) {
	common.OptionMapRWMutex.RLock()
	defer common.OptionMapRWMutex.RUnlock()
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data": gin.H{
			"version":    common.Version,
			"start_time": common.StartTime,
			"chats":      setting.Chats,
		},
	})
}

func GetNotice(c *gin.Context) {
	common.OptionMapRWMutex.RLock()
	notice := common.OptionMap["Notice"]
	common.OptionMapRWMutex.RUnlock()
	serveRevalidatedJSON(c, notice)
}

func GetAbout(c *gin.Context) {
	common.OptionMapRWMutex.RLock()
	about := common.OptionMap["About"]
	common.OptionMapRWMutex.RUnlock()
	serveRevalidatedJSON(c, about)
}

func GetUserAgreement(c *gin.Context) {
	serveRevalidatedJSON(c, system_setting.GetLegalSettings().UserAgreement)
}

func GetPrivacyPolicy(c *gin.Context) {
	serveRevalidatedJSON(c, system_setting.GetLegalSettings().PrivacyPolicy)
}

func GetRefundPolicy(c *gin.Context) {
	serveRevalidatedJSON(c, system_setting.GetLegalSettings().RefundPolicy)
}

func GetCommercialDisclosure(c *gin.Context) {
	serveRevalidatedJSON(c, system_setting.GetLegalSettings().CommercialDisclosure)
}

func GetMidjourney(c *gin.Context) {
	common.OptionMapRWMutex.RLock()
	defer common.OptionMapRWMutex.RUnlock()
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    common.OptionMap["Midjourney"],
	})
	return
}

func GetHomePageContent(c *gin.Context) {
	common.OptionMapRWMutex.RLock()
	homePageContent := common.OptionMap["HomePageContent"]
	common.OptionMapRWMutex.RUnlock()
	serveRevalidatedJSON(c, homePageContent)
}

func SendEmailVerification(c *gin.Context) {
	email, err := service.ValidateAccountEmail(c.Query("email"))
	if err != nil {
		writeSecurityOperationError(c, err)
		return
	}

	if model.IsEmailAlreadyTaken(email) {
		common.ApiErrorT(c, "Email address is already in use")
		return
	}
	code := common.GenerateVerificationCode(6)
	common.RegisterVerificationCodeWithKey(email, code, common.EmailVerificationPurpose)
	// The address may not belong to an account yet, so the mail follows the
	// request language.
	lang := i18n.StatedLang(c)
	content := service.NewBrandedEmail(lang, i18n.Translate(lang, i18n.MsgEmailVerificationTitle),
		i18n.Translate(lang, i18n.MsgEmailVerificationIntro, map[string]any{"Minutes": common.VerificationValidMinutes})).
		AddCode(code)
	// Only the sign-up form asks for the offers; binding an email to an
	// existing account sends the code alone.
	if c.Query("purpose") == "register" {
		content.AddHTML(signupEmailPromos(lang, common.GetTimestamp()))
	}
	content.AddNote(i18n.Translate(lang, i18n.MsgEmailVerificationNotYou), "", "")
	subject := i18n.Translate(lang, i18n.MsgEmailVerificationSubject, map[string]any{"SystemName": common.SystemName})
	err = common.SendEmail(subject, email, content.String())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
	})
	return
}

// passwordResetResendInterval keeps one address from being flooded with reset
// mails. It is a little shorter than the countdown on the page.
const passwordResetResendInterval = 25 * time.Second

// SendPasswordResetEmail answers the same way, and as fast, whether or not the
// address has an account: the mail goes out after the response.
func SendPasswordResetEmail(c *gin.Context) {
	email := model.NormalizeEmail(c.Query("email"))
	if err := common.Validate.Var(email, "required,email"); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	user, err := model.GetUniqueUserByEmail(email)
	switch {
	case err == nil:
		if common.VerificationCodeSentWithin(email, common.PasswordResetPurpose, passwordResetResendInterval) {
			break
		}
		code := common.GenerateVerificationCode(0)
		common.RegisterVerificationCodeWithKey(email, code, common.PasswordResetPurpose)
		link := passwordResetLink(system_setting.ServerAddress, email, code)
		lang := user.GetSetting().Language
		if lang == "" {
			lang = i18n.StatedLang(c)
		}
		subject := i18n.Translate(lang, i18n.MsgEmailPasswordResetSubject, map[string]any{"SystemName": common.SystemName})
		content := service.NewBrandedEmail(lang, i18n.Translate(lang, i18n.MsgEmailPasswordResetTitle),
			i18n.Translate(lang, i18n.MsgEmailPasswordResetIntro, map[string]any{"Minutes": common.VerificationValidMinutes})).
			AddButton(i18n.Translate(lang, i18n.MsgEmailPasswordResetButton), link).
			AddNote(i18n.Translate(lang, i18n.MsgEmailPasswordResetLinkFallback), link, link).
			AddNote(i18n.Translate(lang, i18n.MsgEmailPasswordResetNotYou), "", "").
			String()
		ctx := c.Request.Context()
		gopool.Go(func() {
			if err := common.SendEmail(subject, email, content); err != nil {
				logger.LogError(ctx, common.LogText("failed to send password reset email to %s: %s", email, err.Error()))
			}
		})
	case !errors.Is(err, model.ErrEmailNotFound):
		logger.LogWarn(c.Request.Context(), common.LogText("skip password reset email for %s: %s", email, err.Error()))
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
	})
}

type PasswordResetRequest struct {
	Email    string `json:"email"`
	Token    string `json:"token"`
	Password string `json:"password"`
}

// passwordResetLink builds the link mailed for a password reset. The query is
// encoded so an address such as a+b@gmail.com is not read back as "a b@...".
func passwordResetLink(serverAddress string, email string, code string) string {
	query := url.Values{"email": {email}, "token": {code}}
	return serverAddress + "/user/reset?" + query.Encode()
}

// ResetPassword sets the password the user typed on the page their reset link
// opened. The link works once. No session is created: the user signs in with
// the new password, so two-factor authentication still applies.
func ResetPassword(c *gin.Context) {
	var req PasswordResetRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	req.Email = model.NormalizeEmail(req.Email)
	if req.Email == "" || req.Token == "" || req.Password == "" {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	// Checked first, so a password that breaks the rules does not use up the link.
	if err := common.ValidateNewAccountPassword(req.Password); err != nil {
		common.ApiError(c, err)
		return
	}
	if !common.ConsumeCodeWithKey(req.Email, req.Token, common.PasswordResetPurpose) {
		common.ApiErrorT(c, "Password reset link is invalid or has expired")
		return
	}
	user, err := model.GetUniqueUserByEmail(req.Email)
	if err == nil {
		err = model.ResetUserPasswordByEmail(req.Email, req.Password)
		recordUserSecurityAudit(c, user.Id, "user.password_reset", map[string]any{"success": err == nil})
	}
	if err != nil {
		if errors.Is(err, model.ErrEmailNotFound) || errors.Is(err, model.ErrEmailAmbiguous) {
			common.ApiErrorT(c, "Password reset link is invalid or has expired")
			return
		}
		common.ApiError(c, err)
		return
	}
	lang := user.GetSetting().Language
	if lang == "" {
		lang = i18n.StatedLang(c)
	}
	ctx := c.Request.Context()
	gopool.Go(func() {
		if err := service.SendPasswordResetNotice(req.Email, lang); err != nil {
			logger.LogError(ctx, common.LogText("failed to send password reset notice to %s: %s", req.Email, err.Error()))
		}
	})
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
	})
}
