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
  Outlet,
  RouterProvider,
} from '@tanstack/react-router'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { ROLE } from '@/lib/roles'
import { Route as LogsRoute } from '@/routes/_authenticated/usage-logs/$section'
import { type AuthUser, useAuthStore } from '@/stores/auth-store'

import { UsageLogs } from '..'

vi.mock('../components/usage-logs-table', () => ({
  UsageLogsTable: (props: { logCategory: string }) => (
    <p>{`table: ${props.logCategory}`}</p>
  ),
}))

async function openLogs(role: number, section: string) {
  useAuthStore
    .getState()
    .auth.setUser({ id: 1, username: 'alice', role } as AuthUser)
  const root = createRootRoute({ component: Outlet })
  const auth = createRoute({ getParentRoute: () => root, id: '_authenticated' })
  const logs = createRoute({
    getParentRoute: () => auth,
    path: '/usage-logs/$section',
    component: UsageLogs,
    beforeLoad: (context) =>
      LogsRoute.options.beforeLoad?.(
        context as unknown as Parameters<
          NonNullable<typeof LogsRoute.options.beforeLoad>
        >[0]
      ),
  })
  const router = createRouter({
    routeTree: root.addChildren([auth.addChildren([logs])]),
    history: createMemoryHistory({
      initialEntries: [`/usage-logs/${section}`],
    }),
  })
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  await screen.findByText(/^table: /)
  return router
}

afterEach(() => {
  cleanup()
  useAuthStore.getState().auth.reset()
})

it('shows a customer the task log without a drawing log tab', async () => {
  await openLogs(ROLE.USER, 'task')
  expect(screen.getByText('table: task')).toBeVisible()
  expect(screen.queryByRole('tab', { name: 'Drawing Logs' })).toBeNull()
})

it('sends a customer who opens an old drawing log link to the task log', async () => {
  const router = await openLogs(ROLE.USER, 'drawing')
  expect(router.state.location.pathname).toBe('/usage-logs/task')
  expect(screen.getByText('table: task')).toBeVisible()
})

it('keeps the drawing log for administrators', async () => {
  await openLogs(ROLE.ADMIN, 'drawing')
  expect(screen.getByText('table: drawing')).toBeVisible()
  expect(screen.getByRole('tab', { name: 'Drawing Logs' })).toBeVisible()
})
