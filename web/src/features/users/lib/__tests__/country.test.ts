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

import { toIntlLocale } from '@/i18n/languages'

import { formatRegisterCountry, registerCountryFlag } from '../country'

describe('formatRegisterCountry', () => {
  it('names the country in each interface language after toIntlLocale', () => {
    expect(formatRegisterCountry('JP', toIntlLocale('en'))).toBe('Japan')
    expect(formatRegisterCountry('JP', toIntlLocale('zhCN'))).toBe('日本')
    expect(formatRegisterCountry('TW', toIntlLocale('zhTW'))).toBe('台灣')
    expect(formatRegisterCountry('de', toIntlLocale('fr'))).toBe('Allemagne')
  })

  it('returns an empty string when no country was recorded', () => {
    expect(formatRegisterCountry(undefined, 'en')).toBe('')
    expect(formatRegisterCountry('  ', 'en')).toBe('')
  })

  it('labels Cloudflare Tor exits instead of an unknown region', () => {
    expect(formatRegisterCountry('T1', 'en')).toBe('Tor')
  })

  it('falls back to the code for an invalid locale', () => {
    expect(formatRegisterCountry('JP', 'not a locale')).toBe('JP')
  })
})

describe('registerCountryFlag', () => {
  it('returns the flag of a recorded country in either letter case', () => {
    expect(registerCountryFlag('JP')).toBe('🇯🇵')
    expect(registerCountryFlag('us')).toBe('🇺🇸')
  })

  it('returns no flag for a missing, unknown or Tor country', () => {
    for (const code of [undefined, '', 'XX', 'T1']) {
      expect(registerCountryFlag(code)).toBe('')
    }
  })
})
