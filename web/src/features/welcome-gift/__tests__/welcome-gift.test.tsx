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
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'
import { useStudioHandoff } from '@/stores/studio-handoff-store'

import { WelcomeGift } from '../components/welcome-gift'
import { FIRST_VIDEO_MODEL } from '../lib/first-video'

function mockStatus(eligible: boolean) {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: { eligible, draw: null } },
  })
}

function renderGift() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const router = createRouter({
    routeTree: createRootRoute({ component: () => <WelcomeGift /> }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  return router
}

beforeEach(() => {
  window.sessionStorage.clear()
  useStudioHandoff.getState().set(null)
  const state = useAuthStore.getState()
  useAuthStore.setState({
    auth: {
      ...state.auth,
      user: { ...state.auth.user, id: 42 } as never,
    },
  })
})
afterEach(() => {
  vi.restoreAllMocks()
})

test('an eligible user sees the gift box', async () => {
  mockStatus(true)
  renderGift()

  expect(
    await screen.findByRole('button', { name: 'Open the gift box' })
  ).toBeInTheDocument()
})

test('a user without a draw sees no gift box', async () => {
  mockStatus(false)
  renderGift()

  await waitFor(() => expect(api.get).toHaveBeenCalled())
  expect(
    screen.queryByRole('button', { name: 'Open the gift box' })
  ).not.toBeInTheDocument()
})

test('closing the box unopened keeps it closed for the session', async () => {
  const user = userEvent.setup()
  mockStatus(true)
  renderGift()

  await screen.findByRole('button', { name: 'Open the gift box' })
  await user.click(screen.getByRole('button', { name: 'Close' }))

  expect(window.sessionStorage.getItem('welcome-gift-dismissed:42')).toBe('1')
})

test('using a credit prize opens the video page with a first video filled in', async () => {
  mockStatus(true)
  vi.spyOn(api, 'post').mockResolvedValue({
    data: {
      success: true,
      data: { kind: 'credit', vip_days: 0, quota: 1_500_000 },
    },
  })
  const user = userEvent.setup()
  const router = renderGift()

  await user.click(
    await screen.findByRole('button', { name: 'Open the gift box' })
  )
  await user.click(
    await screen.findByRole(
      'button',
      { name: 'Make my first video' },
      { timeout: 3000 }
    )
  )

  const handoff = useStudioHandoff.getState().handoff
  expect(handoff?.firstVideo).toBe(true)
  expect(handoff?.draft).toMatchObject({
    mode: 'text',
    model: FIRST_VIDEO_MODEL,
    resolution: '480p',
    seconds: 5,
    references: [],
  })
  expect(handoff?.draft.prompt).toBeTruthy()
  await waitFor(() =>
    expect(router.state.location.pathname).toBe('/video-studio')
  )
  expect(router.state.location.search).toEqual({ kind: 'video' })
})
