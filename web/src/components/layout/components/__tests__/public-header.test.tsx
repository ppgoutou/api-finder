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
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { PublicHeader } from '../public-header'

vi.mock('@tanstack/react-router', () => ({
  Link: (props: { to: string; className?: string; children: ReactNode }) => (
    <a href={props.to} className={props.className}>
      {props.children}
    </a>
  ),
  useNavigate: () => vi.fn(),
  useRouterState: () => ({ location: { pathname: '/' } }),
}))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))
vi.mock('@/hooks/use-top-nav-links', () => ({
  useTopNavLinks: () => [
    { title: 'Model Square', href: '/pricing' },
    { title: 'Fun video cards', href: '/video-cards', badge: 'Beta' },
    { title: 'Docs', href: 'https://example.com/docs', external: true },
  ],
}))
const siteConfig = vi.hoisted(() => ({ systemName: 'API-Finder' }))
vi.mock('@/hooks/use-system-config', () => ({
  useSystemConfig: () => ({
    systemName: siteConfig.systemName,
    logo: '',
    loading: false,
    logoLoaded: true,
  }),
}))
vi.mock('@/hooks/use-notifications', () => ({
  useNotifications: () => ({}),
}))
vi.mock('@/stores/auth-store', () => ({
  useAuthStore: () => ({ auth: { user: null } }),
}))
vi.mock('@/components/language-switcher', () => ({
  LanguageSwitcher: () => null,
}))
vi.mock('@/components/notification-popover', () => ({
  NotificationPopover: () => null,
}))
vi.mock('@/components/profile-dropdown', () => ({
  ProfileDropdown: () => null,
}))
vi.mock('@/features/membership', () => ({
  VipHeaderChip: () => null,
}))
vi.mock('@/features/video-cards/components/video-card-header-chip', () => ({
  VideoCardHeaderChip: () => null,
}))
vi.mock('@/features/system-update/system-update-action', () => ({
  SystemUpdateAction: () => null,
}))
vi.mock('../header-logo', () => ({ HeaderLogo: () => null }))

const holiday = vi.hoisted(() => ({ theme: null as 'christmas' | null }))
vi.mock('@/hooks/use-holiday-theme', () => ({
  useHolidayTheme: () => holiday.theme,
}))

describe('PublicHeader desktop navigation', () => {
  it.each([
    ['internal', 'Model Square'],
    ['external', 'Docs'],
  ])(
    'keeps the full %s link label when the header runs out of space',
    (_kind, label) => {
      render(<PublicHeader />)

      // The first match is the desktop link; the mobile overlay renders the second.
      const link = screen.getAllByRole('link', { name: label })[0]

      expect(link).not.toHaveClass('truncate')
      expect(link).toHaveClass('shrink-0', 'whitespace-nowrap')
    }
  )
})

describe('PublicHeader link marks', () => {
  it("shows a link's mark beside its title on desktop and in the phone menu", () => {
    render(<PublicHeader />)

    const links = screen.getAllByRole('link', { name: /Fun video cards/ })
    expect(links).toHaveLength(2)
    for (const link of links) {
      expect(link).toHaveTextContent('Fun video cardsBeta')
    }
    expect(
      screen.getAllByRole('link', { name: 'Model Square' })[0]
    ).not.toHaveTextContent('Beta')
  })
})

describe('PublicHeader announcement bar', () => {
  afterEach(() => {
    window.scrollY = 0
  })

  it('links the announcement text to its page when the bar has a link', () => {
    render(
      <PublicHeader
        announcements={[{ text: 'Seedance 2.5 is live', href: '/pricing' }]}
      />
    )

    expect(
      screen.getByRole('link', { name: 'Seedance 2.5 is live' })
    ).toHaveAttribute('href', '/pricing')
  })

  it('shows the announcement as plain text when the bar has no link', () => {
    render(
      <PublicHeader
        announcements={[{ text: 'Maintenance tonight', href: '' }]}
      />
    )

    expect(screen.getByText('Maintenance tonight')).toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: 'Maintenance tonight' })
    ).not.toBeInTheDocument()
  })

  it('hides the announcement once the page scrolls', () => {
    render(
      <PublicHeader
        announcements={[{ text: 'Seedance 2.5 is live', href: '/pricing' }]}
      />
    )

    act(() => {
      window.scrollY = 200
      fireEvent.scroll(window)
    })

    expect(screen.queryByText('Seedance 2.5 is live')).not.toBeInTheDocument()
  })

  it('takes turns between messages every few seconds', () => {
    vi.useFakeTimers()
    try {
      render(
        <PublicHeader
          announcements={[
            { text: 'Seedance 2.5 is live', href: '/pricing' },
            { text: 'MAGI-2 is live', href: '' },
          ]}
        />
      )

      expect(screen.getByText('Seedance 2.5 is live')).toBeInTheDocument()
      act(() => vi.advanceTimersByTime(5000))
      expect(screen.getByText('MAGI-2 is live')).toBeInTheDocument()
      expect(screen.queryByText('Seedance 2.5 is live')).not.toBeInTheDocument()
      act(() => vi.advanceTimersByTime(5000))
      expect(screen.getByText('Seedance 2.5 is live')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('PublicHeader holiday theme', () => {
  afterEach(() => {
    holiday.theme = null
  })

  it('keeps the brand colours on the announcement bar outside the holiday dates', () => {
    render(<PublicHeader announcements={[{ text: 'Sale', href: '' }]} />)

    const bar = screen.getByText('Sale').closest('.pointer-events-auto')
    expect(bar).toHaveClass('bg-brand')
    expect(bar).not.toHaveClass('holiday-announcement')
  })

  it('turns the announcement bar warm while the Christmas theme is on', () => {
    holiday.theme = 'christmas'
    render(<PublicHeader announcements={[{ text: 'Sale', href: '' }]} />)

    const bar = screen.getByText('Sale').closest('.pointer-events-auto')
    expect(bar).toHaveClass('holiday-announcement')
    expect(bar).not.toHaveClass('bg-brand')
  })
})

describe('PublicHeader site name', () => {
  afterEach(() => {
    siteConfig.systemName = 'API-Finder'
  })

  it('draws the API-Finder wordmark instead of plain text when the site is API-Finder', () => {
    render(<PublicHeader />)

    const wordmark = screen.getByRole('img', { name: 'API-Finder' })
    expect(wordmark.tagName.toLowerCase()).toBe('svg')
    expect(wordmark.closest('a')).toHaveAttribute('href', '/')
  })

  it('keeps a custom site name as text when the site is renamed', () => {
    siteConfig.systemName = 'My Gateway'
    render(<PublicHeader />)

    expect(screen.getByText('My Gateway')).toBeInTheDocument()
    expect(
      screen.queryByRole('img', { name: 'API-Finder' })
    ).not.toBeInTheDocument()
  })
})
