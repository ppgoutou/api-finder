/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { parseCurrencyDisplayType } from '@/lib/currency'

import { AffiliateWithdrawalsSection } from '../general/affiliate-withdrawals-section'
import { CheckinSettingsSection } from '../general/checkin-settings-section'
import { MembershipSettingsSection } from '../general/membership-settings-section'
import { NewUserBonusSettingsSection } from '../general/new-user-bonus-settings-section'
import { PricingSection } from '../general/pricing-section'
import { QuotaSettingsSection } from '../general/quota-settings-section'
import { WelcomeGiftSettingsSection } from '../general/welcome-gift-settings-section'
import { PaymentSettingsSection } from '../integrations/payment-settings-section'
import { RatioSettingsCard } from '../models/ratio-settings-card'
import type { BillingSettings } from '../types'
import { createSectionRegistry } from '../utils/section-registry'
import { VideoCardSettingsSection } from './video-card-settings-section'

const getModelDefaults = (settings: BillingSettings) => ({
  ModelPrice: settings.ModelPrice,
  ModelRatio: settings.ModelRatio,
  CacheRatio: settings.CacheRatio,
  CreateCacheRatio: settings.CreateCacheRatio,
  CompletionRatio: settings.CompletionRatio,
  ImageRatio: settings.ImageRatio,
  AudioRatio: settings.AudioRatio,
  AudioCompletionRatio: settings.AudioCompletionRatio,
  ExposeRatioEnabled: settings.ExposeRatioEnabled,
  BillingMode: settings['billing_setting.billing_mode'],
  BillingExpr: settings['billing_setting.billing_expr'],
  PluginBillingExpr: settings['billing_setting.plugin_billing_expr'],
})

const getGroupDefaults = (settings: BillingSettings) => ({
  TopupGroupRatio: settings.TopupGroupRatio,
  GroupRatio: settings.GroupRatio,
  UserUsableGroups: settings.UserUsableGroups,
  GroupGroupRatio: settings.GroupGroupRatio,
  AutoGroups: settings.AutoGroups,
  MaxTokenAutoGroups: settings.MaxTokenAutoGroups,
  DefaultUseAutoGroup: settings.DefaultUseAutoGroup,
  GroupSpecialUsableGroup:
    settings['group_ratio_setting.group_special_usable_group'],
})

