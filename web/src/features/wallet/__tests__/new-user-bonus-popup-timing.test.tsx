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
import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getWelcomeGift } from '@/features/welcome-gift/api'
import { useAuthStore } from '@/stores/auth-store'

import { getTopupInfo } from '../api'
import { NewUserBonusPopup } from '../components/new-user-bonus-popup'

const location = vi.hoisted(() => ({ pathname: '/video-studio' }))

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => vi.fn(),
  useRouterState: (options: {
    select: (state: { location: { pathname: string } }) => string
  }) => options.select({ location }),
}))
vi.mock('../api', () => ({ getTopupInfo: vi.fn() }))
vi.mock('@/features/welcome-gift/api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getWelcomeGift: vi.fn(),
}))
vi.mock('@/lib/currency', () => ({
  formatBillingCurrencyFromUSD: (usd: number) => `$${usd}`,
}))

function renderPopup(pathname: string, neverCharged: boolean) {
  location.pathname = pathname
  vi.mocked(getWelcomeGift).mockResolvedValue({
    success: true,
    data: { eligible: false, first_video_pending: neverCharged },
  } as never)
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NewUserBonusPopup />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  window.sessionStorage.clear()
  const state = useAuthStore.getState()
  useAuthStore.setState({
    auth: { ...state.auth, user: { id: 9 } as never },
  })
  vi.mocked(getTopupInfo).mockResolvedValue({
    success: true,
    data: {
      new_user_bonus: {
        percent: 10,
        max_bonus_usd: 20,
        ends_at: Math.floor(Date.now() / 1000) + 3600,
      },
    },
  } as never)
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('first top-up bonus popup timing', () => {
  it('stays away from the creation page before the first charge', async () => {
    renderPopup('/video-studio', true)

    await waitFor(() => expect(getWelcomeGift).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.queryByText('First top-up bonus')).not.toBeInTheDocument()
  })

  it('still shows on the wallet before the first charge', async () => {
    renderPopup('/wallet', true)

    expect(await screen.findByText('First top-up bonus')).toBeInTheDocument()
  })

  it('shows on the creation page once the account has been charged', async () => {
    renderPopup('/video-studio', false)

    expect(await screen.findByText('First top-up bonus')).toBeInTheDocument()
  })
})
