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

import { modelCardLook, officialModelName } from '../model-card-art'

describe('officialModelName', () => {
  test.each([
    ['Seedance 2.5 Flat', 'Seedance 2.5'],
    ['Seedance 2.5 Stable', 'Seedance 2.5'],
    ['Gemini Omni 1.2 Flash', 'Gemini Omni 1.2 Flash'],
    ['MAGI-2', 'MAGI-2'],
    ['Stable Video 3', 'Stable Video 3'],
  ])('shows %s as %s', (label, expected) => {
    expect(officialModelName(label)).toBe(expected)
  })
})

describe('modelCardLook', () => {
  test('keeps the drawing over the whole card for every cover', () => {
    for (const cover of [
      undefined,
      '/pricing-covers/gemini-omni.svg',
      '/pricing-covers/magi-2.svg',
      '/pricing-covers/muse-video.svg',
      '/pricing-covers/seedance-2-5.svg',
      '/pricing-covers/wan-3.svg',
    ]) {
      const { left, top, width, height } = modelCardLook(cover).image
      expect(Number.parseFloat(left)).toBeLessThanOrEqual(0)
      expect(Number.parseFloat(top)).toBeLessThanOrEqual(0)
      expect(Number.parseFloat(left) + Number.parseFloat(width)).toBeGreaterThanOrEqual(100)
      expect(Number.parseFloat(top) + Number.parseFloat(height)).toBeCloseTo(100, 1)
    }
  })

  test('gives a model without its own colours the default ones', () => {
    expect(modelCardLook('/pricing-covers/wan-3.svg').colors).toEqual(
      modelCardLook(undefined).colors
    )
  })
})
