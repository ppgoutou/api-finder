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
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'
import { useStudioHandoff } from '@/stores/studio-handoff-store'

import { WelcomeGift } from '../components/welcome-gift'

function mockStatus(eligible: boolean, firstVideoPending = false) {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: { eligible, draw: null, first_video_pending: firstVideoPending },
    },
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

test('using a credit prize opens the video page, where the sample first video waits', async () => {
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

  // The page's own card shows the sample and its price; nothing is filled in.
  expect(useStudioHandoff.getState().handoff).toBeNull()
  await waitFor(() =>
    expect(router.state.location.pathname).toBe('/video-studio')
  )
  expect(router.state.location.search).toEqual({ kind: 'video' })
})

test('using a video cards prize opens the video cards page with the cards and their validity shown', async () => {
  mockStatus(true)
  vi.spyOn(api, 'post').mockResolvedValue({
    data: {
      success: true,
      data: {
        kind: 'cards',
        vip_days: 0,
        quota: 0,
        cards: 3,
        created_at: 1_700_000_000,
        cards_expires_at: 1_700_000_000 + 14 * 86400,
      },
    },
  })
  const user = userEvent.setup()
  const router = renderGift()

  await user.click(
    await screen.findByRole('button', { name: 'Open the gift box' })
  )
  const use = await screen.findByRole(
    'button',
    { name: 'Use my video cards' },
    { timeout: 3000 }
  )
  expect(screen.getByText('3 video cards')).toBeInTheDocument()
  expect(
    screen.getByText('The cards are in your account. Use them within 14 days.')
  ).toBeInTheDocument()
  await user.click(use)

  await waitFor(() =>
    expect(router.state.location.pathname).toBe('/video-cards')
  )
})

test('a user who made nothing yet is reminded of a first video and sent to the creation page', async () => {
  mockStatus(false, true)
  const user = userEvent.setup()
  const router = renderGift()

  const reminder = await screen.findByRole('region', {
    name: 'Your first video',
  })
  await user.click(
    within(reminder).getByRole('button', { name: 'Make my first video' })
  )

  expect(useStudioHandoff.getState().handoff).toBeNull()
  await waitFor(() =>
    expect(router.state.location.pathname).toBe('/video-studio')
  )
  expect(
    screen.queryByRole('region', { name: 'Your first video' })
  ).not.toBeInTheDocument()
})

test('closing the first-video reminder keeps it closed for the visit', async () => {
  mockStatus(false, true)
  const user = userEvent.setup()
  renderGift()

  const reminder = await screen.findByRole('region', {
    name: 'Your first video',
  })
  await user.click(within(reminder).getByRole('button', { name: 'Not now' }))

  expect(
    screen.queryByRole('region', { name: 'Your first video' })
  ).not.toBeInTheDocument()
  expect(useStudioHandoff.getState().handoff).toBeNull()
  cleanup()
  renderGift()
  await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2))
  expect(
    screen.queryByRole('region', { name: 'Your first video' })
  ).not.toBeInTheDocument()
})

test('a user who already made something sees no first-video reminder', async () => {
  mockStatus(false, false)
  renderGift()

  await waitFor(() => expect(api.get).toHaveBeenCalled())
  expect(
    screen.queryByRole('region', { name: 'Your first video' })
  ).not.toBeInTheDocument()
})
