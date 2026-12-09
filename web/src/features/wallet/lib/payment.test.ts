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
import { describe, expect, test } from 'vitest'

import { PAYMENT_TYPES } from '../constants'
import type { TopupInfo } from '../types'
import { formatPaymentAmount } from './format'
import {
  dispatchSelectedPayment,
  getPaymentCurrency,
  getCombinedSavingPercent,
  getUsdtBonusForAmount,
  getUsdtBonusTiers,
  hasOnlineTopup,
  isStripePayment,
  isWaffoPayment,
  isWaffoPancakePayment,
} from './payment'

describe('payment type classification', () => {
  test('keeps Waffo and Waffo Pancake on their dedicated flows', () => {
    expect(isWaffoPayment(PAYMENT_TYPES.WAFFO)).toBe(true)
    expect(isWaffoPayment(PAYMENT_TYPES.WAFFO_PANCAKE)).toBe(false)
    expect(isWaffoPancakePayment(PAYMENT_TYPES.WAFFO_PANCAKE)).toBe(true)
    expect(isWaffoPancakePayment(PAYMENT_TYPES.WAFFO)).toBe(false)
    expect(isStripePayment(PAYMENT_TYPES.STRIPE)).toBe(true)
  })
})

describe('online top-up availability', () => {
  const noGateway = {
    enable_online_topup: false,
    enable_stripe_topup: false,
    enable_creem_topup: false,
    enable_waffo_topup: false,
    enable_waffo_pancake_topup: false,
  } as TopupInfo

  test('reports none once the last gateway is switched off', () => {
    expect(hasOnlineTopup(noGateway)).toBe(false)
  })

  test('reports one while Stripe is on', () => {
    expect(hasOnlineTopup({ ...noGateway, enable_stripe_topup: true })).toBe(
      true
    )
  })

  test('reports one when USDT is the only gateway on', () => {
    expect(hasOnlineTopup({ ...noGateway, enable_usdt_topup: true })).toBe(true)
  })
})

describe('payment dispatch', () => {
  test('keeps the selected Waffo method index through confirmation', async () => {
    const calls: string[] = []
    const success = await dispatchSelectedPayment(
      { name: 'Waffo Card', type: PAYMENT_TYPES.WAFFO },
      120,
      3,
      {
        regular: async () => {
          calls.push('regular')
          return false
        },
        waffo: async (amount, index) => {
          calls.push(`waffo:${amount}:${index}`)
          return true
        },
        waffoPancake: async () => {
          calls.push('pancake')
          return false
        },
      }
    )

    expect(success).toBe(true)
    expect(calls).toEqual(['waffo:120:3'])
  })

  test('does not create a Waffo order without a selected method index', async () => {
    let called = false
    const success = await dispatchSelectedPayment(
      { name: 'Waffo Card', type: PAYMENT_TYPES.WAFFO },
      120,
      null,
      {
        regular: async () => false,
        waffo: async () => {
          called = true
          return true
        },
        waffoPancake: async () => false,
      }
    )

    expect(success).toBe(false)
    expect(called).toBe(false)
  })
})

describe('USDT payable amounts', () => {
  test('labels USDT payments with their own unit', () => {
    expect(getPaymentCurrency(PAYMENT_TYPES.USDT)).toBe('USDT')
  })

  test('keeps the six decimals of a USDT amount instead of treating it as an ISO currency', () => {
    expect(formatPaymentAmount(14.705883, 'USDT')).toContain('14.705883 USDT')
  })
})

describe('USDT bonus tiers', () => {
  const info = {
    usdt_bonus: {
      tiers: [
        { min_usdt: '500', percent: '8' },
        { min_usdt: '100', percent: '5' },
        { min_usdt: 'x', percent: '3' },
      ],
      ends_at: 0,
    },
  } as unknown as TopupInfo

  test('reads valid tiers lowest threshold first', () => {
    expect(getUsdtBonusTiers(info)).toEqual([
      { minUsdt: 100, percent: 5 },
      { minUsdt: 500, percent: 8 },
    ])
    expect(getUsdtBonusTiers({ usdt_bonus: null } as TopupInfo)).toEqual([])
  })

  test('finds the reached tier and the next one for an amount', () => {
    const tiers = getUsdtBonusTiers(info)
    expect(getUsdtBonusForAmount(tiers, 99.5)).toEqual({ next: tiers[0] })
    expect(getUsdtBonusForAmount(tiers, 100)).toEqual({
      reached: tiers[0],
      next: tiers[1],
    })
    expect(getUsdtBonusForAmount(tiers, 800)).toEqual({ reached: tiers[1] })
  })

  test('combines the bonus with VIP prices into one overall saving', () => {
    // 500 paid, 540 credited, spent at 12/13 of the standard price.
    expect(getCombinedSavingPercent(12 / 13, 8)).toBe(15)
    expect(getCombinedSavingPercent(1, 5)).toBe(5)
    expect(getCombinedSavingPercent(0.92, 0)).toBe(8)
  })
})
