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
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { Channels } from '../../index'
import { channelSchema } from '../../types'

let client: QueryClient

function channel(id: number, name: string, extra: object = {}) {
  return channelSchema.parse({
    id,
    name,
    type: 1,
    key: '',
    status: 1,
    created_time: 1,
    test_time: 0,
    response_time: 0,
    balance_updated_time: 0,
    models: 'model-a,model-b,model-c',
    group: 'default',
    ...extra,
  })
}

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
})

afterEach(() => {
  cleanup()
  client.clear()
  vi.restoreAllMocks()
})

it('names the channels that need action, explains them in the list, and filters to them', async () => {
  const items = [
    channel(1, 'Supplier A'),
    channel(2, 'Supplier B'),
    channel(3, 'Supplier C', {
      status: 3,
      other_info: JSON.stringify({ status_reason: 'Invalid key' }),
    }),
  ]
  const get = vi
    .spyOn(api, 'get')
    .mockImplementation(async (url, config) => {
      if (url === '/api/channel/overview') {
        const base = { unit: 'CNY', threshold: 20, checked_at: 1 }
        return {
          data: {
            success: true,
            data: {
              enabled: 2,
              attention: [
                { id: 2, name: 'Supplier B', status: 1, low_balance: true },
                { id: 3, name: 'Supplier C', status: 3, low_balance: false },
              ],
              balances: [
                {
                  ...base,
                  channel_id: 1,
                  balance: 1286,
                  low: false,
                  runway_hours: 150,
                },
                {
                  ...base,
                  channel_id: 2,
                  balance: 14,
                  low: true,
                  runway_hours: 3.4,
                },
              ],
            },
          },
        }
      }
      if (url === '/api/channel') {
        const shown =
          config?.params?.status === 'attention' ? items.slice(1) : items
        return {
          data: {
            success: true,
            data: { items: shown, total: shown.length, type_counts: {} },
          },
        }
      }
      return { data: { success: true, data: [] } }
    })
  const root = createRootRoute()
  const auth = createRoute({ getParentRoute: () => root, id: '_authenticated' })
  const route = createRoute({
    getParentRoute: () => auth,
    path: 'channels/',
    component: Channels,
  })
  const router = createRouter({
    routeTree: root.addChildren([auth.addChildren([route])]),
    history: createMemoryHistory({ initialEntries: ['/channels/'] }),
  })
  await router.load()
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )

  const banner = await screen.findByRole('alert')
  expect(banner).toHaveTextContent('Channels that need action: 2')
  expect(banner).toHaveTextContent('Supplier B: low balance')
  expect(banner).toHaveTextContent('Supplier C: auto disabled')

  const row = async (name: string) =>
    within((await screen.findByText(name)).closest('tr') as HTMLElement)
  const healthy = await row('Supplier A')
  expect(healthy.getByText('¥1,286')).toBeVisible()
  expect(healthy.getByText('Lasts about 6 days')).toBeVisible()
  expect(healthy.getByText('model-a, model-b …')).toBeVisible()
  expect(healthy.getByText('Not tested')).toBeVisible()
  const low = await row('Supplier B')
  expect(low.getByText('Balance below ¥20')).toBeVisible()
  expect(low.getByText('Lasts about 3 h')).toBeVisible()
  const disabled = await row('Supplier C')
  expect(disabled.getByText('Invalid key')).toBeVisible()
  expect(disabled.getByText('Not checked')).toBeVisible()

  await userEvent.click(screen.getByRole('button', { name: 'Show only these channels' }))
  expect(
    await screen.findByRole('button', { name: 'Show all channels' })
  ).toBeVisible()
  await vi.waitFor(() =>
    expect(screen.queryByText('Supplier A')).not.toBeInTheDocument()
  )
  expect(get).toHaveBeenCalledWith('/api/channel', {
    params: expect.objectContaining({ status: 'attention' }),
  })
})
