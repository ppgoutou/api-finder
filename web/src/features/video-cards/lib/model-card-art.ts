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

/** What moves behind a company's logo. */
export type ModelCardEffect =
  | 'orbit'
  | 'sand'
  | 'ribbon'
  | 'equalizer'
  | 'swirl'
  | 'ripple'
  | 'pixels'
  | 'glow'

export interface ModelCardBrand {
  /** The company behind the model, by the name it uses in English. */
  company: string
  /** Icon name of the company's logo. */
  logo: string
  /** Width of the logo as a share of the card's width. */
  logoSize: number
  effect: ModelCardEffect
}

const GOOGLE: ModelCardBrand = {
  company: 'Google',
  logo: 'Gemini.Color',
  logoSize: 0.293,
  effect: 'orbit',
}
const SAND_AI: ModelCardBrand = {
  company: 'Sand.ai',
  logo: 'SandAI',
  logoSize: 0.282,
  effect: 'sand',
}
const META: ModelCardBrand = {
  company: 'Meta',
  logo: 'Meta.Color',
  logoSize: 0.382,
  effect: 'ribbon',
}
const BYTEDANCE: ModelCardBrand = {
  company: 'ByteDance',
  logo: 'ByteDance.Color',
  logoSize: 0.307,
  effect: 'equalizer',
}
const KLING: ModelCardBrand = {
  company: 'Kling AI',
  logo: 'Kling.Color',
  logoSize: 0.304,
  effect: 'swirl',
}
const ALIBABA: ModelCardBrand = {
  company: 'Alibaba',
  logo: 'Alibaba.Color',
  logoSize: 0.357,
  effect: 'ripple',
}
const PIXVERSE: ModelCardBrand = {
  company: 'PixVerse',
  logo: 'PixVerse.Color',
  logoSize: 0.279,
  effect: 'pixels',
}

/** Companies by the icon their models carry in the catalog. */
const BRAND_BY_ICON: Record<string, ModelCardBrand> = {
  Gemini: GOOGLE,
  Google: GOOGLE,
  SandAI: SAND_AI,
  Meta: META,
  MetaAI: META,
  ByteDance: BYTEDANCE,
  Doubao: BYTEDANCE,
  Jimeng: BYTEDANCE,
  Kling: KLING,
  Alibaba: ALIBABA,
  Bailian: ALIBABA,
  Qwen: ALIBABA,
  Wan: ALIBABA,
  PixVerse: PIXVERSE,
}

/**
 * The company a model comes from and how its card looks. A company without a
 * look of its own keeps the model's icon.
 */
export function modelCardBrand(icon?: string): ModelCardBrand {
  return (
    BRAND_BY_ICON[icon?.split('.')[0] ?? ''] ?? {
      company: '',
      logo: icon ?? '',
      logoSize: 0.28,
      effect: 'glow',
    }
  )
}

/**
 * The vendor's name of a model, without the word the site adds to tell its own
 * per-video line apart, such as "Flat" in "Seedance 2.5 Flat".
 */
export function officialModelName(label: string): string {
  return label.trim().replace(/[\s-]+(?:flat|stable)$/i, '')
}

/** The companies behind some models by their icons, each once. */
export function cardCompanies(
  icons: readonly (string | undefined)[]
): ModelCardBrand[] {
  const companies = new Map<string, ModelCardBrand>()
  for (const icon of icons) {
    const brand = modelCardBrand(icon)
    if (brand.logo) companies.set(brand.logo, brand)
  }
  return [...companies.values()]
}

/**
 * The series a model belongs to: its name without the version and what follows
 * it, such as "Seedance" for "Seedance 2.0 Fast", or the "Prime" of a tier.
 */
export function modelFamily(label: string): string {
  const name = officialModelName(label)
  return name.replace(/[\s-]*(?:(?:\bv)?\d.*|\sprime)$/i, '') || name
}
