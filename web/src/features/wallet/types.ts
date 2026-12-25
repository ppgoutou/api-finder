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
// ============================================================================
// Wallet Type Definitions
// ============================================================================

/**
 * Generic API response
 */
export interface ApiResponse<T = unknown> {
  success?: boolean
  message?: string
  data?: T
}

/**
 * Standard API response types
 */
export type TopupInfoResponse = ApiResponse<TopupInfo>

/** The unexpired test credit a balance still holds. */
export interface TestCreditInfo {
  quota: number
  /** When the first of it expires, in seconds; 0 when there is none. */
  expires_at: number
}
export type TestCreditResponse = ApiResponse<TestCreditInfo>
export type RedemptionResponse = ApiResponse<number> & {
  /** Set, with data 0, when the code brought video cards instead of balance. */
  video_cards?: number
  /** What those cards cost, in quota. */
  paid_quota?: number
}
export type AmountResponse = ApiResponse<string>
export type USDTAmountResponse = AmountResponse & {
  /** The order paying now would open, while the gateway keeps it locked */
  active_order?: { expires_at: number }
}
export type PaymentResponse = ApiResponse<Record<string, unknown>> & {
  url?: string
}
export type StripePaymentResponse = ApiResponse<{ pay_link: string }>
export type USDTPaymentResponse = ApiResponse<{
  pay_link: string
  reused: boolean
}>
export type AffiliateCodeResponse = ApiResponse<string>
export type AffiliateTransferResponse = ApiResponse
export type AffiliateInviteesResponse = ApiResponse<AffiliateInviteesPage>
export type AffiliateRebatesResponse = ApiResponse<AffiliateRebatesPage>
export type AffiliateSummaryResponse = ApiResponse<AffiliateSummary>
export type AffiliateProgramResponse = ApiResponse<AffiliateProgram>
export type AffiliateWithdrawalsResponse = ApiResponse<AffiliateWithdrawalsPage>
export type AffiliateWithdrawalResponse = ApiResponse<AffiliateWithdrawal>
export type CreemPaymentResponse = ApiResponse<{ checkout_url: string }>
export type WaffoPaymentResponse = ApiResponse<
  { payment_url?: string } | string
>
export type WaffoPancakePaymentResponse = ApiResponse<
  | {
      checkout_url?: string
      session_id?: string
      expires_at?: number | string
      order_id?: string
      // Self-service session token + expiry — surfaced by the backend so
      // future flows (refund / cancel from new-api's own UI) can use them
      // without re-issuing checkout. Not consumed by the current handler.
      token?: string
      token_expires_at?: number | string
    }
  | string
>

/**
 * Creem product configuration
 */
export interface CreemProduct {
  /** Product display name */
  name: string
  /** Creem product ID */
  productId: string
  /** Product price */
  price: number
  /** Quota amount to credit */
  quota: number
  /** Currency (USD or EUR) */
  currency: 'USD' | 'EUR'
}

/**
 * Creem payment request
 */
export interface CreemPaymentRequest {
  /** Creem product ID */
  product_id: string
  /** Payment method identifier */
  payment_method: 'creem'
}

/**
 * Payment method configuration
 */
export interface PaymentMethod {
  /** Display name of payment method */
  name: string
  /** Payment method type identifier */
  type: string
  /** Legacy optional color for UI display */
  color?: string
  /** Shown in the wallet but cannot be clicked */
  paused?: boolean
  /** Optional react-icons component name or safe icon URL */
  icon?: string
}

/**
 * Waffo payment method configuration
 */
export interface WaffoPayMethod {
  /** Display name of payment method */
  name: string
  /** Optional icon path */
  icon?: string
  /** Waffo pay method type */
  payMethodType?: string
  /** Waffo pay method name */
  payMethodName?: string
}

/**
 * Topup configuration information
 */
/** A new user's first top-up bonus that is still on offer. */
export interface NewUserBonusInfo {
  percent: number
  /** Largest bonus in USD; 0 for no limit. */
  max_bonus_usd: number
  /** Unix seconds when the offer ends. */
  ends_at: number
}

