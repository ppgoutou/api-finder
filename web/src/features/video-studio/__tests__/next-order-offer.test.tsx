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
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { getUserTaskLogs } from '@/features/usage-logs/api'
import { getSelf } from '@/lib/api'

import { NextOrderOffer } from '../components/next-order-offer'

vi.mock('@/features/usage-logs/api', () => ({ getUserTaskLogs: vi.fn() }))
vi.mock('@/hooks/use-status', () => ({ useStatus: () => ({ status: null }) }))
vi.mock('@/lib/api', () => ({ getSelf: vi.fn() }))
// The top-up dialog has its own tests; here it only has to open.
vi.mock('@/features/wallet/components/quick-topup-dialog', () => ({
  QuickTopupDialog: () => <div role='dialog' aria-label='Quick top-up' />,
}))

function finishedWork(quota: number) {
  const now = Math.floor(Date.now() / 1000)
  vi.mocked(getUserTaskLogs).mockResolvedValue({
    data: {
      items: [
        {
          task_id: 'task_1',
          status: 'SUCCESS',
          quota,
          submit_time: now - 300,
          finish_time: now - 60,
        },
      ],
      total: 1,
    },
  } as never)
}

function wallet(quota: number) {
  vi.mocked(getSelf).mockResolvedValue({ data: { quota } } as never)
}

function renderOffer() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <NextOrderOffer />
    </QueryClientProvider>
  )
}

afterEach(() => {
  window.localStorage.clear()
  vi.clearAllMocks()
})

describe('NextOrderOffer', () => {
  it('offers a top-up when the wallet cannot pay for another work like the last one', async () => {
    finishedWork(300_000)
    wallet(10_000)
    renderOffer()

    const topUp = await screen.findByRole('button', {
      name: 'Top up and keep creating',
    })
    await userEvent.click(topUp)

    expect(screen.getByRole('dialog', { name: 'Quick top-up' })).toBeTruthy()
  })

  it('stays hidden when the wallet still covers another work', async () => {
    finishedWork(300_000)
    wallet(500_000)
    renderOffer()

    await vi.waitFor(() => expect(getSelf).toHaveBeenCalled())
    expect(
      screen.queryByRole('button', { name: 'Top up and keep creating' })
    ).toBeNull()
  })

  it('goes away for that work after Not now', async () => {
    finishedWork(300_000)
    wallet(0)
    renderOffer()

    await userEvent.click(
      await screen.findByRole('button', { name: 'Not now' })
    )

    expect(
      screen.queryByRole('button', { name: 'Top up and keep creating' })
    ).toBeNull()
  })
})
