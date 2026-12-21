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
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { createVideoTask } from '@/features/video-studio/api'
import { STUDIO_RATIOS } from '@/features/video-studio/constants'
import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'
import { useStudioHandoff } from '@/stores/studio-handoff-store'

import { FirstVideoCard } from '../components/first-video-card'
import { FIRST_VIDEO_MODEL } from '../lib/first-video'

const wallet = vi.hoisted(() => ({
  quota: 0,
  shortfallUSD: null as number | null,
}))

vi.mock('@tanstack/react-router', () => ({ useNavigate: () => vi.fn() }))

vi.mock('@/features/wallet/components/quick-topup-dialog', () => ({
  QuickTopupDialog: (props: { returnPage: string }) => (
    <div role='dialog' aria-label='Quick top-up'>
      {props.returnPage}
    </div>
  ),
}))

vi.mock('@/features/video-studio/api', () => ({ createVideoTask: vi.fn() }))

vi.mock('@/features/video-studio/hooks/use-studio-models', () => ({
  useStudioModels: () => [
    {
      name: 'seedance-2.5-YH',
      label: 'Seedance 2.5',
      resolutions: ['480p', '720p'],
      duration: [4, 15],
      ratios: STUDIO_RATIOS,
    },
  ],
}))

vi.mock('@/features/video-studio/hooks/use-studio-price', () => ({
  useStudioPricer: () => () => ({
    label: '¥1.20',
    costUSD: 0.18,
    vipLabel: null,
    unitLabel: '¥0.24',
  }),
}))

vi.mock('@/features/video-studio/hooks/use-studio-balance', () => ({
  useStudioBalance: () => ({
    quota: wallet.quota,
    shortfallUSD: wallet.shortfallUSD,
    refresh: vi.fn(),
  }),
}))

function renderCard(onSubmitted = vi.fn()) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FirstVideoCard onSubmitted={onSubmitted} />
    </QueryClientProvider>
  )
  return onSubmitted
}

function mockPending(pending: boolean) {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: { eligible: false, draw: null, first_video_pending: pending },
    },
  })
}

beforeEach(() => {
  window.sessionStorage.clear()
  useStudioHandoff.getState().set(null)
  wallet.quota = 2_500_000
  wallet.shortfallUSD = null
  const state = useAuthStore.getState()
  useAuthStore.setState({
    auth: { ...state.auth, user: { ...state.auth.user, id: 42 } as never },
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.mocked(createVideoTask).mockReset()
})

test('a never-charged user with enough balance makes the sample in one tap at its shown price', async () => {
  mockPending(true)
  vi.mocked(createVideoTask).mockResolvedValue('task-1')
  const user = userEvent.setup()
  const onSubmitted = renderCard()

  const card = await screen.findByRole('region', { name: 'Your first video' })
  await user.click(
    within(card).getByRole('button', { name: 'Make this sample · ¥1.20' })
  )

  await waitFor(() => expect(createVideoTask).toHaveBeenCalledTimes(1))
  expect(vi.mocked(createVideoTask).mock.calls[0][0]).toMatchObject({
    model: FIRST_VIDEO_MODEL,
    resolution: '480p',
    seconds: 5,
  })
  expect(onSubmitted).toHaveBeenCalled()
  await waitFor(() =>
    expect(
      screen.queryByRole('region', { name: 'Your first video' })
    ).not.toBeInTheDocument()
  )
})

test('a user whose balance is short tops up in place and nothing is submitted', async () => {
  mockPending(true)
  wallet.quota = 0
  wallet.shortfallUSD = 0.18
  const user = userEvent.setup()
  renderCard()

  const card = await screen.findByRole('region', { name: 'Your first video' })
  expect(card).toHaveTextContent('Top up to make it')
  await user.click(
    within(card).getByRole('button', { name: 'Top up and make this' })
  )

  expect(
    screen.getByRole('dialog', { name: 'Quick top-up' })
  ).toHaveTextContent('studio')
  expect(createVideoTask).not.toHaveBeenCalled()
})

test('editing the sample first hands it to the composer marked as a first video', async () => {
  mockPending(true)
  const user = userEvent.setup()
  renderCard()

  const card = await screen.findByRole('region', { name: 'Your first video' })
  await user.click(within(card).getByRole('button', { name: 'Edit it first' }))

  const handoff = useStudioHandoff.getState().handoff
  expect(handoff?.firstVideo).toBe(true)
  expect(handoff?.draft.model).toBe(FIRST_VIDEO_MODEL)
  expect(createVideoTask).not.toHaveBeenCalled()
})

test('a user who has already been charged sees no sample card', async () => {
  mockPending(false)
  renderCard()

  await waitFor(() => expect(api.get).toHaveBeenCalled())
  expect(
    screen.queryByRole('region', { name: 'Your first video' })
  ).not.toBeInTheDocument()
})
