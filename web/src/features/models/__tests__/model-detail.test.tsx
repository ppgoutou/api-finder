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
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import { ModelDetail } from '../components/model-detail'
import type { Model, ModelMerge, ModelRouteView } from '../types'

vi.mock('@visactor/react-vchart', () => ({ VChart: () => null }))
vi.mock('@visactor/vchart', () => ({
  ThemeManager: { registerTheme: vi.fn(), setCurrentTheme: vi.fn() },
}))

const video: Model = {
  id: 7,
  model_name: 'video',
  display_name: 'Video Pro',
  description: 'Makes videos',
  tags: 'fast, hd',
  vendor_id: 3,
  status: 1,
  sync_official: 0,
  created_time: 0,
  updated_time: 0,
  name_rule: 0,
  square_state: 'visible',
  bound_channels: [{ name: 'North', type: 1 }],
  enable_groups: ['default'],
}

function route(name: string): ModelRouteView {
  return {
    model_name: name,
    route: { mode: 'success' },
    lines: [
      {
        channel_id: 1,
        channel_name: `${name}-north`,
        enabled: true,
        priority: 1,
        weight: 0,
        success: { successes: 0, total: 0 },
        groups: ['default'],
        routable: true,
      },
    ],
    orders: [{ group: 'default', order: [[1]] }],
  }
}

async function renderDetail(
  url: string,
  routes: ModelRouteView[] = [],
  merges: Record<string, ModelMerge> = {}
) {
  useAuthStore
    .getState()
    .auth.setUser({ id: 1, username: 'administrator', role: 100 })
  vi.spyOn(api, 'get').mockImplementation(async (path: string) => {
    if (path === '/api/models/') {
      return { data: { success: true, data: { items: [video], total: 1 } } }
    }
    if (path === '/api/vendors/') {
      return {
        data: {
          success: true,
          data: { items: [{ id: 3, name: 'Acme', status: 1 }] },
        },
      }
    }
    if (path === '/api/models/routes') {
      return { data: { success: true, data: routes } }
    }
    if (path === '/api/models/route-settings') {
      return { data: { success: true, data: { min_margin_percent: 20 } } }
    }
    if (path === '/api/models/merges') {
      return { data: { success: true, data: merges } }
    }
    return { data: { success: true, data: {} } }
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const root = createRootRoute()
  const authenticated = createRoute({
    getParentRoute: () => root,
    id: '_authenticated',
  })
  const detail = createRoute({
    getParentRoute: () => authenticated,
    path: 'models/detail/$modelName',
    validateSearch: (search: Record<string, unknown>) => ({
      tab: search.tab as 'overview' | 'routes' | undefined,
    }),
    component: ModelDetail,
  })
  const router = createRouter({
    routeTree: root.addChildren([authenticated.addChildren([detail])]),
    history: createMemoryHistory({ initialEntries: [url] }),
  })
  await router.load()
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

afterEach(() => {
  useAuthStore.getState().auth.setUser(null)
  vi.restoreAllMocks()
})

describe('ModelDetail', () => {
  it('shows the metadata and channels of the model in the address', async () => {
    await renderDetail('/models/detail/video')

    expect(await screen.findByText('Video Pro')).toBeTruthy()
    expect(screen.getByText('Acme')).toBeTruthy()
    expect(screen.getByText('fast, hd')).toBeTruthy()
    expect(screen.getByText('Makes videos')).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Overview' })).toBeTruthy()

    await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(await screen.findByRole('dialog')).toBeTruthy()
  })

  it('shows only this model on the routes tab', async () => {
    await renderDetail('/models/detail/video', [route('video'), route('image')])
    await screen.findByText('Video Pro')

    await userEvent.click(screen.getByRole('tab', { name: 'Routes' }))

    expect((await screen.findAllByText('video-north')).length).toBeGreaterThan(
      0
    )
    expect(screen.queryByText('image-north')).toBeNull()
  })

  it('shows the global minimum margin when the model sets none', async () => {
    await renderDetail('/models/detail/video?tab=routes', [route('video')])

    const label = await screen.findByText(/^Minimum margin:/)
    expect(label).toHaveTextContent('20%')
  })

  it('says so when the model has a single supplier line', async () => {
    await renderDetail('/models/detail/video?tab=routes', [route('image')])

    expect(
      await screen.findByText('This model has only one supplier line')
    ).toBeTruthy()
  })

  it('lists the old names of a merged model and splits it after confirming', async () => {
    await renderDetail('/models/detail/video', [], {
      video: {
        sources: ['video-YH', 'video-MF'],
        channels: [1, 2],
        created_at: 1,
      },
    })
    const post = vi
      .spyOn(api, 'post')
      .mockResolvedValue({ data: { success: true, data: {} } })
    const user = userEvent.setup()

    expect(
      await screen.findByRole('link', { name: 'video-YH' })
    ).toHaveAttribute('href', '/models/detail/video-YH')
    expect(screen.getByRole('link', { name: 'video-MF' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Split' }))
    expect(post).not.toHaveBeenCalled()
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Split' }))

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/api/models/merges/split', {
        target: 'video',
      })
    )
  })

  it('points an old name at the merged model it belongs to', async () => {
    await renderDetail('/models/detail/video', [], {
      'video-all': { sources: ['video'], channels: [1], created_at: 1 },
    })

    expect(
      await screen.findByRole('link', { name: 'video-all' })
    ).toHaveAttribute('href', '/models/detail/video-all')
    expect(screen.queryByRole('button', { name: 'Split' })).toBeNull()
  })
})
