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
import { useState } from 'react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'
import {
  DEFAULT_CURRENCY_CONFIG,
  useSystemConfigStore,
} from '@/stores/system-config-store'

import { SettingsPageProvider } from '../../components/settings-page-context'
import { LowBalanceReminderSection } from '../low-balance-reminder-section'

function Fixture() {
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  return (
    <>
      <div ref={setContainer} />
      <SettingsPageProvider actionsContainer={container}>
        <LowBalanceReminderSection savedQuota='500000' />
      </SettingsPageProvider>
    </>
  )
}

/** Shows the page of a site that displays yuan at 6.8 to the dollar. */
function renderSettings() {
  useSystemConfigStore.getState().setConfig({
    currency: {
      ...DEFAULT_CURRENCY_CONFIG,
      quotaDisplayType: 'CNY',
      usdExchangeRate: 6.8,
    },
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Fixture />
    </QueryClientProvider>
  )
  return screen.getByRole('spinbutton', { name: 'Remind below' })
}

beforeEach(() => {
  vi.spyOn(api, 'put').mockResolvedValue({ data: { success: true } })
})

afterEach(() => {
  vi.restoreAllMocks()
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
})

test('the saved amount is shown in yuan and saved back as quota', async () => {
  const user = userEvent.setup()
  const amount = renderSettings()
  expect(amount).toHaveValue(6.8)
  expect(screen.getByText('¥')).toBeVisible()

  await user.clear(amount)
  await user.type(amount, '5')
  await user.click(screen.getByRole('button', { name: 'Save Changes' }))

  await waitFor(() =>
    expect(vi.mocked(api.put).mock.calls[0]?.[1]).toEqual({
      key: 'QuotaRemindThreshold',
      value: '367647',
    })
  )
})

test.each(['', '-1'])(
  'an amount of "%s" is rejected without saving',
  async (value) => {
    const user = userEvent.setup()
    const amount = renderSettings()
    await user.clear(amount)
    if (value) await user.type(amount, value)
    await user.click(screen.getByRole('button', { name: 'Save Changes' }))

    await waitFor(() => expect(amount).toHaveAttribute('aria-invalid', 'true'))
    expect(api.put).not.toHaveBeenCalled()
  }
)
