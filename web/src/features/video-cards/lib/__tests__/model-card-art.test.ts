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

import {
  cardCompanies,
  modelCardBrand,
  modelFamily,
  officialModelName,
} from '../model-card-art'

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

describe('modelCardBrand', () => {
  test.each([
    ['Gemini.Color', 'Google'],
    ['SandAI', 'Sand.ai'],
    ['Meta.Color', 'Meta'],
    ['Doubao.Color', 'ByteDance'],
    ['Wan', 'Alibaba'],
  ])('puts a model with the icon %s under %s', (icon, company) => {
    expect(modelCardBrand(icon).company).toBe(company)
  })

  test('keeps the icon of a company without a look of its own', () => {
    expect(modelCardBrand('Hailuo.Color')).toMatchObject({
      company: '',
      logo: 'Hailuo.Color',
      effect: 'glow',
    })
    expect(modelCardBrand().logo).toBe('')
  })
})

describe('modelFamily', () => {
  test.each([
    ['Gemini Omni 1.2 Flash', 'Gemini Omni'],
    ['Seedance 2.0 Fast', 'Seedance'],
    ['Seedance 2.5 Flat', 'Seedance'],
    ['HappyWan Prime', 'HappyWan'],
    ['MAGI-2', 'MAGI'],
    ['PixVerse V7', 'PixVerse'],
    ['Wan3 Prime', 'Wan'],
    ['Muse Video 2', 'Muse Video'],
  ])('puts %s in the series %s', (label, family) => {
    expect(modelFamily(label)).toBe(family)
  })
})

test('cardCompanies names a company once however many models it has', () => {
  expect(
    cardCompanies([
      'Doubao.Color',
      'ByteDance.Color',
      'Wan',
      undefined,
      'Bailian.Color',
    ]).map((brand) => brand.company)
  ).toEqual(['ByteDance', 'Alibaba'])
})
