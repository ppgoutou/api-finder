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
  VideoCardBatch,
  VideoCardSettings,
  VideoCardSettingsUpdate,
} from '@/features/video-cards/api'

/** The settings as the form edits them: typed numbers are still text. */
export interface VideoCardSettingsDraft {
  enabled: boolean
  openToAll: boolean
  /** User IDs separated by commas, spaces or new lines. */
  testers: string
  /** Customers who keep wallet billing, typed the same way. */
  walletCustomers: string
  stopAtLoss: boolean
  packs: Array<{
    cards: string
    /** In dollars, which is what customers pay. */
    price: string
    /** Extra cards for a first payment; empty is none. */
    newUserBonus: string
    /** Extra cards for paying in USDT; empty is none. */
    usdtBonus: string
    recommended: boolean
  }>
  purchaseDays: string
  giftDays: string
}

/** User IDs from free text, or null when something is not a positive ID. */
export function parseUserIds(text: string): number[] | null {
  const ids = new Set<number>()
  for (const part of text.split(/[\s,，;；]+/)) {
    if (!part) continue
    const id = Number(part)
    if (!Number.isInteger(id) || id <= 0) return null
    ids.add(id)
  }
  return [...ids].sort((a, b) => a - b)
}

/** A pack's price over the cards it brings, or null while either is missing. */
export function pricePerCard(
  pack: VideoCardSettingsDraft['packs'][number],
  withExtras: boolean
): number | null {
  const extras = withExtras
    ? Number(pack.newUserBonus) + Number(pack.usdtBonus)
    : 0
  const perCard = Number(pack.price) / (Number(pack.cards) + extras)
  return Number.isFinite(perCard) && perCard > 0 ? perCard : null
}

/** A batch with how many of its cards are to be taken back. */
export interface BatchTake {
  batch: VideoCardBatch
  take: number
}

/**
 * Which cards to take back: given ones before bought ones, and of each kind
 * those that expire first. Null when the user holds fewer.
 */
export function planTakeBack(
  batches: VideoCardBatch[],
  cards: number
): BatchTake[] | null {
  const bought = (batch: VideoCardBatch) =>
    batch.source === 'purchase' || batch.source === 'exchange' ? 1 : 0
  let left = cards
  const plan = [...batches]
    .sort(
      (a, b) =>
        bought(a) - bought(b) || a.expires_at - b.expires_at || a.id - b.id
    )
    .map((batch) => {
      const take = Math.min(left, batch.remaining)
      left -= take
      return { batch, take }
    })
  return left > 0 ? null : plan
}

export function draftFromVideoCardSettings(
  settings: VideoCardSettings
): VideoCardSettingsDraft {
  return {
    enabled: settings.enabled,
    openToAll: settings.open_to_all,
    testers: settings.tester_user_ids.join(', '),
    walletCustomers: settings.wallet_user_ids.join(', '),
    stopAtLoss: settings.stop_at_loss,
    packs: settings.packs.map((pack) => ({
      cards: String(pack.cards),
      price: String(pack.price_usd),
      newUserBonus: String(pack.new_user_bonus ?? 0),
      usdtBonus: String(pack.usdt_bonus ?? 0),
      recommended: pack.recommended === true,
    })),
    purchaseDays: String(settings.purchase_valid_days),
    giftDays: String(settings.gift_valid_days),
  }
}

type DraftResult =
  | { settings: VideoCardSettingsUpdate; error?: undefined }
  /** `error` is an English source text to translate and show. */
  | { settings?: undefined; error: string }

function wholeNumber(text: string, min: number, max: number): number | null {
  const value = Number(text)
  if (text.trim() === '' || !Number.isInteger(value)) return null
  return value >= min && value <= max ? value : null
}

/**
 * Checks the form and turns it into the settings the server takes. The pool is
 * set on the models page; `poolSize` only says whether it holds a model.
 */
export function videoCardSettingsFromDraft(
  draft: VideoCardSettingsDraft,
  poolSize: number
): DraftResult {
  const testers = parseUserIds(draft.testers)
  if (!testers) {
    return { error: 'Tester IDs must be user IDs separated by commas' }
  }
  const walletCustomers = parseUserIds(draft.walletCustomers)
  if (!walletCustomers) {
    return { error: 'Customer IDs must be user IDs separated by commas' }
  }
  const sizes = new Set<number>()
  const packs: VideoCardSettingsUpdate['packs'] = []
  for (const row of draft.packs) {
    const cards = wholeNumber(row.cards, 1, 10000)
    const price = Number(row.price)
    if (cards === null || sizes.has(cards)) {
      return { error: 'Each pack needs its own number of cards' }
    }
    if (!Number.isFinite(price) || price < 0.01 || price > 10000) {
      return { error: 'Each pack needs a price in dollars' }
    }
    const newUserBonus = wholeNumber(row.newUserBonus.trim() || '0', 0, 10000)
    const usdtBonus = wholeNumber(row.usdtBonus.trim() || '0', 0, 10000)
    if (
      newUserBonus === null ||
      usdtBonus === null ||
      cards + newUserBonus + usdtBonus > 10000
    ) {
      return { error: 'Extra cards must be a whole number, 0 for none' }
    }
    sizes.add(cards)
    packs.push({
      cards,
      price_usd: Math.round(price * 100) / 100,
      ...(newUserBonus > 0 ? { new_user_bonus: newUserBonus } : {}),
      ...(usdtBonus > 0 ? { usdt_bonus: usdtBonus } : {}),
      ...(row.recommended ? { recommended: true } : {}),
    })
  }
  const purchaseDays = wholeNumber(draft.purchaseDays, 1, 3650)
  const giftDays = wholeNumber(draft.giftDays, 1, 3650)
  if (purchaseDays === null || giftDays === null) {
    return { error: 'Validity must be a whole number of days' }
  }
  if (
    draft.openToAll &&
    (!draft.enabled || poolSize === 0 || packs.length === 0)
  ) {
    return {
      error:
        'Before opening video cards to everyone, turn them on, put a model in the pool and add a pack',
    }
  }
  return {
    settings: {
      enabled: draft.enabled,
      open_to_all: draft.openToAll,
      tester_user_ids: testers,
      wallet_user_ids: walletCustomers,
      stop_at_loss: draft.stopAtLoss,
      packs,
      purchase_valid_days: purchaseDays,
      gift_valid_days: giftDays,
    },
  }
}
