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
} from '@/features/video-cards/api'

/** One model of the pool as the form edits it. */
export interface PoolRowDraft {
  model: string
  /** Cards per video of a model without a choice of resolution. */
  cards: number
  /** Cards per video at each resolution; 0 is not offered for cards. */
  resolutions: Array<{ resolution: string; cards: number }>
}

/** The settings as the form edits them: typed numbers are still text. */
export interface VideoCardSettingsDraft {
  enabled: boolean
  /** User IDs separated by commas, spaces or new lines. */
  testers: string
  pool: PoolRowDraft[]
  packs: Array<{ cards: string; price: string; recommended: boolean }>
  purchaseDays: string
  giftDays: string
}

/** Most cards one video may cost; the server refuses more. */
export const MAX_CARDS_PER_VIDEO = 20

/** Cards for one video of a model, from its saved entry; 0 is not offered. */
function cardsAt(item: VideoCardPoolItem, resolution: string): number {
  return item.resolution_cards?.[resolution] ?? item.cards
}

/**
 * A pool row with one card count per resolution. A model still on sale has
 * the resolutions it offers now; one that left keeps those that were saved.
 */
function poolRowFromItem(
  item: VideoCardPoolItem,
  offered: PerVideoModel | undefined
): PoolRowDraft {
  const resolutions =
    offered?.resolutions ?? Object.keys(item.resolution_cards ?? {})
  return {
    model: item.model,
    cards: item.cards,
    resolutions: resolutions.map((resolution) => ({
      resolution,
      cards: cardsAt(item, resolution),
    })),
  }
}

/** The row of a newly picked model: one card a video at every resolution. */
export function poolRowForModel(model: PerVideoModel): PoolRowDraft {
  return poolRowFromItem({ model: model.model, cards: 1 }, model)
}

/** User IDs from free text, or null when something is not a positive ID. */
export function parseTesterIds(text: string): number[] | null {
  const ids = new Set<number>()
  for (const part of text.split(/[\s,，;；]+/)) {
    if (!part) continue
    const id = Number(part)
    if (!Number.isInteger(id) || id <= 0) return null
    ids.add(id)
  }
  return [...ids].sort((a, b) => a - b)
}

export function draftFromVideoCardSettings(
  settings: VideoCardSettings
): VideoCardSettingsDraft {
  return {
    enabled: settings.enabled,
    testers: settings.tester_user_ids.join(', '),
    pool: settings.pool.map((item) =>
      poolRowFromItem(
        item,
        settings.models?.find((offered) => offered.model === item.model)
      )
    ),
    packs: settings.packs.map((pack) => ({
      cards: String(pack.cards),
      price: String(pack.price_cny),
      recommended: pack.recommended === true,
    })),
    purchaseDays: String(settings.purchase_valid_days),
    giftDays: String(settings.gift_valid_days),
  }
}

type DraftResult =
  | { settings: VideoCardSettings; error?: undefined }
  /** `error` is an English source text to translate and show. */
  | { settings?: undefined; error: string }

function wholeNumber(text: string, min: number, max: number): number | null {
  const value = Number(text)
  if (text.trim() === '' || !Number.isInteger(value)) return null
  return value >= min && value <= max ? value : null
}

/** Checks the form and turns it into the settings the server takes. */
export function videoCardSettingsFromDraft(
  draft: VideoCardSettingsDraft
): DraftResult {
  const testers = parseTesterIds(draft.testers)
  if (!testers) {
    return { error: 'Tester IDs must be user IDs separated by commas' }
  }
  const models = new Set<string>()
  const pool: VideoCardSettings['pool'] = []
  for (const row of draft.pool) {
    if (!row.model || models.has(row.model)) {
      return { error: 'Each pool model can be listed only once' }
    }
    models.add(row.model)
    if (row.resolutions.length === 0) {
      if (row.cards <= 0) {
        return {
          error: 'Each pool model needs at least one resolution on offer',
        }
      }
      pool.push({ model: row.model, cards: row.cards })
      continue
    }
    if (row.resolutions.every((entry) => entry.cards <= 0)) {
      return { error: 'Each pool model needs at least one resolution on offer' }
    }
    // The model's own count is what a resolution added later would cost, so
    // it stays 0: a new resolution is not offered until it is set here.
    pool.push({
      model: row.model,
      cards: 0,
      resolution_cards: Object.fromEntries(
        row.resolutions.map((entry) => [entry.resolution, entry.cards])
      ),
    })
  }
  const sizes = new Set<number>()
  const packs: VideoCardSettings['packs'] = []
  for (const row of draft.packs) {
    const cards = wholeNumber(row.cards, 1, 10000)
    const price = Number(row.price)
    if (cards === null || sizes.has(cards)) {
      return { error: 'Each pack needs its own number of cards' }
    }
    if (!Number.isFinite(price) || price < 0.01 || price > 100000) {
      return { error: 'Each pack needs a price in yuan' }
    }
    sizes.add(cards)
    packs.push({
      cards,
      price_cny: Math.round(price * 100) / 100,
      ...(row.recommended ? { recommended: true } : {}),
    })
  }
  const purchaseDays = wholeNumber(draft.purchaseDays, 1, 3650)
  const giftDays = wholeNumber(draft.giftDays, 1, 3650)
  if (purchaseDays === null || giftDays === null) {
    return { error: 'Validity must be a whole number of days' }
  }
  return {
    settings: {
      enabled: draft.enabled,
      tester_user_ids: testers,
      pool,
      packs,
      purchase_valid_days: purchaseDays,
      gift_valid_days: giftDays,
    },
  }
}
