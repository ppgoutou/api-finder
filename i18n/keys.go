package i18n

// Message keys of i18n/locales/*.yaml, for text the backend translates itself:
// errors returned to AI clients, emails and notifications. Web console messages
// are not listed here; the web console translates them (see common.Message).

// Errors returned to AI clients
const (
	MsgDatabaseError          = "common.database_error"
	MsgAuthUserBanned         = "auth.user_banned"
	MsgTokenGetInfoFailed     = "token.get_info_failed"
	MsgTokenInvalid           = "token.invalid"
	MsgTokenNotProvided       = "token.not_provided"
	MsgTokenStatusUnavailable = "token.status_unavailable"

	MsgAuthClientIPUnresolved     = "auth.client_ip_unresolved"
	MsgAuthTokenIPNotAllowed      = "auth.token_ip_not_allowed"
	MsgAuthTokenGroupForbidden    = "auth.token_group_forbidden"
	MsgAuthTokenGroupDeprecated   = "auth.token_group_deprecated"
	MsgAuthChannelSelectForbidden = "auth.channel_select_forbidden"

	MsgRateLimitReached      = "rate_limit.reached"
	MsgRateLimitTotalReached = "rate_limit.total_reached"

	MsgDistributorInvalidRequest               = "distributor.invalid_request"
	MsgDistributorInvalidChannelId             = "distributor.invalid_channel_id"
	MsgDistributorChannelDisabled              = "distributor.channel_disabled"
	MsgDistributorTokenNoModelAccess           = "distributor.token_no_model_access"
	MsgDistributorTokenModelForbidden          = "distributor.token_model_forbidden"
	MsgDistributorModelNameRequired            = "distributor.model_name_required"
	MsgDistributorModelUnavailable             = "distributor.model_unavailable"
	MsgDistributorModelNotOffered              = "distributor.model_not_offered"
	MsgDistributorModelVideoEndpoint           = "distributor.model_video_endpoint"
	MsgDistributorModelImageEndpoint           = "distributor.model_image_endpoint"
	MsgDistributorModelUnavailableReason       = "distributor.model_unavailable_reason"
	MsgDistributorRouteMarginUnavailable       = "distributor.route_margin_unavailable"
	MsgRouteMarginAlert                        = "route_margin.alert"
	MsgVideoCardLossAlert                      = "video_card.loss_alert"
	MsgVideoCardLossStopped                    = "video_card.loss_stopped"
	MsgPartnerPriceRaised                      = "partner_price.raised"
	MsgDistributorInvalidPlayground            = "distributor.invalid_playground_request"
	MsgDistributorGroupAccessDenied            = "distributor.group_access_denied"
	MsgDistributorGetChannelFailed             = "distributor.get_channel_failed"
	MsgDistributorNoAvailableChannel           = "distributor.no_available_channel"
	MsgDistributorNoAvailableChannelTaskPlugin = "distributor.no_available_channel_task_plugin"
	MsgDistributorInvalidMidjourney            = "distributor.invalid_midjourney_request"
	MsgDistributorInvalidParseModel            = "distributor.invalid_request_parse_model"

	MsgQuotaUserInsufficient             = "quota.user_insufficient"
	MsgQuotaPreConsumeInsufficient       = "quota.pre_consume_insufficient"
	MsgQuotaSubscriptionInsufficient     = "quota.subscription_insufficient"
	MsgRelayModelPriceNotConfigured      = "relay.model_price_not_configured"
	MsgRelayModelPriceNotConfiguredAdmin = "relay.model_price_not_configured_admin"
	MsgRelayTaskChannelDisabled          = "relay.task_channel_disabled"
	MsgRelayGroupSaturated               = "relay.group_saturated"
	MsgRelayGroupUpstreamSaturated       = "relay.group_upstream_saturated"
	MsgRelayRetryGetChannelFailed        = "relay.retry_get_channel_failed"
	MsgRelayRetryNoAvailableChannel      = "relay.retry_no_available_channel"
	MsgRelayAccessTokenUnsupported       = "relay.access_token_unsupported"
)

