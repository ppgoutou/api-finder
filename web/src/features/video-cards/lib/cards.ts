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
import type { VideoCardBatch, VideoCardPack, VideoCardPoolItem } from '../api'

/** Most cards one video may cost; the server refuses a larger setting. */
const MAX_CARDS_PER_VIDEO = 20

/**
 * How many cards one video of the model costs at the resolution, or null
 * when the pool does not offer it. Mirrors the server's rule: a resolution
 * listed on its own wins over the model's default, and 0 leaves it out.
 */
export function cardsForVideo(
  pool: readonly VideoCardPoolItem[],
  model: string,
  resolution: string
): number | null {
  const item = pool.find((candidate) => candidate.model === model)
  if (!item) return null
  const listed = item.resolution_cards?.[resolution.trim().toLowerCase()]
  const cards = listed ?? item.cards
  if (!Number.isInteger(cards) || cards <= 0 || cards > MAX_CARDS_PER_VIDEO) {
    return null
  }
  return cards
}

/** The fewest cards any offered resolution of the model costs, or null. */
export function lowestCardsForModel(
  item: VideoCardPoolItem,
  resolutions: readonly string[]
): number | null {
  const costs = resolutions
    .map((resolution) => cardsForVideo([item], item.model, resolution))
    .filter((cards): cards is number => cards !== null)
  if (costs.length === 0) return cardsForVideo([item], item.model, '')
  return Math.min(...costs)
}

/**
 * What one card is worth in wallet quota, going by the pack that sells it for
 * the least; null when no pack is on offer.
 */
export function cardValueQuota(packs: readonly VideoCardPack[]): number | null {
  if (packs.length === 0) return null
  return Math.min(...packs.map((pack) => pack.quota / pack.cards))
}

/**
 * The batch whose cards run out first, which is the date the card shows; null
 * when the user holds no cards.
 */
export function nextExpiringBatch(
  batches: readonly VideoCardBatch[]
): VideoCardBatch | null {
  let next: VideoCardBatch | null = null
  for (const batch of batches) {
    if (batch.remaining <= 0) continue
    if (!next || batch.expires_at < next.expires_at) next = batch
  }
  return next
}

/** A card's date as printed on its face, such as 2027.03.22. */
export function formatCardDate(unixSeconds: number): string {
  const date = new Date(unixSeconds * 1000)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`
}
