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
import type { PricingCategory } from '../types'

/**
 * Animated atmosphere art for the top of model cards, one per category.
 * The files live in public/pricing-covers and are drawn by
 * scripts/pricing-covers/generate.py. Categories are matched by name,
 * case-insensitively, so the art follows a category across environments.
 */
export const CATEGORY_COVERS: Record<string, string> = {
  'seedance 2.0': 'seedance-2-0',
  'seedance 2.5': 'seedance-2-5',
  'seedance 2.5 flash': 'seedance-2-5-flash',
  'muse video': 'muse-video',
  pixverse: 'pixverse',
  happywan: 'happywan',
  'kling 4.5': 'kling',
  'magi-2': 'magi-2',
  'wan 3.0': 'wan-3',
  'gemini omni': 'gemini-omni',
  'nano banana': 'nano-banana',
  'seedream 5.5': 'seedream',
  'gpt-image': 'gpt-image',
  'other image': 'other-image',
  'chat models': 'chat',
}

/** The cover image of a category, or undefined when it has none. */
export function categoryCoverUrl(name: string): string | undefined {
  const key = CATEGORY_COVERS[name.trim().toLowerCase()]
  return key ? `/pricing-covers/${key}.svg` : undefined
}

/** Cover image URLs keyed by model name, from each model's first category. */
export function modelCoversByName(
  categories: PricingCategory[]
): Map<string, string> {
  const result = new Map<string, string>()
  for (const category of categories) {
    const url = categoryCoverUrl(category.name)
    if (!url) continue
    for (const name of category.models) {
      if (!result.has(name)) result.set(name, url)
    }
  }
  return result
}
