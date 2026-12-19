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
import { describe, expect, it } from 'vitest'

import type { ModelPricingEntry } from '@/features/model-pricing/api'

import {
  partnerPriceRows,
  withPartnerTierPrice,
} from '../lib/onboarding-markup'

const fixedEntry: ModelPricingEntry = {
  model_name: 'image-model',
  version: '',
  configured: { ModelPrice: 0.05 },
  effective: { ModelPrice: 0.05 },
}

describe('partnerPriceRows', () => {
  it('prices a fixed-price model at supply over one minus the margin', () => {
    const rows = partnerPriceRows(
      fixedEntry,
      { base_price: 0.04, per_request: 0.013, tiers: null },
      0.28,
      1.3
    )
    expect(rows).toHaveLength(1)
    expect(rows[0].partner).toBeCloseTo(0.04 / 0.72, 10)
    expect(rows[0].standard).toBeCloseTo(0.04 * 1.3 + 0.013, 10)
  })

  it('shows a set price as set, whatever the supply price is now', () => {
    const rows = partnerPriceRows(
      fixedEntry,
      { base_price: 0.03, tiers: null },
      0.28,
      1.3,
      { base_price: 0.05, per_request: 0.01 }
    )
    expect(rows).toHaveLength(1)
    expect(rows[0].set).toBe(true)
    expect(rows[0].partner).toBeCloseTo(0.06, 10)
    expect(rows[0].cost).toBeCloseTo(0.03, 10)
  })

  it('keeps a set price without a current supply price, with no cost', () => {
    const rows = partnerPriceRows(fixedEntry, undefined, 0.28, 1.3, {
      base_price: 0.05,
    })
    expect(rows[0].partner).toBeCloseTo(0.05, 10)
    expect(rows[0].cost).toBeUndefined()
  })

  it('gives no rows without a current supply price', () => {
    expect(partnerPriceRows(fixedEntry, undefined, 0.28, 1.3)).toEqual([])
  })

  it('gives no rows for a margin of 100% or more', () => {
    expect(
      partnerPriceRows(fixedEntry, { base_price: 0.04, tiers: null }, 1, 1.3)
    ).toEqual([])
  })
})

describe('withPartnerTierPrice', () => {
  const row = partnerPriceRows(fixedEntry, undefined, 0.28, 1.3, {
    base_price: 0.05,
  })[0].row

  it('keeps a changed fixed price as an amount on the base', () => {
    expect(withPartnerTierPrice({ base_price: 0.05 }, row, 0.07)).toEqual({
      base_price: 0.05,
      per_request: 0.02,
    })
  })

  it('drops the amount when the price goes back to the base', () => {
    expect(
      withPartnerTierPrice({ base_price: 0.05, per_request: 0.02 }, row, 0.05)
    ).toEqual({ base_price: 0.05 })
  })
})
