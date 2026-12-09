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
import { getServerMessage } from '@/lib/server-error-message'

import {
  PAYMENT_TYPES,
  DEFAULT_PRESET_MULTIPLIERS,
  DEFAULT_PAYMENT_TYPE,
  DEFAULT_MIN_TOPUP,
} from '../constants'
import type { PaymentMethod, PresetAmount, TopupInfo } from '../types'

// ============================================================================
// Payment Processing Functions
// ============================================================================

/**
 * Payment endpoints answer errors as {"message": "error", "data": text}. When
 * the response also carries a message_key, this is its translation; callers
 * fall back to the text they already read.
 */
export function getPaymentErrorTranslation(
  response: unknown
): string | undefined {
  if (!response || typeof response !== 'object') return undefined
  const body = response as Record<string, unknown>
  if (typeof body.message_key !== 'string' || !body.message_key) {
    return undefined
  }
  return getServerMessage(body)
}

/**
 * Send the browser to a backend-issued checkout page in the current tab.
 *
 * Opening a new tab after awaiting the payment request loses the click's user
 * gesture, so mobile browsers block it as a popup and the button appears to do
 * nothing. Only absolute http(s) targets are followed; returns false otherwise.
 */
export function redirectToPaymentPage(
  url: string,
  navigate: (target: string) => void = (target) =>
    window.location.assign(target)
): boolean {
  let target: URL
  try {
    target = new URL(url.trim())
  } catch {
    return false
  }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    return false
  }
  navigate(target.href)
  return true
}

/**
 * Check if browser is Safari
 */
function isSafariBrowser(): boolean {
  return (
    navigator.userAgent.includes('Safari') &&
    !navigator.userAgent.includes('Chrome')
  )
}

/**
 * Submit payment form (for non-Stripe payments)
 */
export function submitPaymentForm(
  url: string,
  params: Record<string, unknown>
): void {
  const form = document.createElement('form')
  form.action = url
  form.method = 'POST'

  // Don't open in new tab for Safari
  if (!isSafariBrowser()) {
    form.target = '_blank'
  }

  // Add form parameters
  Object.entries(params).forEach(([key, value]) => {
    const input = document.createElement('input')
    input.type = 'hidden'
    input.name = key
    input.value = String(value)
    form.appendChild(input)
  })

  document.body.appendChild(form)
  form.submit()
  document.body.removeChild(form)
}

/**
 * Check if payment method is Stripe
 */
export function isStripePayment(paymentType: string): boolean {
  return paymentType === PAYMENT_TYPES.STRIPE
}

/**
 * Check if payment method is Waffo
 */
export function isWaffoPayment(paymentType: string): boolean {
  return paymentType === PAYMENT_TYPES.WAFFO
}

/**
 * Check if payment method is Waffo Pancake
 *
 * Pancake is a metered-style payment that goes through a dedicated checkout
 * URL flow rather than the generic epay form submission, so it must be
 * special-cased in payment dispatch logic.
 */
export function isWaffoPancakePayment(paymentType: string): boolean {
  return paymentType === PAYMENT_TYPES.WAFFO_PANCAKE
}

/**
 * Check if payment method is USDT
 */
export function isUSDTPayment(paymentType: string): boolean {
  return paymentType === PAYMENT_TYPES.USDT
}

export type PaymentCurrency = 'USD' | 'CNY' | 'USDT'

export interface UsdtBonusTier {
  minUsdt: number
  percent: number
}

/**
 * The USDT bonus tiers the wallet offers, lowest threshold first. Tiers that
 * do not parse are dropped.
 */
export function getUsdtBonusTiers(
  topupInfo: TopupInfo | null | undefined
): UsdtBonusTier[] {
  const tiers = topupInfo?.usdt_bonus?.tiers ?? []
  return tiers
    .map((tier) => ({
      minUsdt: Number(tier.min_usdt),
      percent: Number(tier.percent),
    }))
    .filter((tier) => tier.minUsdt > 0 && tier.percent > 0)
    .sort((a, b) => a.minUsdt - b.minUsdt)
}

/**
 * The tier a payment of usdt reaches and the next one up, if any.
 */
export function getUsdtBonusForAmount(
  tiers: UsdtBonusTier[],
  usdt: number
): { reached?: UsdtBonusTier; next?: UsdtBonusTier } {
  let reached: UsdtBonusTier | undefined
  for (const tier of tiers) {
    if (usdt >= tier.minUsdt) reached = tier
  }
  const next = tiers.find((tier) => usdt < tier.minUsdt)
  return { reached, next }
}

