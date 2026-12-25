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
import { SettingsPage } from '../components/settings-page'
import type { BillingSettings } from '../types'
import {
  BILLING_DEFAULT_SECTION,
  getBillingSectionContent,
} from './section-registry.tsx'

const defaultBillingSettings: BillingSettings = {
  QuotaForNewUser: 0,
  QuotaForInviter: 0,
  QuotaForInvitee: 0,
  AffRebatePercent: 0,
  AffRebateHoldDays: 7,
  AffRebateWindowDays: 0,
  AffRebateLaterPercent: 0,
  AffWithdrawEnabled: false,
  AffWithdrawMinQuota: 0,
  AffPromoEndsAt: 0,
  AffPromoName: '',
  TopUpLink: '',
  'code_shop_setting.items': '[]',
  'quota_setting.enable_free_model_pre_consume': true,
  'quota_setting.trust_quota_usd': 10,
  'quota_setting.pre_consume_multiplier': 1,
  QuotaPerUnit: 500000,
  USDExchangeRate: 7,
  JPYExchangeRate: 160,
  'general_setting.quota_display_type': 'USD',
  'general_setting.custom_currency_symbol': '¤',
  'general_setting.custom_currency_exchange_rate': 1,
  DisplayInCurrencyEnabled: true,
  DisplayTokenStatEnabled: true,
  ModelPrice: '',
  ModelRatio: '',
  CacheRatio: '',
  CreateCacheRatio: '',
  CompletionRatio: '',
  ImageRatio: '',
  AudioRatio: '',
  AudioCompletionRatio: '',
  ExposeRatioEnabled: false,
  'billing_setting.billing_mode': '{}',
  'billing_setting.billing_expr': '{}',
  'billing_setting.plugin_billing_expr': '{}',
  'tool_price_setting.prices': '{}',
  TopupGroupRatio: '',
  GroupRatio: '',
  UserUsableGroups: '',
  GroupGroupRatio: '',
  AutoGroups: '',
  MaxTokenAutoGroups: 5,
  DefaultUseAutoGroup: false,
  'group_ratio_setting.group_special_usable_group': '{}',
  PayAddress: '',
  EpayId: '',
  EpayKey: '',
  Price: 7.3,
  MinTopUp: 1,
  CustomCallbackAddress: '',
  PayMethods: '',
  'payment_setting.amount_options': '',
  'payment_setting.amount_discount': '',
  'payment_setting.compliance_confirmed': false,
  'payment_setting.compliance_terms_version': '',
  'payment_setting.compliance_confirmed_at': 0,
  'payment_setting.compliance_confirmed_by': 0,
  'payment_setting.compliance_confirmed_ip': '',
  StripeEnabled: true,
  StripePaused: false,
  StripeApiSecret: '',
  StripeWebhookSecret: '',
  StripePriceId: '',
  StripeUnitPrice: 8.0,
  StripePromotionCodesEnabled: false,
  USDTEnabled: false,
  USDTPaused: false,
  USDTGatewayAddress: '',
  USDTClientId: '',
  USDTApiSecret: '',
  USDTWebhookSecret: '',
  USDTEnvironment: '',
  USDTContractAddress: '',
  USDTBonusTiers: '',
  USDTBonusEndsAt: 0,
  CreemApiKey: '',
  CreemWebhookSecret: '',
  CreemTestMode: false,
  CreemProducts: '[]',
  WaffoEnabled: false,
  WaffoApiKey: '',
  WaffoPrivateKey: '',
  WaffoPublicCert: '',
  WaffoSandboxPublicCert: '',
  WaffoSandboxApiKey: '',
  WaffoSandboxPrivateKey: '',
  WaffoSandbox: false,
  WaffoMerchantId: '',
  WaffoCurrency: 'USD',
  WaffoUnitPrice: 1,
  WaffoNotifyUrl: '',
  WaffoReturnUrl: '',
  WaffoPayMethods: '[]',
  WaffoPancakeMerchantID: '',
  WaffoPancakePrivateKey: '',
  WaffoPancakeReturnURL: '',
  WaffoPancakeStoreID: '',
  WaffoPancakeProductID: '',
  'checkin_setting.enabled': false,
  'checkin_setting.min_quota': 1000,
  'checkin_setting.max_quota': 10000,
  'membership_setting.enabled': true,
  'membership_setting.base_group': 'default',
  'membership_setting.vip_group': 'vip',
  'membership_setting.extra_group_pairs': '',
  'membership_setting.total_topup_usd': 1000,
  'membership_setting.single_topup_usd': 500,
  'membership_setting.downgrade_on_reversal': true,
  'membership_setting.vip_support_telegram': '',
  'membership_setting.standard_concurrency': 10,
  'membership_setting.vip_concurrency': 100,
  'membership_setting.partner_groups': '',
  'welcome_gift_setting.enabled': false,
  'welcome_gift_setting.start_time': 0,
  'welcome_gift_setting.end_time': 0,
  'welcome_gift_setting.prizes':
    '[{"kind":"vip","vip_days":1,"percent":15},{"kind":"vip","vip_days":7,"percent":5},{"kind":"credit","credit_cny":10,"percent":80}]',
  'welcome_gift_setting.credit_email_domains':
    'gmail.com,googlemail.com,qq.com,foxmail.com,163.com,126.com,yeah.net,sina.com,outlook.com,hotmail.com,live.com,msn.com,icloud.com,me.com,yahoo.com',
  'welcome_gift_setting.credit_ip_days': 30,
  'welcome_gift_setting.credit_daily_cny': 200,
  'welcome_gift_setting.card_daily_limit': 100,
  'welcome_gift_setting.credit_valid_days': 7,
  'welcome_gift_setting.card_valid_days': 30,
  'new_user_topup_bonus_setting.enabled': false,
  'new_user_topup_bonus_setting.window_hours': 24,
  'new_user_topup_bonus_setting.percent': 20,
  'new_user_topup_bonus_setting.max_bonus_usd': 10,
  'new_user_topup_bonus_setting.exclusive_with_aff_rebate': false,
}

export function BillingSettings() {
  return (
    <SettingsPage
      routePath='/_authenticated/system-settings/billing/$section'
      defaultSettings={defaultBillingSettings}
      defaultSection={BILLING_DEFAULT_SECTION}
      getSectionContent={getBillingSectionContent}
    />
  )
}