const BILLING_SECTIONS = [
  {
    id: 'quota',
    titleKey: 'Quota Settings',
    build: (settings: BillingSettings) => (
      <QuotaSettingsSection
        defaultValues={{
          QuotaForNewUser: settings.QuotaForNewUser,
          QuotaForInviter: settings.QuotaForInviter,
          QuotaForInvitee: settings.QuotaForInvitee,
          AffRebatePercent: settings.AffRebatePercent,
          AffRebateHoldDays: settings.AffRebateHoldDays,
          AffRebateWindowDays: settings.AffRebateWindowDays,
          AffRebateLaterPercent: settings.AffRebateLaterPercent,
          AffWithdrawEnabled: settings.AffWithdrawEnabled,
          AffWithdrawMinQuota: settings.AffWithdrawMinQuota,
          AffPromoEndsAt: settings.AffPromoEndsAt,
          AffPromoName: settings.AffPromoName,
          TopUpLink: settings.TopUpLink,
          quota_setting: {
            trust_quota_usd: settings['quota_setting.trust_quota_usd'],
            pre_consume_multiplier:
              settings['quota_setting.pre_consume_multiplier'],
            enable_free_model_pre_consume:
              settings['quota_setting.enable_free_model_pre_consume'],
          },
        }}
        complianceConfirmed={
          (settings['payment_setting.compliance_confirmed'] ?? false) &&
          settings['payment_setting.compliance_terms_version'] === 'v1'
        }
      />
    ),
  },
  {
    id: 'affiliate-withdrawals',
    titleKey: 'Cash withdrawals',
    build: () => <AffiliateWithdrawalsSection />,
  },
  {
    id: 'video-cards',
    titleKey: 'Video cards',
    build: () => <VideoCardSettingsSection />,
  },
  {
    id: 'currency',
    titleKey: 'Currency & Display',
    build: (settings: BillingSettings) => (
      <PricingSection
        defaultValues={{
          QuotaPerUnit: settings.QuotaPerUnit,
          USDExchangeRate: settings.USDExchangeRate,
          JPYExchangeRate: settings.JPYExchangeRate,
          DisplayInCurrencyEnabled: settings.DisplayInCurrencyEnabled,
          DisplayTokenStatEnabled: settings.DisplayTokenStatEnabled,
          general_setting: {
            quota_display_type: parseCurrencyDisplayType(
              settings['general_setting.quota_display_type']
            ),
            custom_currency_symbol:
              settings['general_setting.custom_currency_symbol'] ?? '¤',
            custom_currency_exchange_rate:
              settings['general_setting.custom_currency_exchange_rate'] ?? 1,
          },
        }}
      />
    ),
  },
  {
    id: 'model-pricing',
    titleKey: 'Model Pricing',
    build: (settings: BillingSettings) => (
      <RatioSettingsCard
        titleKey='Model Pricing'
        modelDefaults={getModelDefaults(settings)}
        groupDefaults={getGroupDefaults(settings)}
        toolPricesDefault={settings['tool_price_setting.prices']}
        visibleTabs={['models', 'unset-models', 'tool-prices', 'upstream-sync']}
      />
    ),
  },
  {
    id: 'group-pricing',
    titleKey: 'Group Pricing',
    build: (settings: BillingSettings) => (
      <RatioSettingsCard
        titleKey='Group Pricing'
        modelDefaults={getModelDefaults(settings)}
        groupDefaults={getGroupDefaults(settings)}
        toolPricesDefault={settings['tool_price_setting.prices']}
        visibleTabs={['groups']}
      />
    ),
  },
  {
    id: 'payment',
    titleKey: 'Payment Gateway',
    build: (settings: BillingSettings) => (
      <PaymentSettingsSection
        defaultValues={{
          PayAddress: settings.PayAddress,
          EpayId: settings.EpayId,
          EpayKey: settings.EpayKey,
          Price: settings.Price,
          MinTopUp: settings.MinTopUp,
          CustomCallbackAddress: settings.CustomCallbackAddress,
          PayMethods: settings.PayMethods,
          AmountOptions: settings['payment_setting.amount_options'],
          AmountDiscount: settings['payment_setting.amount_discount'],
          StripeEnabled: settings.StripeEnabled ?? true,
          StripePaused: settings.StripePaused ?? false,
          StripeApiSecret: settings.StripeApiSecret,
          StripeWebhookSecret: settings.StripeWebhookSecret,
          StripePriceId: settings.StripePriceId,
          StripeUnitPrice: settings.StripeUnitPrice,
          StripePromotionCodesEnabled: settings.StripePromotionCodesEnabled,
          CreemApiKey: settings.CreemApiKey,
          CreemWebhookSecret: settings.CreemWebhookSecret,
          CreemTestMode: settings.CreemTestMode,
          CreemProducts: settings.CreemProducts,
        }}
        waffoDefaultValues={{
          WaffoEnabled: settings.WaffoEnabled ?? false,
          WaffoApiKey: settings.WaffoApiKey ?? '',
          WaffoPrivateKey: settings.WaffoPrivateKey ?? '',
          WaffoPublicCert: settings.WaffoPublicCert ?? '',
          WaffoSandboxPublicCert: settings.WaffoSandboxPublicCert ?? '',
          WaffoSandboxApiKey: settings.WaffoSandboxApiKey ?? '',
          WaffoSandboxPrivateKey: settings.WaffoSandboxPrivateKey ?? '',
          WaffoSandbox: settings.WaffoSandbox ?? false,
          WaffoMerchantId: settings.WaffoMerchantId ?? '',
          WaffoCurrency: settings.WaffoCurrency ?? 'USD',
          WaffoUnitPrice: settings.WaffoUnitPrice ?? 1,
          WaffoNotifyUrl: settings.WaffoNotifyUrl ?? '',
          WaffoReturnUrl: settings.WaffoReturnUrl ?? '',
          WaffoPayMethods: settings.WaffoPayMethods ?? '[]',
        }}
        waffoPancakeDefaultValues={{
          WaffoPancakeMerchantID: settings.WaffoPancakeMerchantID ?? '',
          WaffoPancakePrivateKey: settings.WaffoPancakePrivateKey ?? '',
          WaffoPancakeReturnURL: settings.WaffoPancakeReturnURL ?? '',
        }}
        usdtDefaultValues={{
          USDTEnabled: settings.USDTEnabled ?? false,
          USDTPaused: settings.USDTPaused ?? false,
          USDTGatewayAddress: settings.USDTGatewayAddress ?? '',
          USDTClientId: settings.USDTClientId ?? '',
          USDTApiSecret: settings.USDTApiSecret ?? '',
          USDTWebhookSecret: settings.USDTWebhookSecret ?? '',
          USDTEnvironment: settings.USDTEnvironment ?? '',
          USDTContractAddress: settings.USDTContractAddress ?? '',
          USDTBonusTiers: settings.USDTBonusTiers ?? '',
          USDTBonusEndsAt: Number(settings.USDTBonusEndsAt) || 0,
        }}
        waffoPancakeProvisionedStoreID={settings.WaffoPancakeStoreID ?? ''}
        waffoPancakeProvisionedProductID={settings.WaffoPancakeProductID ?? ''}
        complianceDefaults={{
          confirmed: settings['payment_setting.compliance_confirmed'] ?? false,
          termsVersion:
            settings['payment_setting.compliance_terms_version'] ?? '',
          confirmedAt: settings['payment_setting.compliance_confirmed_at'] ?? 0,
          confirmedBy: settings['payment_setting.compliance_confirmed_by'] ?? 0,
        }}
      />
    ),
  },
  {
    id: 'membership',
    titleKey: 'VIP Membership',
    build: (settings: BillingSettings) => (
      <MembershipSettingsSection
        defaultValues={{
          enabled: settings['membership_setting.enabled'],
          baseGroup: settings['membership_setting.base_group'],
          vipGroup: settings['membership_setting.vip_group'],
          extraGroupPairs: settings['membership_setting.extra_group_pairs'],
          totalTopUpUsd: settings['membership_setting.total_topup_usd'],
          singleTopUpUsd: settings['membership_setting.single_topup_usd'],
          downgradeOnReversal:
            settings['membership_setting.downgrade_on_reversal'],
          vipSupportTelegram:
            settings['membership_setting.vip_support_telegram'],
          standardConcurrency:
            settings['membership_setting.standard_concurrency'],
          vipConcurrency: settings['membership_setting.vip_concurrency'],
          partnerGroups: settings['membership_setting.partner_groups'] ?? '',
        }}
      />
    ),
  },
  {
    id: 'welcome-gift',
    titleKey: 'Welcome gift',
    build: (settings: BillingSettings) => (
      <WelcomeGiftSettingsSection
        defaultValues={{
          enabled: settings['welcome_gift_setting.enabled'],
          startTime: settings['welcome_gift_setting.start_time'],
          endTime: settings['welcome_gift_setting.end_time'],
          prizes: settings['welcome_gift_setting.prizes'],
          creditEmailDomains:
            settings['welcome_gift_setting.credit_email_domains'],
          creditIPDays: settings['welcome_gift_setting.credit_ip_days'],
          creditDailyCNY: settings['welcome_gift_setting.credit_daily_cny'],
        }}
      />
    ),
  },
  {
    id: 'new-user-bonus',
    titleKey: 'New-user top-up bonus',
    build: (settings: BillingSettings) => (
      <NewUserBonusSettingsSection
        defaultValues={{
          enabled: settings['new_user_topup_bonus_setting.enabled'],
          windowHours: settings['new_user_topup_bonus_setting.window_hours'],
          percent: settings['new_user_topup_bonus_setting.percent'],
          maxBonusUSD: settings['new_user_topup_bonus_setting.max_bonus_usd'],
          exclusiveWithAffRebate:
            settings['new_user_topup_bonus_setting.exclusive_with_aff_rebate'],
        }}
      />
    ),
  },
  {
    id: 'checkin',
    titleKey: 'Check-in Rewards',
    build: (settings: BillingSettings) => (
      <CheckinSettingsSection
        defaultValues={{
          enabled: settings['checkin_setting.enabled'],
          minQuota: settings['checkin_setting.min_quota'],
          maxQuota: settings['checkin_setting.max_quota'],
        }}
      />
    ),
  },
] as const

export type BillingSectionId = (typeof BILLING_SECTIONS)[number]['id']

const billingRegistry = createSectionRegistry<
  BillingSectionId,
  BillingSettings
>({
  sections: BILLING_SECTIONS,
  defaultSection: 'quota',
  basePath: '/system-settings/billing',
  urlStyle: 'path',
})

export const BILLING_SECTION_IDS = billingRegistry.sectionIds
export const BILLING_DEFAULT_SECTION = billingRegistry.defaultSection
export const getBillingSectionNavItems = billingRegistry.getSectionNavItems
export const getBillingSectionContent = billingRegistry.getSectionContent
export const getBillingSectionMeta = billingRegistry.getSectionMeta
