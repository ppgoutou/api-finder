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
import { WelcomeGiftGuardSettingsSection } from '../welcome-gift-guard-settings-section'

function Fixture() {
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  return (
    <>
      <div ref={setContainer} />
      <SettingsPageProvider actionsContainer={container}>
        <WelcomeGiftGuardSettingsSection
          defaultValues={{
            creditEmailDomains: 'gmail.com,qq.com',
            creditIPDays: 30,
            creditDailyCNY: 200,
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
  await screen.findByRole('spinbutton', {
    name: 'One credit prize per IP address in (days)',
  })
}

beforeEach(() => {
  vi.spyOn(api, 'put').mockResolvedValue({ data: { success: true } })
})
afterEach(() => {
  vi.restoreAllMocks()
})

test('changing the domains and the daily cap saves only those two', async () => {
  const user = userEvent.setup()
  await renderSettings()

  const domains = screen.getByRole('textbox', {
    name: 'Email domains that can win credit',
  })
  await user.clear(domains)
  await user.type(domains, 'gmail.com')
  const cap = screen.getByRole('spinbutton', {
    name: 'Credit handed out in 24 hours, at most (CNY)',
  })
  await user.clear(cap)
  await user.type(cap, '100')
  await user.click(
    screen.getByRole('button', { name: 'Save welcome gift credit rules' })
  )

  await waitFor(() => expect(api.put).toHaveBeenCalledTimes(2))
  const saved = vi
    .mocked(api.put)
    .mock.calls.map(([, body]) => body as { key: string; value: string })
  expect(saved).toEqual([
    { key: 'welcome_gift_setting.credit_email_domains', value: 'gmail.com' },
    { key: 'welcome_gift_setting.credit_daily_cny', value: '100' },
  ])
})
