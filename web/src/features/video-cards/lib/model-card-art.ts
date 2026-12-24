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
  /** Colours running around the card's edge. */
  edge: string
  /** Colour of the light under the card as "r g b". */
  glow: string
}

const GOOGLE: ModelCardBrand = {
  company: 'Google',
  logo: 'Gemini.Color',
  logoSize: 0.293,
  effect: 'orbit',
  edge: '#3186ff, #f94543, #fabc12, #08b962, #3186ff',
  glow: '49 134 255',
}
const SAND_AI: ModelCardBrand = {
  company: 'Sand.ai',
  logo: 'SandAI',
  logoSize: 0.282,
  effect: 'sand',
  edge: '#fff1d6, #b98d52, #ecd6ae, #7a5a30, #fff1d6',
  glow: '200 160 100',
}
const META: ModelCardBrand = {
  company: 'Meta',
  logo: 'Meta.Color',
  logoSize: 0.382,
  effect: 'ribbon',
  edge: '#0082fb, #7cc4ff, #ffffff, #0064e0, #0082fb',
  glow: '0 130 251',
}
const BYTEDANCE: ModelCardBrand = {
  company: 'ByteDance',
  logo: 'ByteDance.Color',
  logoSize: 0.307,
  effect: 'equalizer',
  edge: '#78e6dc, #3c8cff, #e6fffb, #00c8d2, #78e6dc',
  glow: '0 200 210',
}
const KLING: ModelCardBrand = {
  company: 'Kling AI',
  logo: 'Kling.Color',
  logoSize: 0.304,
  effect: 'swirl',
  edge: '#fff959, #0df35e, #0bf2f9, #04a6f0, #fff959',
  glow: '13 243 94',
}
const ALIBABA: ModelCardBrand = {
  company: 'Alibaba',
  logo: 'Alibaba.Color',
  logoSize: 0.357,
  effect: 'ripple',
  edge: '#ffd9bf, #ff6003, #ffffff, #e65300, #ffd9bf',
  glow: '255 96 3',
}
const PIXVERSE: ModelCardBrand = {
  company: 'PixVerse',
  logo: 'PixVerse.Color',
  logoSize: 0.279,
  effect: 'pixels',
  edge: '#a78bfa, #f472b6, #ffffff, #7c3aed, #a78bfa',
  glow: '167 139 250',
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
 * look of its own keeps the model's icon, in the colours of the video card.
 */
export function modelCardBrand(icon?: string): ModelCardBrand {
  return (
    BRAND_BY_ICON[icon?.split('.')[0] ?? ''] ?? {
      company: '',
      logo: icon ?? '',
      logoSize: 0.28,
      effect: 'glow',
      edge: '#60a5fa, #a78bfa, #f0abfc, #67e8f9, #60a5fa',
      glow: '96 165 250',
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
