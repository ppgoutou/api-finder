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
import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { useTopNavLinks } from '../use-top-nav-links'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))
vi.mock('@/hooks/use-status', () => ({
  useStatus: () => ({ status: {} }),
}))
vi.mock('@/stores/auth-store', () => ({
  useAuthStore: () => ({ auth: { user: null } }),
}))

const videoCards = vi.hoisted(() => ({ open: false, testing: true }))
vi.mock('@/features/video-cards/hooks/use-video-cards', () => ({
  useVideoCards: () => videoCards,
}))

describe('useTopNavLinks', () => {
  it('keeps the model square and adds a beta video card entry for an account in the card pool', () => {
    const products = () =>
      renderHook(() => useTopNavLinks())
        .result.current.filter((link) =>
          ['/pricing', '/video-cards'].includes(link.href)
        )
        .map((link) => [link.title, link.href, link.badge])
    expect(products()).toEqual([['Model Square', '/pricing', undefined]])

    videoCards.open = true
    expect(products()).toEqual([
      ['Model Square', '/pricing', undefined],
      ['Video cards', '/video-cards', 'Beta'],
    ])
    videoCards.testing = false
    expect(products().at(-1)).toEqual([
      'Video cards',
      '/video-cards',
      undefined,
    ])
    videoCards.open = false
    videoCards.testing = true
  })

  it('ends the header with Q&A then Invite, without About', () => {
    const { result } = renderHook(() => useTopNavLinks())

    const hrefs = result.current.map((link) => link.href)
    expect(hrefs.slice(-2)).toEqual(['/faq', '/affiliate'])
    expect(result.current.at(-1)?.title).toBe('Invite')
    expect(hrefs).not.toContain('/about')
  })

  it('adds About after Invite for the footer', () => {
    const { result } = renderHook(() => useTopNavLinks({ includeAbout: true }))

    const hrefs = result.current.map((link) => link.href)
    expect(hrefs.slice(-3)).toEqual(['/faq', '/affiliate', '/about'])
  })
})
