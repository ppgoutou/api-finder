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
import type { VideoCardBatch, VideoCardPack, VideoCardPayMethod } from '../api'

/** What the page knew before sending the user to pay for a pack. */
interface CardPurchaseStart {
  /** The newest batch the user had; the bought one is newer. */
  lastBatchId: number
  /** The pack's price in quota. */
  quota: number
  /** Unix milliseconds. */
  at: number
}

const STORAGE_KEY = 'video-cards:purchase-start'
/** Past this, a return is no longer taken for this payment. */
const START_LIFETIME_MS = 2 * 60 * 60 * 1000

/** Extra cards a pack brings when it is paid for this way. */
export function packBonus(
  pack: VideoCardPack,
  method: VideoCardPayMethod | undefined
): number {
  return (
    (pack.new_user_bonus ?? 0) +
    (method === 'usdt' ? (pack.usdt_bonus ?? 0) : 0)
  )
}

/** Remembers the newest batch before the user leaves to pay. */
export function rememberCardPurchase(batches: VideoCardBatch[], quota: number) {
  const start: CardPurchaseStart = {
    lastBatchId: Math.max(0, ...batches.map((batch) => batch.id)),
    quota,
    at: Date.now(),
  }
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(start))
  } catch {
    // Without storage the return page cannot tell what arrived; it still
    // shows the cards.
  }
}

export function readCardPurchase(now: number): CardPurchaseStart | null {
  try {
    const parsed: unknown = JSON.parse(
      window.sessionStorage.getItem(STORAGE_KEY) ?? 'null'
    )
    if (!parsed || typeof parsed !== 'object') return null
    const start = parsed as CardPurchaseStart
    if (
      typeof start.lastBatchId !== 'number' ||
      typeof start.quota !== 'number' ||
      typeof start.at !== 'number'
    ) {
      return null
    }
    return now - start.at < START_LIFETIME_MS ? start : null
  } catch {
    return null
  }
}

export function clearCardPurchase() {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // Nothing to clear.
  }
}

/** The bought batch, once it is in the account. */
export function arrivedBatch(
  batches: VideoCardBatch[],
  start: CardPurchaseStart
): VideoCardBatch | undefined {
  return batches.find(
    (batch) => batch.source === 'purchase' && batch.id > start.lastBatchId
  )
}
