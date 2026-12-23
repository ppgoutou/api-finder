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
/** Size of the drawings in public/pricing-covers. */
const COVER_WIDTH = 800
const COVER_HEIGHT = 352
/** Width over height of the card's face, the same as a bank card. */
const CARD_RATIO = 1.586

interface CardArt {
  /** Left and top edge of the part of the drawing the card shows. */
  crop: readonly [number, number]
  /** Colours running around the card's metal edge. */
  edge: string
  /** Darkest colour of the drawing as "r g b", used behind the text. */
  deep: string
  /** Colour of the light under the card as "r g b". */
  glow: string
}

/** Keyed by the drawing's file name; each crop keeps its subject off the text. */
const COVER_ART: Record<string, CardArt> = {
  'gemini-omni': {
    crop: [184, 20],
    edge: '#93c5fd, #c4b5fd, #ffffff, #60a5fa, #93c5fd',
    deep: '8 14 48',
    glow: '37 99 235',
  },
  'magi-2': {
    crop: [40, 6],
    edge: '#fde68a, #b45309, #fef3c7, #7c3aed, #fde68a',
    deep: '18 2 31',
    glow: '126 34 206',
  },
  'muse-video': {
    crop: [121, 34],
    edge: '#a5b4fc, #f0abfc, #ffffff, #67e8f9, #a5b4fc',
    deep: '11 8 32',
    glow: '79 70 229',
  },
  'seedance-2-5': {
    crop: [0, 0],
    edge: '#fecdd3, #fb923c, #fff1e0, #c084fc, #fecdd3',
    deep: '26 8 40',
    glow: '190 60 110',
  },
}

/** For a model whose drawing has no entry above, or that has no drawing. */
const DEFAULT_ART: CardArt = {
  crop: [121, 0],
  edge: '#60a5fa, #a78bfa, #f0abfc, #67e8f9, #60a5fa',
  deep: '11 15 31',
  glow: '37 99 235',
}

export interface ModelCardLook {
  /** CSS variables the pool-card styles read. */
  colors: Record<'--card-edge' | '--card-deep' | '--card-glow', string>
  /** Places the drawing so that only its crop is inside the card. */
  image: Record<'left' | 'top' | 'width' | 'height', string>
}

/** How the bank card of a model looks, going by its model plaza cover. */
export function modelCardLook(coverUrl?: string): ModelCardLook {
  const file = coverUrl?.match(/([^/]+)\.svg$/)?.[1] ?? ''
  const art = COVER_ART[file] ?? DEFAULT_ART
  const [x, y] = art.crop
  // The crop runs to the bottom of the drawing, so no empty strip shows.
  const height = COVER_HEIGHT - y
  const width = height * CARD_RATIO
  const percent = (value: number) => `${(value * 100).toFixed(3)}%`
  return {
    colors: {
      '--card-edge': art.edge,
      '--card-deep': art.deep,
      '--card-glow': art.glow,
    },
    image: {
      left: percent(-x / width),
      top: percent(-y / height),
      width: percent(COVER_WIDTH / width),
      height: percent(COVER_HEIGHT / height),
    },
  }
}

/**
 * The vendor's name of a model, without the word the site adds to tell its own
 * per-video line apart, such as "Flat" in "Seedance 2.5 Flat".
 */
export function officialModelName(label: string): string {
  return label.trim().replace(/[\s-]+(?:flat|stable)$/i, '')
}
