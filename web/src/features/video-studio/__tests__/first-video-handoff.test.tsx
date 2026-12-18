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
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { firstVideoHandoff } from '@/features/welcome-gift/lib/first-video'
import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'
import { useStudioHandoff } from '@/stores/studio-handoff-store'

import { VideoStudio } from '..'
import type { StudioDraft } from '../types'

vi.mock('@tanstack/react-router', () => ({
  useSearch: () => ({}),
  useNavigate: () => vi.fn(),
}))

vi.mock('../components/composer', () => ({
  Composer: (props: { initialDraft?: Partial<StudioDraft> }) => (
    <p data-testid='composer-prompt'>{props.initialDraft?.prompt ?? ''}</p>
  ),
}))
vi.mock('../components/works-list', () => ({ WorksList: () => null }))
vi.mock('../components/gallery-list', () => ({ GalleryList: () => null }))

beforeEach(() => {
  window.sessionStorage.clear()
  window.localStorage.clear()
  useStudioHandoff.getState().set(null)
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => {
  vi.restoreAllMocks()
})

function renderStudio() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <VideoStudio />
    </QueryClientProvider>
  )
}

test('a first video sent while the page is open fills the composer and says so', () => {
  renderStudio()
  expect(screen.getByTestId('composer-prompt')).toHaveTextContent('')
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()

  const handoff = firstVideoHandoff('en')
  act(() => useStudioHandoff.getState().set(handoff))

  expect(screen.getByTestId('composer-prompt')).toHaveTextContent(
    handoff.draft.prompt ?? ''
  )
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Your first video is filled in'
  )
  expect(useStudioHandoff.getState().handoff).toBeNull()
})

test('a first video the page opens with is filled in once and says so', () => {
  const handoff = firstVideoHandoff('zhCN')
  useStudioHandoff.getState().set(handoff)
  renderStudio()

  expect(screen.getByTestId('composer-prompt')).toHaveTextContent(
    handoff.draft.prompt ?? ''
  )
  expect(screen.getByRole('alert')).toBeInTheDocument()
  expect(useStudioHandoff.getState().handoff).toBeNull()
})

test('a work without the first-video mark shows no first-video note', () => {
  renderStudio()

  act(() =>
    useStudioHandoff
      .getState()
      .set({ kind: 'video', draft: { prompt: 'a red kite over the sea' } })
  )

  expect(screen.getByTestId('composer-prompt')).toHaveTextContent(
    'a red kite over the sea'
  )
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('a user who drew the gift but made nothing sees a first-video offer that fills the composer', async () => {
  const state = useAuthStore.getState()
  useAuthStore.setState({
    auth: { ...state.auth, user: { ...state.auth.user, id: 42 } as never },
  })
  vi.spyOn(api, 'get').mockImplementation(async (url: string) =>
    url === '/api/user/welcome-gift'
      ? {
          data: {
            success: true,
            data: { eligible: false, draw: null, first_video_pending: true },
          },
        }
      : { data: { success: true, data: null } }
  )
  const user = userEvent.setup()
  renderStudio()

  const offer = await screen.findByRole('region', { name: 'Your first video' })
  await user.click(
    within(offer).getByRole('button', { name: 'Make my first video' })
  )

  expect(screen.getByTestId('composer-prompt')).not.toHaveTextContent(/^$/)
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Your first video is filled in'
  )
  expect(
    screen.queryByRole('region', { name: 'Your first video' })
  ).not.toBeInTheDocument()
})