/**
 * Whole-percent saving against standard prices when a bonus of bonusPercent
 * is spent at VIP prices (vipPriceRate of the standard price): paying 100
 * buys (100 + bonus) / vipPriceRate of standard-priced usage.
 */
export function getCombinedSavingPercent(
  vipPriceRate: number,
  bonusPercent: number
): number {
  const rate = vipPriceRate > 0 && vipPriceRate < 1 ? vipPriceRate : 1
  const bonus = Math.max(bonusPercent, 0)
  return Math.round((1 - rate / (1 + bonus / 100)) * 100)
}

/**
 * Currency the gateway actually charges in, so payable amounts can carry a
 * unit. Stripe charges the configured USD price; Epay methods (Alipay, WeChat
 * and custom Epay channels) charge CNY. Gateways that price per product or
 * per channel return undefined and keep showing a bare number.
 */
export function getPaymentCurrency(
  paymentType: string | undefined
): PaymentCurrency | undefined {
  if (!paymentType) return undefined
  if (isStripePayment(paymentType)) return 'USD'
  if (isUSDTPayment(paymentType)) return 'USDT'
  if (
    isWaffoPayment(paymentType) ||
    isWaffoPancakePayment(paymentType) ||
    paymentType === PAYMENT_TYPES.CREEM
  ) {
    return undefined
  }
  return 'CNY'
}

export interface PaymentProcessors {
  regular: (topupAmount: number, paymentType: string) => Promise<boolean>
  waffo: (topupAmount: number, payMethodIndex: number) => Promise<boolean>
  waffoPancake: (topupAmount: number) => Promise<boolean>
}

export async function dispatchSelectedPayment(
  paymentMethod: PaymentMethod,
  topupAmount: number,
  waffoMethodIndex: number | null,
  processors: PaymentProcessors
): Promise<boolean> {
  if (isWaffoPayment(paymentMethod.type)) {
    if (waffoMethodIndex === null) {
      return false
    }
    return processors.waffo(topupAmount, waffoMethodIndex)
  }

  if (isWaffoPancakePayment(paymentMethod.type)) {
    return processors.waffoPancake(topupAmount)
  }

  return processors.regular(topupAmount, paymentMethod.type)
}

/**
 * Whether any gateway can take an online top-up right now
 */
export function hasOnlineTopup(topupInfo: TopupInfo): boolean {
  return Boolean(
    topupInfo.pay_methods?.length ||
    topupInfo.enable_online_topup ||
    topupInfo.enable_stripe_topup ||
    topupInfo.enable_usdt_topup ||
    topupInfo.enable_creem_topup ||
    topupInfo.enable_waffo_topup ||
    topupInfo.enable_waffo_pancake_topup
  )
}

/**
 * Get default payment type from topup info
 */
export function getDefaultPaymentType(topupInfo: TopupInfo | null): string {
  if (!topupInfo) {
    return DEFAULT_PAYMENT_TYPE
  }

  // Return first available payment method or default
  if (topupInfo.pay_methods?.length > 0) {
    return topupInfo.pay_methods[0].type
  }

  if (topupInfo.enable_stripe_topup) {
    return PAYMENT_TYPES.STRIPE
  }

  if (topupInfo.enable_waffo_topup) {
    return PAYMENT_TYPES.WAFFO
  }

  if (topupInfo.enable_waffo_pancake_topup) {
    return PAYMENT_TYPES.WAFFO_PANCAKE
  }

  if (topupInfo.enable_usdt_topup) {
    return PAYMENT_TYPES.USDT
  }

  return DEFAULT_PAYMENT_TYPE
}

/**
 * Get minimum topup amount from topup info
 */
export function getMinTopupAmount(topupInfo: TopupInfo | null): number {
  return topupInfo?.min_topup || DEFAULT_MIN_TOPUP
}

/**
 * Generate preset amounts based on minimum topup
 */
export function generatePresetAmounts(minAmount: number): PresetAmount[] {
  return DEFAULT_PRESET_MULTIPLIERS.map((multiplier) => ({
    value: minAmount * multiplier,
  }))
}

/**
 * Merge custom preset amounts with discounts
 */
export function mergePresetAmounts(
  amountOptions: number[],
  discounts: Record<number, number>
): PresetAmount[] {
  if (!amountOptions || amountOptions.length === 0) {
    return []
  }

  return amountOptions.map((amount) => ({
    value: amount,
    discount: discounts[amount] || 1.0,
  }))
}
