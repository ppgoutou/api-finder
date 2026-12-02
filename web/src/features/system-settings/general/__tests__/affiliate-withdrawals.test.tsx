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
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import { AffiliateWithdrawalsSection } from '../affiliate-withdrawals-section'

vi.mock('@/lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn() },
}))

const pending = {
  id: 12,
  user_id: 9677,
  username: 'promoter',
  email: 'promoter@example.com',
  quota: 5000000,
  method: 'alipay',
  account: 'payee@example.com',
  account_name: 'Payee',
  status: 'pending',
  admin_note: '',
  created_at: 1796170000,
  processed_at: 0,
}

function renderSection() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <AffiliateWithdrawalsSection />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  vi.mocked(api.get).mockReset()
  vi.mocked(api.post).mockReset()
})

test('lists unpaid withdrawals first with the payout account to copy', async () => {
  vi.mocked(api.get).mockResolvedValue({
    data: { success: true, data: { items: [pending], total: 1 } },
  })

  renderSection()

  expect(await screen.findByText('payee@example.com')).toBeInTheDocument()
  expect(api.get).toHaveBeenCalledWith('/api/aff_withdrawal', {
    params: { status: 'pending', p: 1, page_size: 20 },
  })
  expect(
    screen.getByRole('button', { name: 'Waiting to pay' })
  ).toHaveAttribute('aria-pressed', 'true')
})

test('marks a withdrawal paid with the transfer reference', async () => {
  vi.mocked(api.get)
    .mockResolvedValueOnce({
      data: { success: true, data: { items: [pending], total: 1 } },
    })
    .mockResolvedValue({
      data: { success: true, data: { items: [], total: 0 } },
    })
  vi.mocked(api.post).mockResolvedValue({ data: { success: true } })
  const user = userEvent.setup()

  renderSection()
  await user.click(await screen.findByRole('button', { name: 'Mark as paid' }))
  await user.type(
    screen.getByLabelText('Note, such as the transfer reference'),
    'ALI-001'
  )
  const dialogButtons = screen.getAllByRole('button', { name: 'Mark as paid' })
  await user.click(dialogButtons[dialogButtons.length - 1])

  await waitFor(() =>
    expect(api.post).toHaveBeenCalledWith('/api/aff_withdrawal/12/pay', {
      note: 'ALI-001',
    })
  )
  expect(await screen.findByText('No withdrawals here')).toBeInTheDocument()
})

test('declines a withdrawal through the reject endpoint', async () => {
  vi.mocked(api.get).mockResolvedValue({
    data: { success: true, data: { items: [pending], total: 1 } },
  })
  vi.mocked(api.post).mockResolvedValue({ data: { success: true } })
  const user = userEvent.setup()

  renderSection()
  await user.click(await screen.findByRole('button', { name: 'Decline' }))
  const dialogButtons = screen.getAllByRole('button', { name: 'Decline' })
  await user.click(dialogButtons[dialogButtons.length - 1])

  await waitFor(() =>
    expect(api.post).toHaveBeenCalledWith('/api/aff_withdrawal/12/reject', {
      note: '',
    })
  )
})
