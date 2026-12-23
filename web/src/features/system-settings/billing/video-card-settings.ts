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
import type { VideoCardSettings } from '@/features/video-cards/api'

/** The settings as the form edits them: every number is still text. */
export interface VideoCardSettingsDraft {
  enabled: boolean
  /** User IDs separated by commas, spaces or new lines. */
  testers: string
  pool: Array<{ model: string; cards: string; resolutions: string }>
  packs: Array<{ cards: string; price: string; recommended: boolean }>
  purchaseDays: string
  giftDays: string
}

/** Most cards one video may cost; the server refuses more. */
const MAX_CARDS_PER_VIDEO = 20

/** "480p:2, 1080p:3" for a model's per-resolution card costs. */
export function formatResolutionCards(
  cards: Record<string, number> | undefined
): string {
  return Object.entries(cards ?? {})
    .map(([resolution, count]) => `${resolution}:${count}`)
    .join(', ')
}

/**
 * Reads "480p:2, 1080p:3" back into a map with lowercase resolutions, or null
 * when an entry is not `resolution:whole number` within the card limit.
 */
export function parseResolutionCards(
  text: string
): Record<string, number> | null {
  const result: Record<string, number> = {}
  for (const part of text.split(/[,，\n]/)) {
    const entry = part.trim()
    if (!entry) continue
    const [resolution, count, ...rest] = entry.split(/[:：]/)
    const cards = Number(count)
    const key = (resolution ?? '').trim().toLowerCase()
    if (
      rest.length > 0 ||
      !key ||
      count === undefined ||
      count.trim() === '' ||
      !Number.isInteger(cards) ||
      cards < 0 ||
      cards > MAX_CARDS_PER_VIDEO
    ) {
      return null
    }
    result[key] = cards
  }
  return result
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
    pool: settings.pool.map((item) => ({
      model: item.model,
      cards: String(item.cards),
      resolutions: formatResolutionCards(item.resolution_cards),
    })),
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
    const model = row.model.trim()
    const cards = wholeNumber(row.cards, 0, MAX_CARDS_PER_VIDEO)
    const resolutionCards = parseResolutionCards(row.resolutions)
    if (!model || models.has(model)) {
      return { error: 'Each pool model needs a name, listed once' }
    }
    if (cards === null || !resolutionCards) {
      return {
        error:
          'Cards per video must be whole numbers from 0 to 20, with resolutions written like 720p:2',
      }
    }
    models.add(model)
    pool.push({
      model,
      cards,
      ...(Object.keys(resolutionCards).length > 0
        ? { resolution_cards: resolutionCards }
        : {}),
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
