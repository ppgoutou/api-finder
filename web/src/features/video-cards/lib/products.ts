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
import type { VideoCardPoolItem } from '../api'
import { lowestCardsForModel } from './cards'
import { officialModelName } from './model-card-art'

/**
 * The two products an account in the card pool chooses from, told apart by
 * what pays: standard models take balance, the pool's models take video cards.
 */
export type ModelProduct = 'standard' | 'cards'

export function productOfModel(
  pool: readonly VideoCardPoolItem[],
  model: string
): ModelProduct {
  return pool.some((item) => item.model === model) ? 'cards' : 'standard'
}

/**
 * The model to open when changing to the other product: the one sold there
 * under the same name, else the first one available.
 */
export function counterpartModel<
  T extends { name: string; label?: string; unavailable?: boolean },
>(
  models: readonly T[],
  pool: readonly VideoCardPoolItem[],
  current: T | undefined,
  product: ModelProduct
): T | undefined {
  const nameOf = (model: T) => officialModelName(model.label ?? model.name)
  const offered = models.filter(
    (model) =>
      !model.unavailable && productOfModel(pool, model.name) === product
  )
  return (
    offered.find((model) => current && nameOf(model) === nameOf(current)) ??
    offered[0]
  )
}

/** The fewest and the most cards one video takes in the pool, or null. */
export function poolCardRange(
  pool: readonly VideoCardPoolItem[]
): { min: number; max: number } | null {
  const counts = pool.flatMap((item) => {
    const listed = Object.values(item.resolution_cards ?? {})
    const lowest = lowestCardsForModel(item, [])
    return [...listed, lowest ?? 0].filter((count) => count > 0)
  })
  if (counts.length === 0) return null
  return { min: Math.min(...counts), max: Math.max(...counts) }
}
