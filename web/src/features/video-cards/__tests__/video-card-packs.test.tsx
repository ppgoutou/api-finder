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
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test, vi } from 'vitest'

import { getSelf } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import { exchangeVideoCards, getVideoCardLogs, getVideoCards } from '../api'
import { VideoCardHistory } from '../components/video-card-history'
import { VideoCardPacks } from '../components/video-card-packs'

vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api')>()),
  exchangeVideoCards: vi.fn(),
  getVideoCardLogs: vi.fn(),
  getVideoCards: vi.fn(),
}))
vi.mock('@/lib/api', () => ({ api: {}, getSelf: vi.fn() }))
vi.mock('@/features/pricing/hooks', () => ({
  useModelDisplayName: () => (name: string) => name,
}))
vi.mock('@/features/wallet/components/quick-topup-dialog', () => ({
  QuickTopupDialog: (props: { shortfallUSD: number }) => (
    <div role='dialog' aria-label='Quick top-up'>
      {props.shortfallUSD}
    </div>
  ),
}))

function renderWithClient(ui: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

beforeEach(() => {
  vi.clearAllMocks()
  useAuthStore.getState().auth.setUser({ id: 7, username: 'tester' } as never)
  vi.mocked(getVideoCards).mockResolvedValue({
    success: true,
    data: {
      open: true,
      cards: 0,
      packs: [{ cards: 20, price_cny: 50, quota: 1_000_000 }],
      purchase_valid_days: 90,
    },
  })
})

test('a pack the wallet cannot pay for leads to a top-up of what is missing', async () => {
  vi.mocked(getSelf).mockResolvedValue({ data: { quota: 500_000 } } as never)
  const user = userEvent.setup()
  renderWithClient(<VideoCardPacks />)

  await user.click(await screen.findByRole('button', { name: 'Top up' }))

  expect(
    screen.getByRole('dialog', { name: 'Quick top-up' })
  ).toHaveTextContent('1')
  expect(exchangeVideoCards).not.toHaveBeenCalled()
})

test('a pack the wallet covers is exchanged after a confirmation', async () => {
  vi.mocked(getSelf).mockResolvedValue({ data: { quota: 1_000_000 } } as never)
  vi.mocked(exchangeVideoCards).mockResolvedValue({ success: true })
  const onExchanged = vi.fn()
  const user = userEvent.setup()
  renderWithClient(<VideoCardPacks onExchanged={onExchanged} />)

  await user.click(await screen.findByRole('button', { name: /^Exchange for/ }))
  expect(exchangeVideoCards).not.toHaveBeenCalled()
  await user.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', {
      name: 'Exchange',
    })
  )

  await vi.waitFor(() => expect(onExchanged).toHaveBeenCalled())
  expect(exchangeVideoCards).toHaveBeenCalledWith(20, 1_000_000)
})

test('the history signs cards that came in and went out, and pages on', async () => {
  const log = { batch_id: 1, ref: '', created_at: 1_790_000_000 }
  vi.mocked(getVideoCardLogs).mockImplementation(async (page) => ({
    success: true,
    data: {
      total: 12,
      items:
        page === 1
          ? [
              {
                ...log,
                id: 3,
                kind: 'refund',
                cards: 2,
                model_name: 'magi-2',
                resolution: '1080p',
              },
              {
                ...log,
                id: 2,
                kind: 'consume',
                cards: 2,
                model_name: 'magi-2',
                resolution: '1080p',
              },
            ]
          : [
              {
                ...log,
                id: 1,
                kind: 'grant',
                cards: 5,
                model_name: '',
                resolution: '',
              },
            ],
    },
  }))
  const user = userEvent.setup()
  renderWithClient(<VideoCardHistory />)

  const rows = await screen.findAllByRole('listitem')
  expect(rows[0]).toHaveTextContent('Cards returned · magi-2 · 1080P')
  expect(rows[0]).toHaveTextContent('+2 cards')
  expect(rows[1]).toHaveTextContent('Cards used · magi-2 · 1080P')
  expect(rows[1]).toHaveTextContent('-2 cards')

  await user.click(screen.getByRole('button', { name: 'Next page' }))
  expect(await screen.findByText('Cards received')).toBeVisible()
})
