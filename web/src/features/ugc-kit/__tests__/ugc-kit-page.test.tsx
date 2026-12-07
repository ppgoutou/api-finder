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
import { useAuthStore } from '@/stores/auth-store'

import { UgcKitPage } from '..'

vi.mock('@tanstack/react-router', () => ({
  Link: (props: { children?: ReactNode }) => <a href='#'>{props.children}</a>,
  useNavigate: () => vi.fn(),
}))
vi.mock('@/components/layout', () => ({
  PublicLayout: (props: { children: ReactNode }) => <div>{props.children}</div>,
}))
vi.mock('@/components/layout/components/footer', () => ({ Footer: () => null }))
vi.mock('../components/kit-hero', () => ({ KitHero: () => null }))
vi.mock('@/lib/api', () => ({ api: { get: vi.fn(), post: vi.fn() } }))

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <UgcKitPage />
    </QueryClientProvider>
  )
}

describe('UgcKitPage', () => {
  afterEach(() => {
    vi.mocked(api.get).mockReset()
    useAuthStore.getState().auth.reset()
  })

  it('asks a visitor who is not signed in to sign up, without calling the kit API', () => {
    renderPage()

    expect(
      screen.getByRole('heading', { name: 'Sign up free to unlock the kit' })
    ).toBeInTheDocument()
    expect(screen.queryByLabelText('X post link')).not.toBeInTheDocument()
    expect(api.get).not.toHaveBeenCalledWith('/api/user/ugc-kit')
  })

  it('shows the free-video message with a placeholder for the username', () => {
    renderPage()

    expect(
      screen.getByText(
        "Hi @APIfinder_AI! I'd like my free video. My username: [your username]"
      )
    ).toBeInTheDocument()
    expect(
      screen.getByText('Sign in to fill in your username')
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Copy message' })
    ).not.toBeInTheDocument()
  })

  it('fills the free-video message with the signed-in username', () => {
    vi.mocked(api.get).mockResolvedValue({ data: { success: false } })
    useAuthStore
      .getState()
      .auth.setUser({ id: 7, username: 'maker42' } as never)
    renderPage()

    expect(
      screen.getByText(
        "Hi @APIfinder_AI! I'd like my free video. My username: maker42"
      )
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Copy message' })
    ).toBeInTheDocument()
  })
})
