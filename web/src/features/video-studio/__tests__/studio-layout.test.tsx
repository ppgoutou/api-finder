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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useAuthStore } from '@/stores/auth-store'

import { VideoStudio } from '..'

vi.mock('@tanstack/react-router', () => ({
  useSearch: () => ({}),
  useNavigate: () => vi.fn(),
}))

vi.mock('../components/composer', () => ({ Composer: () => null }))
vi.mock('../components/image-composer', () => ({ ImageComposer: () => null }))
vi.mock('../components/works-list', () => ({ WorksList: () => null }))
vi.mock('../components/gallery-list', () => ({ GalleryList: () => null }))
vi.mock('../components/image-works-list', () => ({
  ImageWorksList: () => null,
}))

function signInWith(usedQuota: number) {
  const state = useAuthStore.getState()
  useAuthStore.setState({
    auth: {
      ...state.auth,
      user: { id: 7, role: 1, used_quota: usedQuota } as never,
    },
  })
}

function renderStudio() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <VideoStudio />
    </QueryClientProvider>
  )
}

afterEach(() => {
  const state = useAuthStore.getState()
  useAuthStore.setState({ auth: { ...state.auth, user: null } })
})

describe('first visit before any charge', () => {
  it('opens the gallery under the composer and states the price, refund and keeping rules', () => {
    signInWith(0)
    renderStudio()

    expect(screen.getByRole('tab', { name: 'Gallery' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    const rules = screen.getByRole('list', { name: 'How creating works' })
    expect(rules).toHaveTextContent('The price shows before you generate')
    expect(rules).toHaveTextContent('Failed videos are refunded automatically')
    expect(rules).toHaveTextContent('Videos are kept for 15 days')
  })

  it('opens my videos without the rules once the account has been charged', () => {
    signInWith(800)
    renderStudio()

    expect(screen.getByRole('tab', { name: 'My videos' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    expect(
      screen.queryByRole('list', { name: 'How creating works' })
    ).not.toBeInTheDocument()
  })
})

describe('video studio layout', () => {
  it('scrolls the page body inside the clipped main area when works overflow', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <VideoStudio />
      </QueryClientProvider>
    )

    const main = screen.getByRole('main')
    const body = main.firstElementChild
    expect(main).toHaveClass('overflow-hidden')
    expect(body).toHaveClass('min-h-0', 'flex-1', 'overflow-y-auto')
    expect(body).toContainElement(
      screen.getByRole('tab', { name: 'My videos' })
    )
    expect(body).toContainElement(screen.getByRole('tab', { name: 'Gallery' }))
  })
  it('widens the works area on large screens while capping the composer width', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <VideoStudio />
      </QueryClientProvider>
    )

    const page = screen.getByRole('main').firstElementChild?.firstElementChild
    const composer = screen.getByRole('heading', { level: 1 }).parentElement
    expect(page).toHaveClass('max-w-[1800px]')
    expect(composer?.lastElementChild).toHaveClass('w-full', 'max-w-5xl')
  })
  it('points short-drama makers to PX Show in a new tab under the heading', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <VideoStudio />
      </QueryClientProvider>
    )

    const link = screen.getByRole('link', { name: /PX Show/ })
    const url = new URL(link.getAttribute('href') ?? '')
    expect(url.origin).toBe('https://www.pxshow.com')
    expect(url.searchParams.get('utm_medium')).toBe('studio')
    expect(link).toHaveAttribute('target', '_blank')
    expect(screen.getByRole('heading', { level: 1 }).nextElementSibling).toBe(
      link
    )
  })
})
