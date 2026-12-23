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
import { expect, test } from 'vitest'

import type { VideoCardPoolItem } from '../../api'
import { counterpartModel, poolCardRange, productOfModel } from '../products'

const pool: VideoCardPoolItem[] = [
  { model: 'magi-flat', cards: 0, resolution_cards: { '1080p': 2 } },
  { model: 'muse-flat', cards: 0, resolution_cards: { '720p': 1, '4k': 0 } },
]
const models = [
  { name: 'kling', label: 'Kling 4.5' },
  { name: 'magi', label: 'MAGI-2' },
  { name: 'muse-flat', label: 'Muse Video 2 Flat' },
  { name: 'magi-flat', label: 'MAGI-2 Flat' },
]

test('a model outside the pool is a standard model, per video or not', () => {
  expect(productOfModel(pool, 'magi-flat')).toBe('cards')
  expect(productOfModel(pool, 'gemini-omni')).toBe('standard')
})

test('changing product keeps to the model of the same official name', () => {
  expect(counterpartModel(models, pool, models[3], 'standard')?.name).toBe(
    'magi'
  )
  expect(counterpartModel(models, pool, models[1], 'cards')?.name).toBe(
    'magi-flat'
  )
})

test('without a model of the same name the first available one is taken', () => {
  const paused = [{ ...models[2], unavailable: true }, models[3]]
  expect(counterpartModel(paused, pool, models[0], 'cards')?.name).toBe(
    'magi-flat'
  )
  expect(counterpartModel(paused, pool, models[0], 'standard')).toBeUndefined()
})

test('the card range leaves out resolutions not on offer', () => {
  expect(poolCardRange(pool)).toEqual({ min: 1, max: 2 })
  expect(poolCardRange([])).toBeNull()
})
