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
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { useStudioHandoff } from '@/stores/studio-handoff-store'

import { UseCases } from '../components/sections/use-cases'

vi.mock('@tanstack/react-router', () => ({
  Link: (props: {
    to: string
    className?: string
    onClick?: () => void
    children: ReactNode
  }) => (
    <a
      href={props.to}
      className={props.className}
      onClick={(event) => {
        event.preventDefault()
        props.onClick?.()
      }}
    >
      {props.children}
    </a>
  ),
}))

function clip(title: string, category: string) {
  return {
    title,
    category,
    prompt: `${title} prompt`,
    spec: 'seedance 2.0 · 720P · 10s',
    video: `https://cdn.example.com/${title}.mp4`,
    poster: '',
  }
}

function renderUseCases(showcase: ReturnType<typeof clip>[]) {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: JSON.stringify({ showcase }) },
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <UseCases />
    </QueryClientProvider>
  )
}

function useCaseCard(title: string): HTMLElement {
  return screen
    .getByRole('heading', { level: 3, name: title })
    .closest('li') as HTMLElement
}

afterEach(() => {
  vi.restoreAllMocks()
  useStudioHandoff.getState().set(null)
})

describe('UseCases', () => {
  it('links to PX Show once, in the partner strip, in a new tab tagged with the placement', () => {
    renderUseCases([])

    const links = screen.getAllByRole('link', {
      name: /Make it with our partner PX Show/,
    })
    expect(links).toHaveLength(1)
    const url = new URL(links[0].getAttribute('href') ?? '')
    expect(url.origin).toBe('https://www.pxshow.com')
    expect(url.searchParams.get('invite')).toBe('YRBTAW7N')
    expect(url.searchParams.get('utm_source')).toBe('api-finder')
    expect(url.searchParams.get('utm_medium')).toBe('home-use-cases')
    expect(links[0]).toHaveAttribute('target', '_blank')
    expect(links[0]).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('covers each use case with a showcase clip of a matching category, leaving a case without one on its icon', async () => {
    renderUseCases([
      clip('Rooftop vlog', 'Vlog'),
      clip('Mech transformation', 'Cinematic'),
      clip('Spirits meet an angel', 'Animation'),
    ])

    // The built-in examples show until the admin clips arrive; Vlog is
    // only among the admin clips.
    expect(
      await within(useCaseCard('Social media shorts')).findByRole('link', {
        name: /Use this prompt/,
      })
    ).toBeVisible()
    expect(
      within(useCaseCard('Anime and game art')).getByRole('link', {
        name: /Use this prompt/,
      })
    ).toBeVisible()
    expect(
      within(useCaseCard('Film and storyboards')).getByRole('link', {
        name: /Use this prompt/,
      })
    ).toBeVisible()
    expect(
      within(useCaseCard('Product and e-commerce ads')).queryByRole('link')
    ).not.toBeInTheDocument()
  })

  it('covers a use case with a matching studio gallery work, by title, when no showcase clip fits', async () => {
    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      const value =
        url === '/api/studio_gallery'
          ? { items: [clip('UGC Luxury Sunglasses Review', '')] }
          : { showcase: [clip('Down the roads', 'Vlog')] }
      return { data: { success: true, data: JSON.stringify(value) } }
    })
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    render(
      <QueryClientProvider client={client}>
        <UseCases />
      </QueryClientProvider>
    )

    await userEvent.click(
      await within(useCaseCard('Product and e-commerce ads')).findByRole(
        'link',
        { name: /Use this prompt/ }
      )
    )

    // "roads" holds "ads" but not at a word start, so the vlog stays on
    // social media shorts.
    expect(useStudioHandoff.getState().handoff?.draft.prompt).toBe(
      'UGC Luxury Sunglasses Review prompt'
    )
  })

  it('hands the cover clip prompt to AI Studio when the prompt link is used', async () => {
    renderUseCases([clip('Rooftop vlog', 'Vlog')])

    await userEvent.click(
      await within(useCaseCard('Social media shorts')).findByRole('link', {
        name: /Use this prompt/,
      })
    )

    expect(useStudioHandoff.getState().handoff?.draft.prompt).toBe(
      'Rooftop vlog prompt'
    )
  })
})