/** One redemption code on sale in the shop; `cards` is 0 for a balance code. */
export type CodeShopItem = {
  price_cny: number
  cards: number
  url: string
}

export interface TopupInfo {
  /** Whether online topup is enabled */
  enable_online_topup: boolean
  /** Whether Stripe topup is enabled */
  enable_stripe_topup: boolean
  /** Available payment methods */
  pay_methods: PaymentMethod[]
  /** Minimum topup amount, shared by every payment method */
  min_topup: number
  /** Whether USDT topup is enabled */
  enable_usdt_topup?: boolean
  /** Preset amount options */
  amount_options: number[]
  /** Discount rates by amount */
  discount: Record<number, number>
  /** USDT top-up bonus in force, or null when there is none */
  usdt_bonus?: UsdtBonusInfo | null
  /** The bonus the viewer's first top-up still earns, when offered */
  new_user_bonus?: NewUserBonusInfo | null
  /** Optional topup link for purchasing codes */
  topup_link?: string
  /** Shop products that sell balance codes, cheapest first. */
  code_shop_items?: CodeShopItem[]
  /** Whether Creem topup is enabled */
  enable_creem_topup?: boolean
  /** Available Creem products */
  creem_products?: CreemProduct[]
  /** Whether Waffo topup is enabled */
  enable_waffo_topup?: boolean
  /** Available Waffo payment methods */
  waffo_pay_methods?: WaffoPayMethod[]
  /** Whether Waffo Pancake topup is enabled */
  enable_waffo_pancake_topup?: boolean
  /** Whether redemption code usage is enabled */
  enable_redemption?: boolean
  /** Whether compliance confirmation has been completed */
  payment_compliance_confirmed?: boolean
  /** Current compliance terms version */
  payment_compliance_terms_version?: string
}

/**
 * A USDT bonus tier: an order that receives at least min_usdt gets percent of
 * its credit on top. Both are decimal strings.
 */
export interface UsdtBonusTierInfo {
  min_usdt: string
  percent: string
}

export interface UsdtBonusInfo {
  tiers: UsdtBonusTierInfo[]
  /** Unix seconds after which new orders get no bonus; 0 means no end */
  ends_at: number
}

/**
 * Preset amount option with optional discount
 */
export interface PresetAmount {
  /** Preset amount value */
  value: number
  /** Optional discount rate (0-1) */
  discount?: number
}

/**
 * Redemption code request
 */
export interface RedemptionRequest {
  /** Redemption code key */
  key: string
}

/**
 * Payment request parameters
 */
export interface PaymentRequest {
  /** Topup amount */
  amount: number
  /** Payment method identifier */
  payment_method: string
  /** Console page to come back to after paying, for Stripe. */
  return_page?: 'wallet' | 'studio'
}

/**
 * Waffo payment request parameters
 */
export interface WaffoPaymentRequest {
  /** Topup amount */
  amount: number
  /** Optional server-side Waffo payment method index */
  pay_method_index?: number
}

/**
 * Waffo Pancake payment request parameters
 */
export interface WaffoPancakePaymentRequest {
  /** Topup amount */
  amount: number
}

/**
 * Amount calculation request
 */
export interface AmountRequest {
  /** Topup amount to calculate */
  amount: number
}

/**
 * Affiliate quota transfer request
 */
export interface AffiliateTransferRequest {
  /** Quota amount to transfer */
  quota: number
}

/**
 * User wallet data
 */
export interface UserWalletData {
  /** User ID */
  id: number
  /** Username */
  username: string
  /** Current quota balance */
  quota: number
  /** Total used quota */
  used_quota: number
  /** Total request count */
  request_count: number
  /** Affiliate quota (pending rewards) */
  aff_quota: number
  /** Total affiliate quota earned (historical) */
  aff_history_quota: number
  /** Number of successful affiliate invites */
  aff_count: number
  /** User group */
  group: string
  /** In a partner group: a large customer kept out of every promotion */
  partner?: boolean
}

/**
 * Topup record status
 */
