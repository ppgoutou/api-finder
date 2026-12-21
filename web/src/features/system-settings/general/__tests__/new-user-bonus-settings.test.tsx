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
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import { SettingsPageProvider } from '../../components/settings-page-context'
import { NewUserBonusSettingsSection } from '../new-user-bonus-settings-section'

function Fixture() {
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  return (
    <>
      <div ref={setContainer} />
      <SettingsPageProvider actionsContainer={container}>
        <NewUserBonusSettingsSection
          defaultValues={{
            enabled: false,
            windowHours: 24,
            percent: 20,
            maxBonusUSD: 10,
            exclusiveWithAffRebate: false,
          }}
        />
      </SettingsPageProvider>
    </>
  )
}

async function renderSettings() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const router = createRouter({
    routeTree: createRootRoute({ component: Fixture }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  await screen.findByRole('switch')
}

beforeEach(() => {
  vi.spyOn(api, 'put').mockResolvedValue({ data: { success: true } })
})
afterEach(() => {
  vi.restoreAllMocks()
})

test('turning the bonus on and changing the percent saves only those two', async () => {
  const user = userEvent.setup()
  await renderSettings()

  await user.click(screen.getAllByRole('switch')[0])
  const percent = screen.getByRole('spinbutton', { name: 'Bonus (%)' })
  await user.clear(percent)
  await user.type(percent, '30')
  await user.click(
    screen.getByRole('button', { name: 'Save new-user bonus settings' })
  )

  await waitFor(() => expect(api.put).toHaveBeenCalledTimes(2))
  const saved = vi
    .mocked(api.put)
    .mock.calls.map(([, body]) => body as { key: string; value: string })
  expect(saved).toEqual([
    { key: 'new_user_topup_bonus_setting.enabled', value: 'true' },
    { key: 'new_user_topup_bonus_setting.percent', value: '30' },
  ])
})

test('the amounts stay hidden while the bonus is off', async () => {
  await renderSettings()

  expect(screen.queryByRole('spinbutton', { name: 'Bonus (%)' })).toBeNull()
})

test('turning on bonus-or-rebate saves that switch', async () => {
  const user = userEvent.setup()
  await renderSettings()

  await user.click(screen.getAllByRole('switch')[0])
  await user.click(
    screen.getByRole('switch', { name: 'Bonus or invite rebate, not both' })
  )
  await user.click(
    screen.getByRole('button', { name: 'Save new-user bonus settings' })
  )

  await waitFor(() => expect(api.put).toHaveBeenCalledTimes(2))
  const saved = vi
    .mocked(api.put)
    .mock.calls.map(([, body]) => body as { key: string; value: string })
  expect(saved).toEqual([
    { key: 'new_user_topup_bonus_setting.enabled', value: 'true' },
    {
      key: 'new_user_topup_bonus_setting.exclusive_with_aff_rebate',
      value: 'true',
    },
  ])
})

test('the bonus-or-rebate switch stays hidden while the bonus is off', async () => {
  await renderSettings()

  expect(
    screen.queryByRole('switch', { name: 'Bonus or invite rebate, not both' })
  ).toBeNull()
})
