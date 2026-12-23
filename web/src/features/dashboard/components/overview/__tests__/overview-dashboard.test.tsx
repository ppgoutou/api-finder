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
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { STUDIO_WORKS_QUERY_KEY } from '@/features/video-studio/constants'
import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { OverviewDashboard } from '../overview-dashboard'

const NOW = Math.floor(Date.now() / 1000)
const VIDEO_URL = `https://api.example.com/v1/tasks/task-1/artifacts/video/content?access=${'a'.repeat(43)}`
const KEY = {
  id: 1,
  name: 'App key',
  key: 'Xk29********7fQa',
  status: 1,
  used_quota: 0,
  created_time: NOW - 3600,
  accessed_time: NOW - 3600,
}
const USED_KEY = { ...KEY, used_quota: 500, accessed_time: NOW - 60 }

function videoTask(status: string, extra: Record<string, unknown> = {}) {
  return {
    task_id: `task-${status}`,
    action: 'text_to_video',
    status,
    quota: 200000,
    submit_time: NOW - 80,
    properties: { origin_model_name: 'seedance-2.5-YH' },
    ...extra,
  }
}

let client: QueryClient
let keys: unknown[]
let tasks: unknown[]
let keysFail: boolean
let announcements: unknown[]
let counts: Record<string, number>

beforeEach(() => {
  // jsdom has no animations; the reason dialog's scroll area asks for them.
  Object.defineProperty(HTMLElement.prototype, 'getAnimations', {
    configurable: true,
    value: () => [],
  })
  window.localStorage.clear()
  window.localStorage.setItem('overview:view', 'developer')
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
  useAuthStore.getState().auth.setUser({ id: 1, username: 'viewer', role: 1 })
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  keys = []
  tasks = []
  keysFail = false
  announcements = []
  counts = { all: 0, SUCCESS: 0, FAILURE: 0 }
  vi.spyOn(api, 'post').mockImplementation(async (url) => {
    if (url === '/api/token/') {
      keys = [KEY]
      return { data: { success: true } }
    }
    return { data: { success: true, data: { key: 'real-key' } } }
  })
  vi.spyOn(api, 'get').mockImplementation(async (url, config) => {
    const ok = (data: unknown) => ({ data: { success: true, data } })
    if (url.includes('/artifacts')) {
      return ok({
        artifacts: [{ key: 'video', type: 'video', content_url: VIDEO_URL }],
      })
    }
    if (url.startsWith('/api/task')) {
      const query = new URLSearchParams(url.split('?')[1])
      if (query.get('start_timestamp')) {
        return ok({ items: [], total: counts[query.get('status') || 'all'] })
      }
      return ok({ items: tasks, total: tasks.length })
    }
    if (url.startsWith('/api/token/')) {
      if (keysFail) throw new Error('Keys unavailable')
      return ok({ items: keys })
    }
    if (url === '/api/log/self/spend') {
      const days =
        (config?.params.end_timestamp - config?.params.start_timestamp) / 86400
      return ok({
        quota: days > 6 ? 3500000 : 500000,
        first_charge_at: NOW - 7 * 86400,
      })
    }
    if (url === '/api/user/self') return ok({ quota: 5000000 })
    if (url === '/api/status') {
      return ok({
        server_address: 'https://api.example.com/',
        announcements_enabled: true,
        announcements,
      })
    }
    if (url.startsWith('/api/perf-metrics')) return ok({ models: [] })
    return ok([])
  })
})

afterEach(() => {
  cleanup()
  Reflect.deleteProperty(HTMLElement.prototype, 'getAnimations')
  client.clear()
  useAuthStore.setState(useAuthStore.getInitialState(), true)
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
  window.localStorage.clear()
})

