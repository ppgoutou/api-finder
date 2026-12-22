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
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { Route as CallsRoute } from '@/routes/_authenticated/usage-logs/calls'

import { CallRecords } from '../index'
import type { CallRecord } from '../types'

const NOW = Math.floor(Date.now() / 1000)

function record(id: string, change: Partial<CallRecord>): CallRecord {
  return {
    id: 0,
    user_id: 1,
    created_at: NOW - 600,
    type: 2,
    content: '',
    username: 'alice',
    token_name: 'prod',
    token_id: 5,
    model_name: 'video-a',
    quota: 500000,
    prompt_tokens: 0,
    completion_tokens: 0,
    use_time: 3,
    is_stream: false,
    channel: 0,
    channel_name: '',
    group: 'default',
    ip: '',
    other: JSON.stringify({ usage_facts: { resolution: '720p', seconds: 5 } }),
    request_id: `req-${id}`,
    upstream_request_id: '',
    kind: 'video',
    ...change,
  }
}

function task(id: string, change: Partial<CallRecord['task']>) {
  return {
    id: 1,
    user_id: 1,
    platform: '',
    task_id: `task_${id}`,
    action: 'text_to_video',
    channel_id: 0,
    group: 'default',
    quota: 1000000,
    submit_time: NOW - 600,
    status: 'SUCCESS',
    finish_time: NOW - 470,
    ...change,
  } as NonNullable<CallRecord['task']>
}

const records = [
  record('done', { task: task('done', {}) }),
  record('failed', {
    task: task('failed', {
      status: 'FAILURE',
      quota: 0,
      refunded_quota: 500000,
      fail_reason: 'The reference image could not be opened',
    }),
  }),
  record('chat', {
    kind: 'chat',
    model_name: 'chat-a',
    token_id: 0,
    token_name: 'playground-default',
    prompt_tokens: 1200,
    completion_tokens: 360,
    other: '{}',
  }),
  record('refused', {
    type: 5,
    quota: 0,
    content: 'The prompt was refused',
    other: '{}',
  }),
]

let requested: string[] = []

beforeEach(() => {
  requested = []
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    requested.push(url)
    let data: unknown = {}
    if (url.startsWith('/api/log/self/calls/summary')) {
      data = {
        total: 41,
        running: 0,
        success: 39,
        failed: 2,
        models: ['chat-a', 'video-a'],
        tokens: ['prod'],
        studio: true,
      }
    } else if (url.startsWith('/api/log/self/calls?')) {
      const empty = url.includes('status=running')
      data = { items: empty ? null : records, total: empty ? 0 : 41 }
    } else if (url === '/api/log/self/spend') {
      data = { quota: 1500000, first_charge_at: 0 }
    }
    return { data: { success: true, data } }
  })
})

afterEach(() => vi.restoreAllMocks())

async function openPage(search = '') {
  const root = createRootRoute({ component: Outlet })
  const auth = createRoute({ getParentRoute: () => root, id: '_authenticated' })
  const calls = createRoute({
    getParentRoute: () => auth,
    path: '/usage-logs/calls',
    validateSearch: CallsRoute.options.validateSearch,
    component: CallRecords,
  })
  const router = createRouter({
    routeTree: root.addChildren([auth.addChildren([calls])]),
    history: createMemoryHistory({
      initialEntries: [`/usage-logs/calls${search}`],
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
  await screen.findByRole('tab', { name: 'All 41' })
  return { router, user: userEvent.setup() }
}

const listRequests = () =>
  requested.filter((url) => url.startsWith('/api/log/self/calls?'))

describe('call records', () => {
  it('lists videos and chats together with their result and final cost', async () => {
    await openPage()
    const rows = (await screen.findAllByRole('row')).slice(1)
    expect(rows).toHaveLength(4)
    expect(rows[0]).toHaveTextContent('Video · 720p · 5s')
    expect(rows[0]).toHaveTextContent('Took 2m 10s')
    expect(rows[0]).toHaveTextContent('$2')
    expect(
      within(rows[0]).getByRole('button', { name: 'Download' })
    ).toBeVisible()
    expect(rows[1]).toHaveTextContent('The reference image could not be opened')
    expect(rows[1]).toHaveTextContent('Refunded')
    expect(rows[2]).toHaveTextContent('Chat · 1,560 tokens')
    expect(rows[2]).toHaveTextContent('AI Studio')
    expect(
      within(rows[2]).queryByRole('button', { name: 'Download' })
    ).toBeNull()
    expect(rows[3]).toHaveTextContent('Not charged')
    expect(
      await screen.findByText(/41 calls · 39 succeeded · \$3/)
    ).toBeVisible()
  })

  it('explains a failure and the refund in the details', async () => {
    const { user } = await openPage()
    const details = await screen.findAllByRole('button', { name: 'Details' })
    await user.click(details[1])
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Why it failed')).toBeVisible()
    expect(
      within(dialog).getByText('The full cost is back in your balance.')
    ).toBeVisible()
    expect(within(dialog).getByText('task_failed')).toBeVisible()
    expect(within(dialog).getByText('req-failed')).toBeVisible()
  })

  it('narrows by status and goes back to the first page', async () => {
    const { router, user } = await openPage('?page=2&kind=video')
    await waitFor(() => expect(listRequests()[0]).toContain('p=2'))
    await user.click(screen.getByRole('tab', { name: 'Generating 0' }))
    expect(await screen.findByText('No matching calls')).toBeVisible()
    expect(router.state.location.search).toEqual({
      kind: 'video',
      status: 'running',
    })
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(await screen.findAllByRole('row')).toHaveLength(5)
    expect(router.state.location.search).toEqual({})
  })

  it('finds a call by its ID', async () => {
    const { user } = await openPage()
    await user.type(
      screen.getByRole('searchbox', {
        name: 'Search by task ID or request ID',
      }),
      ' task_done {Enter}'
    )
    await waitFor(() =>
      expect(listRequests().at(-1)).toContain('id=task_done&')
    )
  })

  it('offers a retry when the list cannot be loaded', async () => {
    const working = vi.mocked(api.get).getMockImplementation()
    vi.mocked(api.get).mockImplementation(async (url, config) =>
      url.startsWith('/api/log/self/calls?')
        ? { data: { success: false, message: 'offline' } }
        : working?.(url, config)
    )
    const { user } = await openPage()
    expect(await screen.findByText('Failed to load the records')).toBeVisible()
    if (working) vi.mocked(api.get).mockImplementation(working)
    await user.click(screen.getByRole('button', { name: /retry|try again/i }))
    expect(await screen.findAllByRole('row')).toHaveLength(5)
  })
})
