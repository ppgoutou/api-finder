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
import { getDisplayGroupRatio } from '@/features/pricing/lib/model-helpers'
import { getVideoPricing } from '@/features/pricing/lib/video-pricing'
import {
  getCardVipRatios,
  type VipPriceContext,
} from '@/features/pricing/lib/vip-price'
import type { PricingModel } from '@/features/pricing/types'

/** A single headline price quotes these resolutions, never 1080p or 4K. */
const HEADLINE_OPTIONS = new Set(['480p', '720p'])

export type HeroPrice = {
  /** USD per output second, after the group ratio. */
  secondPrice: number
  /** Whether the price is a VIP group price. */
  vip: boolean
}

/**
 * The cheapest 480p or 720p second among the per-second video models the
 * visitor can see, at the VIP price where a model has one, or null when no
 * model quotes such a price.
 */
export function lowestHeroPrice(
  models: PricingModel[],
  vip: VipPriceContext | undefined
): HeroPrice | null {
  let lowest: HeroPrice | null = null
  for (const model of models) {
    const rows = getVideoPricing(model)?.rows ?? []
    const vipRatio = getCardVipRatios(model, undefined, vip)?.vipRatio
    const ratio = vipRatio ?? getDisplayGroupRatio(model)
    for (const row of rows) {
      if (!HEADLINE_OPTIONS.has(row.option.toLowerCase())) continue
      const secondPrice = row.secondPrice * ratio
      if (!(secondPrice > 0)) continue
      if (!lowest || secondPrice < lowest.secondPrice) {
        lowest = { secondPrice, vip: vipRatio !== undefined }
      }
    }
  }
  return lowest
}
