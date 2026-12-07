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
import { afterEach, describe, expect, it } from 'vitest'

import {
  readKitAccess,
  saveKitAccess,
  verifiedPostUrl,
} from '../lib/kit-access'

describe('verifiedPostUrl', () => {
  it.each([
    'https://x.com/APIfinder_AI/status/1865000000000000000',
    'https://twitter.com/apifinder_ai/status/1865000000000000000?s=20',
    'https://mobile.x.com/APIfinder_AI/status/1865000000000000000/photo/1',
    '  https://www.x.com/APIfinder_AI/statuses/1865000000000000000  ',
  ])('accepts a post by the kit account: %s', (link) => {
    expect(verifiedPostUrl(link)).toBe(
      'https://x.com/APIfinder_AI/status/1865000000000000000'
    )
  })

  it.each([
    ['another account', 'https://x.com/someone/status/1865000000000000000'],
    ['the profile page', 'https://x.com/APIfinder_AI'],
    ['another site', 'https://example.com/APIfinder_AI/status/1'],
    ['a look-alike host', 'https://x.com.evil.test/APIfinder_AI/status/1'],
    ['not a link', 'APIfinder_AI/status/1'],
    ['a script link', 'javascript:alert(1)'],
  ])('rejects %s', (_label, link) => {
    expect(verifiedPostUrl(link)).toBeNull()
  })
})

describe('kit access storage', () => {
  afterEach(() => window.localStorage.clear())

  it('keeps each user progress apart', () => {
    saveKitAccess(1, { stage: 3, done: ['hook'] })

    expect(readKitAccess(1)).toEqual({ stage: 3, done: ['hook'] })
    expect(readKitAccess(2)).toEqual({ stage: 0, done: [] })
  })

  it('starts over when the stored progress is unreadable', () => {
    window.localStorage.setItem('ugc-kit:v1:1', '{"stage":9,"done":"x"}')

    expect(readKitAccess(1)).toEqual({ stage: 0, done: [] })
  })
})
