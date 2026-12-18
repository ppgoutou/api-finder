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
  'seedance 2.6': 'seedance-2-6',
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

/**
 * Covers of single models, which win over their category's cover. Models are
 * matched by name, case-insensitively and without a supplier suffix such as
 * "-YH", so a model keeps its cover when it moves to another supplier.
 */
export const MODEL_COVERS: Record<string, string> = {
  'kling-v4-image': 'kling-image',
  'midjourney-imagine': 'midjourney',
  'moss-image': 'moss-image',
  'muse-image': 'muse-image',
  'qwen-image-2.1-turbo': 'qwen-image',
}

/** The cover image of a single model, or undefined when it has none. */
export function modelCoverUrl(name: string): string | undefined {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/-[a-z]{2}$/, '')
  const key = MODEL_COVERS[base]
  return key ? `/pricing-covers/${key}.svg` : undefined
}

/** The cover image of a category, or undefined when it has none. */
export function categoryCoverUrl(name: string): string | undefined {
  const key = CATEGORY_COVERS[name.trim().toLowerCase()]
  return key ? `/pricing-covers/${key}.svg` : undefined
}

/**
 * Cover image URLs keyed by model name: the model's own cover, else the cover
 * of its first category that has one.
 */
export function modelCoversByName(
  categories: PricingCategory[]
): Map<string, string> {
  const result = new Map<string, string>()
  for (const category of categories) {
    const url = categoryCoverUrl(category.name)
    for (const name of category.models) {
      if (result.has(name)) continue
      const cover = modelCoverUrl(name) ?? url
      if (cover) result.set(name, cover)
    }
  }
  return result
}