async function renderOverview() {
  const router = createRouter({
    routeTree: createRootRoute({ component: OverviewDashboard }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

const readTasksAgain = () =>
  act(() => client.invalidateQueries({ queryKey: STUDIO_WORKS_QUERY_KEY }))

describe('overview views', () => {
  it('opens on the creator view and remembers the developer view once picked', async () => {
    window.localStorage.removeItem('overview:view')
    await renderOverview()

    const prompt = { name: 'What do you want to make today?' }
    expect(await screen.findByRole('textbox', prompt)).toBeVisible()
    expect(
      screen.queryByRole('link', { name: 'Open AI Studio' })
    ).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('tab', { name: 'API development' }))
    expect(await screen.findByText('0/3 done')).toBeVisible()
    expect(screen.queryByRole('textbox', prompt)).not.toBeInTheDocument()
    expect(window.localStorage.getItem('overview:view')).toBe('developer')
  })

  it('tells a creator about videos still being made, wherever they came from', async () => {
    window.localStorage.removeItem('overview:view')
    tasks = [videoTask('IN_PROGRESS')]
    await renderOverview()

    expect(await screen.findByText('Videos generating: 1')).toBeVisible()
    expect(screen.getByRole('link', { name: 'View progress' })).toHaveAttribute(
      'href',
      '/my-works'
    )
  })

  it('shows the latest announcement as one line, and nothing without one', async () => {
    const first = await renderOverview()
    await screen.findByText('0/3 done')
    expect(
      screen.queryByRole('button', { name: /^Announcements/ })
    ).not.toBeInTheDocument()
    first.unmount()
    client.clear()

    announcements = [{ id: 1, content: 'Maintenance tonight' }]
    await renderOverview()
    expect(
      await screen.findByRole('button', {
        name: 'Announcements: Maintenance tonight',
      })
    ).toBeVisible()
  })

  it('shows performance health to administrators only', async () => {
    const first = await renderOverview()
    await screen.findByText('0/3 done')
    expect(screen.queryByText('Performance health')).not.toBeInTheDocument()
    first.unmount()

    useAuthStore.getState().auth.setUser({ id: 1, username: 'a', role: 10 })
    await renderOverview()
    expect(await screen.findByText('Performance health')).toBeVisible()
  })
})

describe('first video guide', () => {
  it('leads from no key to a finished video, then to the usage view', async () => {
    const user = userEvent.setup()
    await renderOverview()

    await user.click(
      await screen.findByRole('button', { name: 'Create API Key' })
    )
    expect(await screen.findByText('1/3 done')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Copy Key' })).toBeVisible()

    tasks = [videoTask('IN_PROGRESS')]
    await readTasksAgain()
    expect(await screen.findByText('2/3 done')).toBeVisible()
    expect(screen.getByText(/^Waited 1m/)).toBeVisible()

    tasks = [videoTask('SUCCESS', { finish_time: NOW })]
    keys = [USED_KEY]
    await readTasksAgain()
    expect(await screen.findByText('Your first video is ready')).toBeVisible()
    expect(
      await screen.findByRole('button', { name: 'Download video' })
    ).toHaveAttribute('href', VIDEO_URL)
    await user.click(screen.getByRole('button', { name: 'See your API calls' }))
    expect(screen.getByRole('heading', { name: 'Recent calls' })).toBeVisible()
    expect(
      await screen.findByRole('button', { name: 'Download' })
    ).toHaveAttribute('href', VIDEO_URL)
  })

  it('sends the sample to this site and keeps the key a placeholder', async () => {
    await renderOverview()
    const code = await screen.findByText(/^curl /)
    await waitFor(() =>
      expect(code).toHaveTextContent('curl https://api.example.com/v1/videos')
    )
    expect(code).toHaveTextContent('Bearer YOUR_API_KEY')

    await userEvent.click(screen.getByRole('tab', { name: 'Python' }))
    expect(await screen.findByText(/^import requests/)).toBeVisible()
  })

  it('does not count videos made on the site before there was a key', async () => {
    tasks = [videoTask('SUCCESS')]
    await renderOverview()
    expect(await screen.findByText('0/3 done')).toBeVisible()
  })

  it('offers to try again when the keys cannot be read, instead of the guide', async () => {
    keysFail = true
    await renderOverview()
    expect(await screen.findByRole('button', { name: 'Retry' })).toBeVisible()
    expect(screen.queryByText('0/3 done')).not.toBeInTheDocument()
  })
})

describe('API usage view', () => {
  it('sums up balance, spend, success rate and running tasks', async () => {
    keys = [USED_KEY]
    tasks = [videoTask('IN_PROGRESS'), videoTask('SUCCESS')]
    counts = { all: 1001, SUCCESS: 999, FAILURE: 1 }
    await renderOverview()

    // 7 days of spend at 500,000 a day leave 10 days of a 5,000,000 balance.
    expect(
      await screen.findByText('Days left at your recent pace: about 10')
    ).toBeVisible()
    expect(await screen.findByText('99%')).toBeVisible()
    expect(screen.getByText('999 succeeded, 1 failed')).toBeVisible()
    expect(screen.getByText(/^Longest wait 1m/)).toBeVisible()
  })

  it('shows the cards a call took, and that a failed one gave them back', async () => {
    keys = [USED_KEY]
    tasks = [
      videoTask('SUCCESS', { quota: 0, video_cards: 2 }),
      videoTask('FAILURE', {
        quota: 0,
        video_cards: 1,
        video_cards_refunded: 1,
      }),
    ]
    await renderOverview()

    const table = await screen.findByRole('table')
    expect(
      within(table).getByRole('cell', { name: '2 video cards' })
    ).toBeInTheDocument()
    expect(
      within(table).getByRole('cell', { name: 'Cards returned' })
    ).toBeInTheDocument()
  })

  it('shows why a call failed and that it was refunded', async () => {
    keys = [USED_KEY]
    tasks = [
      videoTask('FAILURE', {
        fail_reason: 'Reference image unreachable',
        refunded_quota: 200000,
      }),
    ]
    await renderOverview()

    const table = await screen.findByRole('table')
    expect(within(table).getByText('Refunded')).toBeInTheDocument()
    await userEvent.click(
      within(table).getByRole('button', { name: 'How to fix' })
    )
    expect(
      within(await screen.findByRole('dialog')).getByText(
        'Reference image unreachable'
      )
    ).toBeVisible()
  })

  it('keeps the usage view for a busy account whose latest calls all still run', async () => {
    keys = [USED_KEY]
    tasks = Array.from({ length: 6 }, (_, index) =>
      videoTask('IN_PROGRESS', { task_id: `task-${index}` })
    )
    await renderOverview()
    expect(
      await screen.findByRole('heading', { name: 'Recent calls' })
    ).toBeVisible()
  })
})