// Emails and the name of the token created at registration, in the
// recipient's language
const (
	MsgUserDefaultTokenName = "user.default_token_name"

	MsgEmailVerificationSubject   = "email.verification.subject"
	MsgEmailVerificationTitle     = "email.verification.title"
	MsgEmailVerificationIntro     = "email.verification.intro"
	MsgEmailVerificationNotYou    = "email.verification.not_you"
	MsgEmailPromoTitle            = "email.promo.title"
	MsgEmailPromoGiftBoth         = "email.promo.gift_both"
	MsgEmailPromoGiftCredit       = "email.promo.gift_credit"
	MsgEmailPromoGiftVip          = "email.promo.gift_vip"
	MsgEmailPromoGiftCards        = "email.promo.gift_cards"
	MsgEmailPromoTopupBonus       = "email.promo.topup_bonus"
	MsgEmailPromoTopupBonusCapped = "email.promo.topup_bonus_capped"
	MsgEmailPromoUSDT             = "email.promo.usdt"
	MsgEmailPromoUSDTTier         = "email.promo.usdt_tier"
	MsgEmailPromoSeparator        = "email.promo.separator"
	MsgEmailPromoLink             = "email.promo.link"

	MsgEmailPasswordResetSubject      = "email.password_reset.subject"
	MsgEmailPasswordResetTitle        = "email.password_reset.title"
	MsgEmailPasswordResetIntro        = "email.password_reset.intro"
	MsgEmailPasswordResetButton       = "email.password_reset.button"
	MsgEmailPasswordResetLinkFallback = "email.password_reset.link_fallback"
	MsgEmailPasswordResetNotYou       = "email.password_reset.not_you"
	MsgEmailPasswordChangedSubject    = "email.password_changed.subject"
	MsgEmailPasswordChangedTitle      = "email.password_changed.title"
	MsgEmailPasswordChangedIntro      = "email.password_changed.intro"
	MsgEmailPasswordChangedButton     = "email.password_changed.button"
	MsgEmailPasswordChangedNotYou     = "email.password_changed.not_you"
	MsgEmailPasswordChangedReset      = "email.password_changed.reset"
	MsgEmailFooter                    = "email.footer"
	MsgEmailFooterSupport             = "email.footer_support"

	MsgEmailQuotaLowSubject             = "email.quota_low.subject"
	MsgEmailQuotaLowIntro               = "email.quota_low.intro"
	MsgEmailQuotaLowButton              = "email.quota_low.button"
	MsgEmailQuotaLowThreshold           = "email.quota_low.threshold"
	MsgEmailQuotaLowThresholdLink       = "email.quota_low.threshold_link"
	MsgEmailSubscriptionQuotaLowSubject = "email.subscription_quota_low.subject"
	MsgEmailSubscriptionQuotaLowIntro   = "email.subscription_quota_low.intro"
)

// Low-quota notices, in the recipient's saved language
const (
	MsgNotifyQuotaLowTitle             = "notify.quota_low_title"
	MsgNotifySubscriptionQuotaLowTitle = "notify.subscription_quota_low_title"
	MsgNotifyQuotaLowBark              = "notify.quota_low_bark"
	MsgNotifyQuotaLowGotify            = "notify.quota_low_gotify"
	MsgNotifyQuotaLowEmail             = "notify.quota_low_email"
)

// Upstream balance alerts sent to the Feishu bot, always in zh-CN
const (
	MsgBalanceAlertLow         = "balance_alert.low"
	MsgBalanceAlertLinePaused  = "balance_alert.line_paused"
	MsgBalanceAlertLineResumed = "balance_alert.line_resumed"
	MsgBalanceAlertRecovered   = "balance_alert.recovered"
	MsgBalanceAlertCheckFailed = "balance_alert.check_failed"
	MsgBalanceAlertTest        = "balance_alert.test"
	MsgBalanceAlertReportLine  = "balance_alert.report_line"

	MsgBalanceAlertRunwayHours   = "balance_alert.runway_hours"
	MsgBalanceAlertRunwayIdle    = "balance_alert.runway_idle"
	MsgBalanceAlertRunwayUnknown = "balance_alert.runway_unknown"
)

// Line every Feishu bot message ends with
const MsgFeishuSentAt = "feishu.sent_at"

// Supplier cost rise notice: serving lines that cost more, sale price untouched.
const (
	MsgUpstreamCostRise     = "upstream_cost.rise"
	MsgUpstreamCostRiseLine = "upstream_cost.rise_line"
	// MsgUpstreamCostRiseLineCards is the line of a model sold for video cards.
	MsgUpstreamCostRiseLineCards = "upstream_cost.rise_line_cards"
)

