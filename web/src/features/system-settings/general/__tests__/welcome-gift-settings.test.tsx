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
import { WelcomeGiftSettingsSection } from '../welcome-gift-settings-section'

const PRIZES =
  '[{"kind":"vip","vip_days":1,"weight":60},{"kind":"vip","vip_days":7,"weight":10},{"kind":"credit","credit_cny":5,"weight":30}]'

function Fixture(props: { enabled: boolean; startTime: number }) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  return (
    <>
      <div ref={setContainer} />
      <SettingsPageProvider actionsContainer={container}>
        <WelcomeGiftSettingsSection
          defaultValues={{
            enabled: props.enabled,
            startTime: props.startTime,
            endTime: 0,
            prizes: PRIZES,
          }}
        />
      </SettingsPageProvider>
    </>
  )
}

async function renderSettings(enabled: boolean, startTime: number) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => <Fixture enabled={enabled} startTime={startTime} />,
    }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  await screen.findByText('Welcome gift box')
}

function savedValue(key: string): string | undefined {
  const call = vi
    .mocked(api.put)
    .mock.calls.find(([, body]) => (body as { key: string }).key === key)
  return (call?.[1] as { value: string } | undefined)?.value
}

beforeEach(() => {
  vi.spyOn(api, 'put').mockResolvedValue({ data: { success: true } })
})
afterEach(() => {
  vi.restoreAllMocks()
})

test('each prize shows its chance out of the total weight', async () => {
  await renderSettings(true, 1_700_000_000)

  expect(screen.getByText('60.0%')).toBeInTheDocument()
  expect(screen.getByText('10.0%')).toBeInTheDocument()
  expect(screen.getByText('30.0%')).toBeInTheDocument()
})

test('turning the gift on without a start time starts it now', async () => {
  const user = userEvent.setup()
  await renderSettings(false, 0)
  const before = Math.floor(Date.now() / 1000)

  await user.click(screen.getByRole('switch'))
  await user.click(
    screen.getByRole('button', { name: 'Save welcome gift settings' })
  )

  await waitFor(() =>
    expect(savedValue('welcome_gift_setting.enabled')).toBe('true')
  )
  expect(
    Number(savedValue('welcome_gift_setting.start_time'))
  ).toBeGreaterThanOrEqual(before)
})

test('removing a prize saves the remaining prizes as JSON', async () => {
  const user = userEvent.setup()
  await renderSettings(true, 1_700_000_000)

  await user.click(screen.getAllByRole('button', { name: 'Remove prize' })[1])
  await user.click(
    screen.getByRole('button', { name: 'Save welcome gift settings' })
  )

  await waitFor(() =>
    expect(savedValue('welcome_gift_setting.prizes')).toBeDefined()
  )
  expect(JSON.parse(savedValue('welcome_gift_setting.prizes') ?? '')).toEqual([
    { kind: 'vip', vip_days: 1, credit_cny: 0, weight: 60 },
    { kind: 'credit', vip_days: 0, credit_cny: 5, weight: 30 },
  ])
  expect(savedValue('welcome_gift_setting.enabled')).toBeUndefined()
})
