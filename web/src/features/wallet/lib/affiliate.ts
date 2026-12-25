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
import type { AffiliateWithdrawalMethod } from '../types'

// ============================================================================
// Affiliate Functions
// ============================================================================

/**
 * Generate the invitation link. It points at the home page: the root route
 * remembers `aff` on any page, so the visitor can browse before signing up.
 */
export function generateAffiliateLink(affCode: string): string {
  if (typeof window === 'undefined') return ''
  return `${window.location.origin}/?aff=${encodeURIComponent(affCode)}`
}

/**
 * Whether an account has a referral page. Partners earn no rebate; one with a
 * balance left can still move it out.
 */
export function hasReferralPage(
  user: { partner?: boolean; aff_quota?: number } | null | undefined
): boolean {
  return Boolean(user) && (!user?.partner || Boolean(user.aff_quota))
}

/** Display label keys for each cash withdrawal method. */
export const AFFILIATE_WITHDRAWAL_METHOD_LABELS: Record<
  AffiliateWithdrawalMethod,
  string
> = {
  alipay: 'Alipay',
  wechat: 'WeChat Pay',
  usdt_trc20: 'USDT (TRC-20)',
  paypal: 'PayPal',
}

/** Placeholder key for the payout account field of each method. */
export const AFFILIATE_WITHDRAWAL_ACCOUNT_HINTS: Record<
  AffiliateWithdrawalMethod,
  string
> = {
  alipay: 'Alipay account (phone or email)',
  wechat: 'WeChat ID or phone number',
  usdt_trc20: 'TRON (TRC-20) wallet address',
  paypal: 'PayPal email',
}