// Supplier gone notice: serving lines whose model the supplier's list dropped.
const (
	MsgUpstreamGone           = "upstream_gone.notice"
	MsgUpstreamGoneBackupLine = "upstream_gone.backup_line"
	MsgUpstreamGoneOnlyLine   = "upstream_gone.only_line"
	// A video card model, which the check handles by itself.
	MsgUpstreamGoneCardPaused      = "upstream_gone.card_paused"
	MsgUpstreamGoneCardUnavailable = "upstream_gone.card_unavailable"
	// Gone lines that all still have a backup: a line of the run digest.
	MsgUpstreamGoneDigest = "upstream_gone.digest"
)

// Prompt limit notes of the run digest.
const (
	MsgPromptLimitChanged = "prompt_limit.changed"
	MsgPromptLimitRaised  = "prompt_limit.raised"
	MsgPromptLimitRefused = "prompt_limit.refused"
)

// Payment notices sent to the balance alert's Feishu bot, always in zh-CN
const (
	MsgPaymentNotice        = "payment_notice.received"
	MsgPaymentNoticeDays    = "payment_notice.days"
	MsgPaymentNoticeUnknown = "payment_notice.unknown"
)

// Task error alerts sent to the balance alert's Feishu bot, always in zh-CN.
// Their level, category and source labels are task_error_alert.level.<severity>,
// task_error_alert.category.<category> and task_error_alert.source.<source>.
const (
	MsgTaskErrorAlertSingle     = "task_error_alert.single"
	MsgTaskErrorAlertBatchCount = "task_error_alert.batch_count"
	MsgTaskErrorAlertMerged     = "task_error_alert.merged"
	// Model breaker notices: a model paused or served again.
	MsgModelBreakerPaused                  = "model_breaker.paused"
	MsgModelBreakerChannelPaused           = "model_breaker.channel_paused"
	MsgModelBreakerPausedGeneration        = "model_breaker.paused_generation"
	MsgModelBreakerChannelPausedGeneration = "model_breaker.channel_paused_generation"
	MsgModelBreakerRecovered               = "model_breaker.recovered"
	MsgModelBreakerChannelRecovered        = "model_breaker.channel_recovered"
	MsgModelBreakerTakedownHint            = "model_breaker.takedown_hint"
	MsgTaskSubmitGuardAlert                = "task_submit_guard.alert"
	MsgTaskSubmitGuardActionEnforce        = "task_submit_guard.action_enforce"
	MsgTaskSubmitGuardActionObserve        = "task_submit_guard.action_observe"
	MsgTaskSubmitGuardPrevious             = "task_submit_guard.previous"
	// Refund watch: refunds the gateway decided on its own. A line's cause
	// label is task_refund_watch.cause.<cause>.
	MsgTaskRefundWatchRefunded              = "task_refund_watch.refunded"
	MsgTaskRefundWatchRefundedLine          = "task_refund_watch.refunded_line"
	MsgTaskRefundWatchRefundedLineNoID      = "task_refund_watch.refunded_line_no_id"
	MsgTaskRefundWatchFindings              = "task_refund_watch.findings"
	MsgTaskRefundWatchUpstreamSucceeded     = "task_refund_watch.upstream_succeeded"
	MsgTaskRefundWatchUpstreamRunning       = "task_refund_watch.upstream_running"
	MsgTaskRefundWatchUpstreamUnreachable   = "task_refund_watch.upstream_unreachable"
	MsgTaskRefundWatchMore                  = "task_refund_watch.more"
	MsgTaskRefundWatchCauseTimeout          = "task_refund_watch.cause.timeout"
	MsgTaskRefundWatchCausePollFailed       = "task_refund_watch.cause.poll_failed"
	MsgTaskRefundWatchCauseNotFound         = "task_refund_watch.cause.upstream_not_found"
	MsgTaskRefundWatchCauseNoChannel        = "task_refund_watch.cause.no_channel"
	MsgTaskRefundWatchCauseNoUpstreamID     = "task_refund_watch.cause.no_upstream_id"
	MsgTaskRefundWatchCauseSubmitUnfinished = "task_refund_watch.cause.submit_unfinished"
	MsgTaskErrorAlertLevelCritical          = "task_error_alert.level.critical"
	MsgTaskErrorAlertLevelUpstream          = "task_error_alert.level.upstream"
	MsgTaskErrorAlertSourceTask             = "task_error_alert.source.task"
	MsgTaskErrorAlertSourceRequest          = "task_error_alert.source.request"
	MsgTaskErrorAlertCategoryUpstreamWallet = "task_error_alert.category.upstream_wallet"
	MsgTaskErrorAlertCategoryUpstreamAuth   = "task_error_alert.category.upstream_auth"
	MsgTaskErrorAlertCategorySettlement     = "task_error_alert.category.settlement"
	MsgTaskErrorAlertCategoryInternal       = "task_error_alert.category.internal"
	MsgTaskErrorAlertCategoryNoLine         = "task_error_alert.category.no_line"
	MsgTaskErrorAlertCategoryUnavailable    = "task_error_alert.category.unavailable"
	MsgTaskErrorAlertCategoryTimeout        = "task_error_alert.category.timeout"
	MsgTaskErrorAlertCategoryGeneration     = "task_error_alert.category.generation"
	MsgTaskErrorAlertCategoryBalance        = "task_error_alert.category.balance"
	MsgTaskErrorAlertCategoryParameter      = "task_error_alert.category.parameter"
	MsgTaskErrorAlertCategoryMaterial       = "task_error_alert.category.material"
	MsgTaskErrorAlertCategoryModeration     = "task_error_alert.category.moderation"
	MsgTaskErrorAlertCategoryCancelled      = "task_error_alert.category.cancelled"
	MsgTaskErrorAlertCategoryUnrecognized   = "task_error_alert.category.unrecognized"
	// What to do about an error sent at once, by its category.
	MsgTaskErrorAlertActionUpstreamWallet = "task_error_alert.action.upstream_wallet"
	MsgTaskErrorAlertActionUpstreamAuth   = "task_error_alert.action.upstream_auth"
	MsgTaskErrorAlertActionSettlement     = "task_error_alert.action.settlement"
	MsgTaskErrorAlertActionInternal       = "task_error_alert.action.internal"
	MsgTaskErrorAlertActionNoLine         = "task_error_alert.action.no_line"
	MsgTaskErrorAlertActionUnrecognized   = "task_error_alert.action.unrecognized"
)

