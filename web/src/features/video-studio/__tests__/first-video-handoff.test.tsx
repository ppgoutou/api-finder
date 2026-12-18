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
import { act, render, screen } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'

import { firstVideoHandoff } from '@/features/welcome-gift/lib/first-video'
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