export type TopupStatus =
  | 'success'
  | 'pending'
  | 'failed'
  | 'expired'
  | 'refunded'
  | 'disputed'

/**
 * Topup billing record
 */
export interface TopupRecord {
  /** Record ID */
  id: number
  /** User ID */
  user_id: number
  /** Topup amount (quota) */
  amount: number
  /** Payment amount (actual money paid) */
  money: number
  /** Trade/order number */
  trade_no: string
  /** Payment method type */
  payment_method: string
  /** Creation timestamp */
  create_time: number
  /** Completion timestamp */
  complete_time?: number
  /** Payment status */
  status: TopupStatus
  /** Video cards the order buys instead of balance; 0 for a top-up. */
  video_cards?: number
}

/**
 * Billing history response
 */
export interface BillingHistoryResponse {
  items: TopupRecord[]
  total: number
}

/**
 * Complete order request (admin only)
 */
export interface CompleteOrderRequest {
  trade_no: string
}

/**
 * A user who signed up with the caller's invitation code. The server masks
 * name and email before they reach the inviter.
 */
export interface AffiliateInvitee {
  name: string
  email: string
  status: number
  created_at: number
  /** Rebates earned from this invitee, reversed ones excluded */
  rebate_quota: number
}

export interface AffiliateInviteesPage {
  items: AffiliateInvitee[]
  total: number
}

/**
 * One invitation rebate: a share of an invitee's top-up ('topup') or
 * redemption code ('redemption'). It stays 'pending' until available_at,
 * then moves into the balance ('settled') or, while cash withdrawal is on,
 * the commission balance ('credited'); a refunded payment turns it
 * 'reversed'.
 */
export interface AffiliateRebate {
  invitee_name: string
  invitee_email: string
  source_type: 'topup' | 'redemption'
  rebate_quota: number
  status: 'pending' | 'settled' | 'reversed' | 'credited'
  created_at: number
  /** Unix seconds when a pending rebate moves into the balance */
  available_at: number
}

export interface AffiliateRebatesPage {
  items: AffiliateRebate[]
  total: number
}

/** The public referral program rules. */
export interface AffiliateProgram {
  /** Share (0-100) of each invitee payment paid as a rebate; 0 is off */
  rebate_percent: number
  /** Days after sign-up that payments earn rebate_percent; 0 is every payment */
  window_days: number
  /** Share (0-100) earned on payments after window_days */
  later_percent: number
  /** Days each rebate stays pending before reaching the balance */
  hold_days: number
  /** Whether settled rebates can be withdrawn as cash */
  withdraw_enabled: boolean
  /** Smallest cash withdrawal, in quota units */
  withdraw_min_quota: number
  withdraw_methods: AffiliateWithdrawalMethod[]
  /** Unix seconds when the limited-time promotion ends; 0 is none */
  promo_ends_at: number
  /** Promotion name, may hold language blocks */
  promo_name: string
}

/** The caller's referral totals together with the program rules. */
export interface AffiliateSummary extends AffiliateProgram {
  invitee_count: number
  /** Rebates still in their holding period (locked) */
  pending_quota: number
  /** Every rebate earned, reversed ones excluded */
  earned_quota: number
  /** Commission balance that can be moved to the wallet or withdrawn */
  commission_quota: number
  /** Cash withdrawals requested but not paid yet */
  withdrawing_quota: number
}

export type AffiliateWithdrawalMethod =
  | 'alipay'
  | 'wechat'
  | 'usdt_trc20'
  | 'paypal'

/** One cash withdrawal of commission balance. */
export interface AffiliateWithdrawal {
  id: number
  quota: number
  method: AffiliateWithdrawalMethod
  account: string
  account_name: string
  status: 'pending' | 'paid' | 'rejected'
  admin_note: string
  created_at: number
  processed_at: number
}

export interface AffiliateWithdrawalsPage {
  items: AffiliateWithdrawal[]
  total: number
}

export interface AffiliateWithdrawalRequest {
  quota: number
  method: AffiliateWithdrawalMethod
  account: string
  account_name: string
}
