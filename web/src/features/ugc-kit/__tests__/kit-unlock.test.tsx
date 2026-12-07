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
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { KitUnlock } from '../components/kit-unlock'
import type { KitState } from '../lib/kit-access'

vi.mock('@/lib/api', () => ({ api: { post: vi.fn(), put: vi.fn() } }))

function renderUnlock(state: KitState) {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  })
  const wrapper = (props: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      {props.children}
    </QueryClientProvider>
  )
  return render(
    <KitUnlock state={state} opening={false} onOpenKit={() => undefined} />,
    { wrapper }
  )
}

describe('KitUnlock', () => {
  afterEach(() => vi.mocked(api.post).mockReset())

  it('shows why the server refused the post and keeps the first step open', async () => {
    vi.mocked(api.post).mockResolvedValue({
      data: {
        success: false,
        message: 'X shows that post belongs to another account.',
        message_key:
          'X shows that post belongs to another account. Copy a post by {{handle}}.',
        message_params: { handle: '@APIfinder_AI' },
      },
    })
    renderUnlock({ stage: 0, profile_opened: false, done: [] })

    fireEvent.change(screen.getByLabelText('X post link'), {
      target: { value: 'https://x.com/APIfinder_AI/status/20' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Verify post' }))

    await waitFor(() =>
      expect(screen.getByLabelText('X post link')).toHaveAttribute(
        'aria-invalid',
        'true'
      )
    )
    expect(api.post).toHaveBeenCalledWith('/api/user/ugc-kit/verify', {
      post: 'https://x.com/APIfinder_AI/status/20',
    })
    expect(
      screen.getByText(
        /belongs to another account. Copy a post by @APIfinder_AI/
      )
    ).toBeInTheDocument()
  })

  it('keeps the follow confirmation disabled until the server saw the profile visit', () => {
    renderUnlock({ stage: 1, profile_opened: false, done: [] })

    expect(screen.getByRole('button', { name: 'I followed' })).toBeDisabled()
  })

  it('records the profile visit when the profile link is opened', async () => {
    vi.mocked(api.post).mockResolvedValue({
      data: {
        success: true,
        data: { stage: 1, profile_opened: true, done: [] },
      },
    })
    renderUnlock({ stage: 1, profile_opened: false, done: [] })

    fireEvent.click(screen.getByRole('button', { name: /Open @APIfinder_AI/ }))

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/api/user/ugc-kit/profile')
    )
  })
})
