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

import type {
  PerVideoModel,
  VideoCardPoolItem,
  VideoCardSettings,
} from '../api'

/** Most cards one video may cost; the server refuses more. */
export const MAX_CARDS_PER_VIDEO = 20

/** A model paid with video cards, as the admin edits it. */
export interface PoolRow {
  model: string
  /** What the model offers now; missing when it is not sold per video. */
  offered?: PerVideoModel
  /** Kept from everyone but the testers until the pool opens to all. */
  testersOnly?: boolean
  /**
   * Cards per video at each resolution, 0 for not offered. A model without a
   * choice of resolution has one entry whose resolution is empty.
   */
  entries: Array<{ resolution: string; cards: number }>
}

/** Lists the resolutions the model offers now; one never set is not offered. */
export function poolRow(
  item: VideoCardPoolItem,
  models: PerVideoModel[]
): PoolRow {
  const offered = models.find((model) => model.model === item.model)
  const listed = item.resolution_cards ?? {}
  const resolutions = offered?.resolutions ?? Object.keys(listed)
  return {
    model: item.model,
    offered,
    testersOnly: item.testers_only,
    entries:
      resolutions.length > 0
        ? resolutions.map((resolution) => ({
            resolution,
            cards: listed[resolution] ?? item.cards,
          }))
        : [{ resolution: '', cards: item.cards }],
  }
}

/** Whether the model is made for video cards by its name, as the server tells. */
function madeForCards(modelName: string): boolean {
  return modelName.endsWith('-card')
}

/**
 * Whether a model may be kept for the testers. One already on sale to customers
 * may not: they would lose it at once, partners who call it by API too.
 */
export function mayKeepForTesters(
  row: Pick<PoolRow, 'model' | 'testersOnly'>
): boolean {
  return row.testersOnly === true || madeForCards(row.model)
}

/**
 * The row of a model about to join: one card a video at every resolution. One
 * made for video cards by its name starts with the testers alone; any other is
 * already on sale to customers, who would lose it.
 */
export function newPoolRow(model: PerVideoModel): PoolRow {
  return poolRow(
    {
      model: model.model,
      cards: 1,
      testers_only: madeForCards(model.model),
    },
    [model]
  )
}

/** Whether cards pay for any video of the model. */
export function offersCards(item: VideoCardPoolItem): boolean {
  return (
    item.cards > 0 ||
    Object.values(item.resolution_cards ?? {}).some((cards) => cards > 0)
  )
}

/** The row as the server keeps it, or null when it offers nothing. */
export function poolItem(row: PoolRow): VideoCardPoolItem | null {
  const testers = row.testersOnly ? { testers_only: true } : {}
  if (row.entries.every((entry) => entry.cards <= 0)) return null
  if (row.entries.length === 1 && row.entries[0].resolution === '') {
    return { model: row.model, cards: row.entries[0].cards, ...testers }
  }
  // The model's own count is what a resolution added later would cost, so it
  // stays 0: a new resolution is not offered until it is set here.
  return {
    model: row.model,
    cards: 0,
    resolution_cards: Object.fromEntries(
      row.entries.map((entry) => [entry.resolution, entry.cards])
    ),
    ...testers,
  }
}

/** One way a customer can come by a card, and what the site gets for it. */
export interface CardSale {
  /** The pack's price in dollars over every card it brings, extras included. */
  usd: number
}

/** Every pack bought with Stripe or USDT, as a first payment or a later one. */
export function cardSales(packs: VideoCardSettings['packs']): CardSale[] {
  return packs.flatMap((pack) => {
    if (!(pack.cards > 0) || !(pack.price_usd > 0)) return []
    const newUser = pack.new_user_bonus ?? 0
    const usdt = pack.usdt_bonus ?? 0
    return [
      { usd: pack.price_usd / pack.cards },
      { usd: pack.price_usd / (pack.cards + newUser) },
      { usd: pack.price_usd / (pack.cards + usdt) },
      { usd: pack.price_usd / (pack.cards + usdt + newUser) },
    ]
  })
}

/**
 * What a video paid with cards keeps, in whole percent. What the payment channel
 * takes is not counted.
 */
export interface CardMargin {
  /** On the dearest supply line, with the cards that brought in the least. */
  low: number
  /** On the cheapest supply line, with the cards that brought in the most. */
  high: number
  /** The low end is under what the model's orders must earn. */
  tooLow: boolean
}

/** What one video costs over the supply lines, or undefined when not known. */
export function supplyCost(
  model: PerVideoModel | undefined,
  resolution: string
): { low_cny: number; high_cny: number } | undefined {
  return model?.costs?.find((entry) => entry.resolution === resolution)
}

/** What sets the price of a card against supply costs in yuan. */
export interface CardPrices {
  sales: CardSale[]
  cnyPerUsd: number
}

/**
 * The margins one video at the resolution can end up with; null when its cost
 * is not known, it is not offered for cards, or no pack is priced.
 */
export function cardMargin(
  model: PerVideoModel | undefined,
  resolution: string,
  cards: number,
  prices: CardPrices
): CardMargin | null {
  const cost = supplyCost(model, resolution)
  if (!cost || cards <= 0 || !(prices.cnyPerUsd > 0)) return null
  if (prices.sales.length === 0) return null
  const percents = (cny: number) =>
    prices.sales.map((sale) =>
      Math.round((1 - cny / prices.cnyPerUsd / (cards * sale.usd)) * 100)
    )
  const low = Math.min(...percents(cost.high_cny))
  return {
    low,
    high: Math.max(...percents(cost.low_cny)),
    tooLow: low < (model?.min_margin_percent ?? 0),
  }
}

/**
 * The fewest cards a video at the resolution can take and still keep what the
 * model's orders must earn, on the dearest line with the cards that brought in
 * the least. One card when the cost or the card price is not known.
 */
export function suggestedCards(
  model: PerVideoModel,
  resolution: string,
  prices: CardPrices
): number {
  for (let cards = 1; cards <= MAX_CARDS_PER_VIDEO; cards++) {
    const margin = cardMargin(model, resolution, cards, prices)
    if (!margin) return 1
    if (!margin.tooLow && margin.low >= 0) return cards
  }
  return MAX_CARDS_PER_VIDEO
}

/** The row of a model about to join, with the suggested cards per video. */
export function suggestedPoolRow(
  model: PerVideoModel,
  prices: CardPrices
): PoolRow {
  const row = newPoolRow(model)
  return {
    ...row,
    entries: row.entries.map((entry) => ({
      ...entry,
      cards: suggestedCards(model, entry.resolution, prices),
    })),
  }
}

/** Both ends of a range, or one value when they read the same. */
export function rangeText(low: string, high: string): string {
  return low === high ? low : `${low} – ${high}`
}
