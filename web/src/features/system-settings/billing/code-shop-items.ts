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
/** The most cards one code may bring; the server checks the same bound. */
const MAX_CARDS = 10000

export type CodeShopRow = { price: string; cards: string; url: string }

/** What the admin is editing: codes for balance and codes for video cards. */
export type CodeShopDraft = { balance: CodeShopRow[]; cards: CodeShopRow[] }

type StoredItem = { price_cny: number; cards: number; url: string }

/** Reads the stored option; anything unreadable starts as an empty list. */
export function toCodeShopDraft(stored: string): CodeShopDraft {
  let items: StoredItem[] = []
  try {
    const parsed: unknown = JSON.parse(stored || '[]')
    if (Array.isArray(parsed)) items = parsed as StoredItem[]
  } catch {
    items = []
  }
  const draft: CodeShopDraft = { balance: [], cards: [] }
  for (const item of items) {
    const list = item.cards > 0 ? draft.cards : draft.balance
    list.push({
      price: String(item.price_cny),
      cards: item.cards > 0 ? String(item.cards) : '',
      url: item.url,
    })
  }
  return draft
}

function isHttpsLink(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

const isBlank = (row: CodeShopRow) =>
  !row.price.trim() && !row.cards.trim() && !row.url.trim()

/** The option to store, or what is missing. Rows left empty are dropped. */
export function fromCodeShopDraft(
  draft: CodeShopDraft
): { value: string } | { error: string } {
  const items: StoredItem[] = []
  for (const kind of ['balance', 'cards'] as const) {
    for (const row of draft[kind]) {
      if (isBlank(row)) continue
      const price = Number(row.price)
      const url = row.url.trim()
      if (!(price > 0) || !Number.isFinite(price) || !isHttpsLink(url)) {
        return {
          error:
            'Each shop product needs a price and a link that starts with https://',
        }
      }
      const cards = kind === 'cards' ? Number(row.cards) : 0
      if (
        kind === 'cards' &&
        (!Number.isInteger(cards) || cards < 1 || cards > MAX_CARDS)
      ) {
        return { error: 'Each video card product needs a number of cards' }
      }
      items.push({ price_cny: price, cards, url })
    }
  }
  return { value: JSON.stringify(items) }
}
