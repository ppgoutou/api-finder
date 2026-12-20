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
import { render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Footer } from '../footer'

vi.mock('@tanstack/react-router', () => ({
  Link: (props: { to: string; className?: string; children: ReactNode }) => (
    <a href={props.to} className={props.className}>
      {props.children}
    </a>
  ),
}))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'en', resolvedLanguage: 'en' },
  }),
}))
vi.mock('@/hooks/use-top-nav-links', () => ({
  useTopNavLinks: (options?: { includeAbout?: boolean }) => [
    { title: 'Home', href: '/' },
    { title: 'Model Square', href: '/pricing' },
    { title: 'Docs', href: 'https://example.com/docs', external: true },
    { title: 'Invite', href: '/affiliate' },
    ...(options?.includeAbout ? [{ title: 'About', href: '/about' }] : []),
  ],
}))

const site = vi.hoisted(() => ({
  footerHtml: '',
  status: {} as Record<string, boolean>,
}))
vi.mock('@/hooks/use-system-config', () => ({
  useSystemConfig: () => ({
    systemName: 'API-Finder',
    logo: '',
    footerHtml: site.footerHtml,
    demoSiteEnabled: false,
  }),
}))
vi.mock('@/hooks/use-status', () => ({
  useStatus: () => ({ status: site.status }),
}))

afterEach(() => {
  site.footerHtml = ''
  site.status = {}
})

describe('Footer', () => {
  it('lists the header pages except home, plus About, under Product', () => {
    render(<Footer />)

    const product = screen.getByText('Product').parentElement as HTMLElement
    const links = within(product).getAllByRole('link')

    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/pricing',
      'https://example.com/docs',
      '/affiliate',
      '/about',
    ])
    expect(links[1]).toHaveAttribute('target', '_blank')
  })

  it('shows only the legal pages enabled in settings', () => {
    site.status = { privacy_policy_enabled: true }

    render(<Footer />)

    const legal = screen.getByText('Legal').parentElement as HTMLElement
    expect(within(legal).getAllByRole('link')).toHaveLength(1)
    expect(
      within(legal).getByRole('link', { name: 'Privacy Policy' })
    ).toHaveAttribute('href', '/privacy-policy')
  })

  it('hides the legal column when no legal page is enabled', () => {
    render(<Footer />)

    expect(screen.queryByText('Legal')).not.toBeInTheDocument()
  })

  it('splits admin footer text into copyright, partner links and service icons', () => {
    site.footerHtml = [
      '© 2026 API-Finder',
      'Partner: PX Show https://www.pxshow.com/',
      'https://t.me/APIFinder_Support',
      'team@example.com',
    ].join('\n')

    render(<Footer />)

    expect(screen.getByText('© 2026 API-Finder')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /PX Show/ })).toHaveAttribute(
      'href',
      'https://www.pxshow.com/'
    )
    expect(
      screen.getByRole('link', { name: 'team@example.com' })
    ).toHaveAttribute('href', 'mailto:team@example.com')
    expect(screen.getAllByRole('link', { name: /Telegram/ })).toHaveLength(1)
  })

  it('falls back to the default copyright without admin footer text', () => {
    render(<Footer />)

    expect(
      screen.getByText(/API-Finder\. footer\.defaultCopyright/)
    ).toBeInTheDocument()
  })

  it('does not show the upstream project copyright line in the bottom row', () => {
    render(<Footer />)

    expect(
      screen.queryByRole('link', { name: 'New API' })
    ).not.toBeInTheDocument()
  })

  it('keeps the large site name out of the accessibility tree', () => {
    render(<Footer />)

    expect(screen.getByTestId('footer-wordmark')).toHaveAttribute(
      'aria-hidden',
      'true'
    )
  })
})
