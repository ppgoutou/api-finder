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
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FileText, Key } from 'lucide-react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SidebarProvider } from '@/components/ui/sidebar'

import { NavGroup } from '../nav-group'

const location = vi.hoisted(() => ({ href: '/video-studio' }))

vi.mock('@tanstack/react-router', () => ({
  useLocation: (options: { select: (value: { href: string }) => string }) =>
    options.select(location),
  Link: (props: { to: string; children: ReactNode }) => (
    <a href={props.to}>{props.children}</a>
  ),
}))

const items = [
  { title: 'API Keys', url: '/keys', icon: Key },
  { title: 'Usage Logs', url: '/usage-logs/common', icon: FileText },
]

function renderGroup(defaultOpen: boolean) {
  render(
    <SidebarProvider>
      <NavGroup
        id='general'
        title='Developer'
        items={items}
        collapsible={{ defaultOpen }}
      />
    </SidebarProvider>
  )
}

beforeEach(() => {
  window.localStorage.clear()
  location.href = '/video-studio'
})

describe('foldable sidebar group', () => {
  it('starts folded when it should, opens from its heading and remembers it', async () => {
    renderGroup(false)

    const heading = screen.getByRole('button', { name: 'Developer' })
    expect(heading).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('API Keys')).not.toBeInTheDocument()

    await userEvent.click(heading)

    expect(heading).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('API Keys')).toBeInTheDocument()
    expect(window.localStorage.getItem('sidebar-group-open:general')).toBe('1')
  })

  it('starts open for someone who uses it', () => {
    renderGroup(true)

    expect(screen.getByText('Usage Logs')).toBeInTheDocument()
  })

  it("draws a link's tag after its title and keeps its count", () => {
    render(
      <SidebarProvider>
        <NavGroup
          title='Creation'
          items={[
            {
              title: 'Fun video cards',
              url: '/video-cards',
              tag: 'Beta',
              badge: '3',
            },
          ]}
        />
      </SidebarProvider>
    )

    const link = screen.getByRole('link', { name: /Fun video cards/ })
    expect(link).toHaveTextContent('Fun video cardsBeta3')
  })

  it('draws a NEW tag after the title of a link without a count', () => {
    render(
      <SidebarProvider>
        <NavGroup
          title='Creation'
          items={[
            {
              title: 'Video cards',
              url: '/video-cards',
              tag: 'NEW',
              tagTone: 'new',
            },
          ]}
        />
      </SidebarProvider>
    )

    const link = screen.getByRole('link', { name: /Video cards/ })
    expect(link).toHaveTextContent('Video cardsNEW')
  })

  it('stays open while one of its pages is shown', () => {
    location.href = '/keys'
    renderGroup(false)

    expect(screen.getByText('API Keys')).toBeInTheDocument()
  })
})