// Run digest sent to the balance alert's Feishu bot every few hours, always
// in zh-CN: what was handled without anyone.
const (
	MsgFeishuDigestTitle    = "feishu_digest.title"
	MsgFeishuDigestTasks    = "feishu_digest.tasks"
	MsgFeishuDigestBalances = "feishu_digest.balances"
	MsgFeishuDigestAuto     = "feishu_digest.auto"
	MsgFeishuDigestUpstream = "feishu_digest.upstream"
	MsgFeishuDigestCustomer = "feishu_digest.customer"
)

// Channel notices sent to the root user and model update watchers
const (
	MsgChannelNotifyDisabledSubject = "channel.notify_disabled_subject"
	MsgChannelNotifyDisabledContent = "channel.notify_disabled_content"
	MsgChannelNotifyEnabledSubject  = "channel.notify_enabled_subject"
	MsgChannelNotifyEnabledContent  = "channel.notify_enabled_content"
	MsgChannelTestCompletedSubject  = "channel.test_completed_subject"
	MsgChannelTestCompletedContent  = "channel.test_completed_content"
	MsgChannelResponseTimeExceeded  = "channel.response_time_exceeded"

	MsgChannelUpstreamUpdateNotifySubject   = "channel.upstream_update_notify_subject"
	MsgChannelUpstreamUpdateSummary         = "channel.upstream_update_summary"
	MsgChannelUpstreamUpdateChangedChannels = "channel.upstream_update_changed_channels"
	MsgChannelUpstreamUpdateMoreChannels    = "channel.upstream_update_more_channels"
	MsgChannelUpstreamUpdateAddedModels     = "channel.upstream_update_added_models"
	MsgChannelUpstreamUpdateRemovedModels   = "channel.upstream_update_removed_models"
	MsgChannelUpstreamUpdateFailedChannels  = "channel.upstream_update_failed_channels"
	MsgChannelUpstreamUpdateMoreOmitted     = "channel.upstream_update_more_omitted"
)
