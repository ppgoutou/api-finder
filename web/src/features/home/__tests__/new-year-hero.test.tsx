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
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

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

function renderHero(holidayTheme: string) {
  vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
    if (url === '/api/status') {
      return { data: { success: true, data: { holiday_theme: holidayTheme } } }
    }
    if (url === '/api/home_showcase') {
      return { data: { success: true, data: '' } }
    }
    return { data: { success: true, data: [] } }
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <HomePlaybackProvider>
        <VideoHero />
      </HomePlaybackProvider>
    </QueryClientProvider>
  )
}

const NEW_YEAR = JSON.stringify({
  theme: 'new_year',
  start: '2026-12-26',
  end: '2027-01-06',
  video: 'https://cdn.example.com/fireworks.mp4',
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  window.localStorage.clear()
})

describe('home hero in the New Year theme', () => {
  it('counts down to the new year and plays the video set for the holiday', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 28, 20, 0, 0))
    const view = renderHero(NEW_YEAR)

    expect(
      await screen.findByRole('timer', { name: 'Time left until 2027' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /^2027, turn one sentence into/,
      })
    ).toBeVisible()
    expect(view.container.querySelector('video')).toHaveAttribute(
      'src',
      'https://cdn.example.com/fireworks.mp4'
    )
    expect(screen.queryByText('Prompt used')).not.toBeInTheDocument()
  })

  it('shows no countdown and keeps the usual headline after the last day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2027, 0, 7, 9, 0, 0))
    renderHero(NEW_YEAR)

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: /^Turn one sentence into cinematic video$/,
      })
    ).toBeVisible()
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
  })
})
