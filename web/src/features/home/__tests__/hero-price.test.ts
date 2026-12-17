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

import type { VipPriceContext } from '@/features/pricing/lib/vip-price'
import type { PricingModel } from '@/features/pricing/types'

import { lowestHeroPrice } from '../lib/hero-price'

function videoModel(name: string, expr: string, groups: string[]) {
  return {
    id: 1,
    model_name: name,
    quota_type: 0,
    model_ratio: 1,
    completion_ratio: 1,
    enable_groups: groups,
    group_ratio: { default: 2, vip: 1.5 },
    billing_mode: 'tiered_expr',
    billing_expr: expr,
    billing_usage_schema: {
      seconds: { type: 'number', unit: 'second' },
      resolution: { enum: ['480p', '720p', '1080p'] },
    },
  } as PricingModel
}

const TIERS =
  'u("resolution") == "480p" ? tier("480p", u("seconds") * 1) : u("resolution") == "720p" ? tier("720p", u("seconds") * 3) : tier("1080p", u("seconds") * 0.5)'

const VIP: VipPriceContext = {
  pairs: [
    { baseGroup: 'default', vipGroup: 'vip', baseRatio: 2, vipRatio: 1.5 },
  ],
  viewerVipGroup: 'vip',
  isVip: false,
}

describe('lowestHeroPrice', () => {
  it('quotes the cheapest 480p or 720p second at the VIP price, never a cheaper 1080p one', () => {
    const model = videoModel('video', TIERS, ['default', 'vip'])

    expect(lowestHeroPrice([model], VIP)).toEqual({
      secondPrice: 1.5,
      vip: true,
    })
  })

  it('falls back to the standard price when the model has no VIP group', () => {
    const model = videoModel('video', TIERS, ['default'])

    expect(lowestHeroPrice([model], VIP)).toEqual({
      secondPrice: 2,
      vip: false,
    })
  })

  it('returns null without a per-second video model', () => {
    expect(lowestHeroPrice([], VIP)).toBeNull()
  })
})
