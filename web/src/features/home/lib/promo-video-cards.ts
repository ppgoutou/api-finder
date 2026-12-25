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

/**
 * What the promotion popup's video card shows: how wide the card pool is and
 * how strong the packs on offer are. Display only; nothing here is billed.
 */
import type { VideoCardPack } from '@/features/video-cards/api'
import { modelFamily } from '@/features/video-cards/lib/model-card-art'

/** A model series of the pool, such as "Seedance", and how many models it has. */
export type PromoCardSeries = {
  name: string
  /** Model plaza icon of the series' first model. */
  icon?: string
  count: number
}

/**
 * The pool's models grouped by series, the largest series first and the rest
 * in the order they first appear, so a long pool reads as a short row of names
 * and a row cut short still shows the series with the most models.
 */
export function getPromoCardSeries(
  models: readonly { label: string; icon?: string }[]
): PromoCardSeries[] {
  const series: PromoCardSeries[] = []
  for (const model of models) {
    const name = modelFamily(model.label)
    const known = series.find((item) => item.name === name)
    if (known) {
      known.count += 1
      if (!known.icon) known.icon = model.icon
    } else {
      series.push({ name, icon: model.icon, count: 1 })
    }
  }
  return series.sort((a, b) => b.count - a.count)
}

/**
 * The least one card costs across the packs, as wallet quota, before any
 * extra cards; null when no pack has a price.
 */
export function getLowestCardQuota(
  packs: readonly VideoCardPack[]
): number | null {
  const prices = packs
    .filter((pack) => pack.cards > 0 && pack.quota > 0)
    .map((pack) => pack.quota / pack.cards)
  return prices.length > 0 ? Math.min(...prices) : null
}
