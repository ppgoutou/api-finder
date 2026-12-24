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
import { describe, expect, it } from 'vitest'

import { promptGuide, promptLength } from '../lib/prompt-guide'

describe('promptGuide', () => {
  it.each([
    ['C-seedance-2.0', 8000, /^Seedance/],
    ['sd-2.0-线路1', 8000, /^Seedance/],
    ['D-sd2.5-G3-1', 8000, /^Seedance/],
    ['D-wan-3.0-P', 8000, /^Wan/],
    ['wan3-YH', 8000, /^Wan/],
    ['happywan-YH', 10000, /^Wan/],
    ['wan2.5-i2v', 5000, /^Wan/],
    ['magi-2-MF', 5000, undefined],
    ['nanobanana-2-MF', 5000, undefined],
    ['muse-video-2-x-MF', 25000, undefined],
    ['muse-video-2-MF', 5000, undefined],
    ['H-MiniMax-H3-Fast', 2000, /^MiniMax/],
    ['A-seedream-5.0-pro-P', 5000, undefined],
    ['seedream-5.5-MF', 1900, undefined],
    [undefined, 5000, undefined],
  ])(
    'maps %s to a %i-character limit with its family hint',
    (name, max, hint) => {
      const guide = promptGuide(name)
      expect(guide.maxLength).toBe(max)
      if (hint) expect(guide.hint).toMatch(hint)
      else expect(guide.hint).toBeUndefined()
    }
  )

  it('takes the limit the pricing list states over the family limit', () => {
    const guide = promptGuide('seedance-2.0-fast-YH', 4000)
    expect(guide.maxLength).toBe(4000)
    expect(guide.hint).toMatch(/^Seedance/)
  })

  it('counts a prompt in Unicode characters after trimming, as the gateway does', () => {
    expect(promptLength('  猫😀a  ')).toBe(3)
  })
})
