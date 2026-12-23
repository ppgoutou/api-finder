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
import i18next from 'i18next'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { HomePlaybackProvider } from '../components/home-playback'
import { VideoHero } from '../components/sections/video-hero'

vi.mock('@tanstack/react-router', () => ({
  Link: (props: { to: string; className?: string; children: ReactNode }) => (
    <a href={props.to} className={props.className}>
      {props.children}
    </a>
  ),
}))

describe('home hero eyebrow', () => {
  it('announces Seedance 2.6 with a NEW tag and the model name highlighted', () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: { success: true, data: [] },
    })
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    render(
      <QueryClientProvider client={client}>
        <HomePlaybackProvider>
          <VideoHero />
        </HomePlaybackProvider>
      </QueryClientProvider>
    )

    const modelName = screen.getByText('Seedance 2.6')
    expect(modelName.tagName).toBe('STRONG')
    const eyebrow = modelName.closest('p')
    expect(eyebrow).toHaveTextContent(
      'Seedance 2.6 is live · up to 30 seconds per clip'
    )
    expect(eyebrow).toHaveTextContent(/^New/)
    expect(screen.queryByText(/Seedance 2\.5/)).toBeNull()
  })

  it('gives the hero copy exactly the bottom third of the screen', () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: { success: true, data: [] },
    })
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    render(
      <QueryClientProvider client={client}>
        <HomePlaybackProvider>
          <VideoHero />
        </HomePlaybackProvider>
      </QueryClientProvider>
    )

    // Every size in the copy block is in em of the block's base size, which
    // is worked out from the same third of the screen.
    const copy = screen.getByRole('heading', { level: 1 }).parentElement
    expect(copy).toHaveClass('h-[calc(100svh/3)]', 'justify-between')
  })

  it.each([
    { name: 'a guest', isAuthenticated: false, href: '/sign-up' },
    { name: 'a signed-in user', isAuthenticated: true, href: '/keys' },
  ])(
    'offers $name an API key next to the create button',
    ({ isAuthenticated, href }) => {
      vi.spyOn(api, 'get').mockResolvedValue({
        data: { success: true, data: [] },
      })
      const client = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      })
      render(
        <QueryClientProvider client={client}>
          <HomePlaybackProvider>
            <VideoHero isAuthenticated={isAuthenticated} />
          </HomePlaybackProvider>
        </QueryClientProvider>
      )

      expect(
        screen.getByRole('heading', {
          level: 1,
          name: 'Turn one sentence into cinematic video',
        })
      ).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Get API key' })).toHaveAttribute(
        'href',
        href
      )
    }
  )

  it.each([
    ['en', 'text-[min(5vw,max(1.5rem,4.8svh),3.5rem)]'],
    ['ru', 'text-[min(3.8vw,max(1.375rem,3.9svh),2.75rem)]'],
    ['zhCN', 'whitespace-nowrap'],
    ['ja', 'text-[min(7vw,max(1.5rem,4.6svh),3.25rem)]'],
  ])('sizes the %s headline to fit two lines or fewer', async (code, size) => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: { success: true, data: [] },
    })
    const previous = i18next.language
    await i18next.changeLanguage(code)
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    render(
      <QueryClientProvider client={client}>
        <HomePlaybackProvider>
          <VideoHero />
        </HomePlaybackProvider>
      </QueryClientProvider>
    )

    expect(screen.getByRole('heading', { level: 1 })).toHaveClass(size)
    await i18next.changeLanguage(previous)
  })
})
