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

import { WithdrawDialog } from '../components/dialogs/withdraw-dialog'

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  api: { get: vi.fn(), post: vi.fn() },
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

function renderDialog(availableQuota: number, onOpenChange = vi.fn()) {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <WithdrawDialog
        open
        onOpenChange={onOpenChange}
        availableQuota={availableQuota}
        minimumQuota={5000000}
        methods={['alipay', 'usdt_trc20']}
      />
    </QueryClientProvider>
  )
  return onOpenChange
}

beforeEach(() => {
  vi.mocked(api.post).mockReset()
})

test('keeps the request disabled until a payout account is entered', async () => {
  const user = userEvent.setup()
  renderDialog(6000000)

  const submit = screen.getByRole('button', { name: 'Request withdrawal' })
  expect(submit).toBeDisabled()
  await user.type(screen.getByLabelText('Payout account'), 'payee@example.com')
  expect(submit).toBeEnabled()
})

test('cannot request more than the commission balance or less than the minimum', async () => {
  const user = userEvent.setup()
  renderDialog(4000000)

  await user.type(screen.getByLabelText('Payout account'), 'payee@example.com')
  expect(screen.getByLabelText('Withdrawal amount')).toHaveAttribute(
    'aria-invalid',
    'true'
  )
  expect(
    screen.getByRole('button', { name: 'Request withdrawal' })
  ).toBeDisabled()
})

test('sends the whole balance to the chosen method and closes on success', async () => {
  vi.mocked(api.post).mockResolvedValue({
    data: { success: true, data: { id: 1 } },
  })
  const user = userEvent.setup()
  const onOpenChange = renderDialog(6000000)

  await user.type(
    screen.getByLabelText('Payout account'),
    ' payee@example.com '
  )
  await user.type(
    screen.getByLabelText('Account holder name (optional)'),
    'Payee'
  )
  await user.click(screen.getByRole('button', { name: 'Request withdrawal' }))

  await waitFor(() =>
    expect(api.post).toHaveBeenCalledWith('/api/user/aff/withdrawals', {
      quota: 6000000,
      method: 'alipay',
      account: 'payee@example.com',
      account_name: 'Payee',
    })
  )
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
})
