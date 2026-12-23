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
import { describe, expect, test } from 'vitest'

import type { VideoCardBatch, VideoCardPoolItem } from '../../api'
import {
  cardsForVideo,
  cardValueQuota,
  formatCardDate,
  lowestCardsForModel,
  nextExpiringBatch,
} from '../cards'

const pool: VideoCardPoolItem[] = [
  { model: 'flat', cards: 2, resolution_cards: { '1080p': 3, '4k': 0 } },
  { model: 'closed', cards: 0, resolution_cards: { '720p': 1 } },
  { model: 'broken', cards: 99 },
]

function batch(id: number, remaining: number, expiresAt: number) {
  return {
    id,
    source: 'gift',
    web_only: false,
    total: 5,
    remaining,
    expires_at: expiresAt,
    created_at: 1,
  } satisfies VideoCardBatch
}

describe('cardsForVideo', () => {
  test.each([
    ['flat', '720p', 2],
    ['flat', '', 2],
    ['flat', '1080P', 3],
    ['flat', '4k', null],
    ['closed', '720p', 1],
    ['closed', '1080p', null],
    ['broken', '720p', null],
    ['unknown', '720p', null],
  ] as const)('%s at %s costs %p', (model, resolution, expected) => {
    expect(cardsForVideo(pool, model, resolution)).toBe(expected)
  })
})

test('cardValueQuota goes by the pack with the lowest price per card', () => {
  const pack = { price_cny: 1, price_usd: 1 }
  expect(
    cardValueQuota([
      { ...pack, cards: 10, quota: 1000 },
      { ...pack, cards: 30, quota: 2400 },
    ])
  ).toBe(80)
  expect(cardValueQuota([])).toBeNull()
})

describe('lowestCardsForModel', () => {
  test('takes the cheapest offered resolution', () => {
    expect(lowestCardsForModel(pool[0], ['720p', '1080p', '4k'])).toBe(2)
    expect(lowestCardsForModel(pool[1], ['720p', '1080p'])).toBe(1)
  })

  test('falls back to the default when the model lists no resolution', () => {
    expect(lowestCardsForModel(pool[0], [])).toBe(2)
    expect(lowestCardsForModel(pool[1], [])).toBeNull()
  })
})

describe('nextExpiringBatch', () => {
  test('skips empty batches and picks the earliest date', () => {
    const batches = [batch(1, 3, 900), batch(2, 0, 100), batch(3, 1, 500)]
    expect(nextExpiringBatch(batches)?.id).toBe(3)
    expect(nextExpiringBatch([batch(2, 0, 100)])).toBeNull()
  })
})

test('formatCardDate prints the local date with dots', () => {
  const stamp = new Date(2027, 2, 2, 12).getTime() / 1000
  expect(formatCardDate(stamp)).toBe('2027.03.02')
})
