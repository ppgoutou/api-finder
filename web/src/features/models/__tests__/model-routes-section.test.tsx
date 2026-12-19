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
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { ModelRoutesSection } from '../components/model-routes-section'
import type { ModelRouteSettings, ModelRouteView } from '../types'

const settings: ModelRouteSettings = {
  retry_times: 2,
  success_window_minutes: 60,
  min_margin_percent: 15,
  margin_alert_per_hour: 5,
  success_floor_percent: 80,
  success_floor_min_requests: 10,
  cost_tolerance_percent: 10,
  backup_share_percent: 2,
  max_wait_seconds: 0,
  breaker_enabled: true,
  breaker_failure_threshold: 6,
  breaker_min_minutes: 3,
  breaker_reset_minutes: 10,
  breaker_min_users: 0,
  breaker_slow_failure_threshold: 6,
  breaker_slow_min_users: 2,
  breaker_slow_min_minutes: 60,
  breaker_slow_reset_minutes: 1440,
  breaker_pause_minutes: 30,
  breaker_takedown_hint_hours: 24,
  breaker_notify_enabled: true,
}

const views: ModelRouteView[] = [
  {
    model_name: 'video',
    route: { mode: '' },
    cost_example: '5s 720p',
    lines: [
      {
        channel_id: 1,
        channel_name: 'North',
        enabled: true,
        priority: 10,
        weight: 0,
        cost: 0.5,
        success: { successes: 9, total: 10 },
        groups: ['default'],
        routable: true,
      },
      {
        channel_id: 2,
        channel_name: 'South',
        enabled: true,
        priority: 5,
        weight: 0,
        cost: 0.2,
        success: { successes: 0, total: 0 },
        groups: ['default'],
        routable: true,
      },
      {
        channel_id: 3,
        channel_name: 'West',
        enabled: false,
        priority: 1,
        weight: 0,
        success: { successes: 0, total: 0 },
        groups: ['default'],
        routable: true,
      },
      {
        channel_id: 6,
        channel_name: 'Private',
        enabled: true,
        priority: 9,
        weight: 0,
        success: { successes: 0, total: 0 },
        groups: ['vip'],
        routable: false,
      },
    ],
    orders: [{ group: 'default', order: [[1], [2]] }],
  },
  {
    model_name: 'image',
    route: { mode: 'cost', lines: [{ channel_id: 4 }, { channel_id: 5 }] },
    lines: [
      {
        channel_id: 4,
        channel_name: 'East',
        enabled: true,
        priority: 0,
        weight: 0,
        success: { successes: 0, total: 0 },
        groups: ['default', 'vip'],
        routable: true,
      },
      {
        channel_id: 5,
        channel_name: 'Far',
        enabled: true,
        priority: 0,
        weight: 0,
        success: { successes: 0, total: 0 },
        groups: ['default', 'vip'],
        routable: true,
      },
    ],
    orders: [
      { group: 'default', order: [[5], [4]] },
      { group: 'vip', order: [[5], [4]] },
    ],
  },
]

function renderSection() {
  vi.spyOn(api, 'get').mockImplementation(async (url) => ({
    data: {
      success: true,
      data: url === '/api/models/route-settings' ? settings : views,
    },
  }))
  const put = vi
    .spyOn(api, 'put')
    .mockResolvedValue({ data: { success: true } })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <ModelRoutesSection />
    </QueryClientProvider>
  )
  return put
}

function modelCard(name: string): HTMLElement {
  return screen.getByText(name).closest('[data-slot="card"]') as HTMLElement
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ModelRoutesSection', () => {
  it('shows each line with its cost, recent results and the order now', async () => {
    renderSection()
    await screen.findByText('video')
    const card = within(modelCard('video'))

    expect(card.getByText('Reference cost is for: 5s 720p')).toBeTruthy()
    expect(card.getByText('$0.5000')).toBeTruthy()
    expect(card.getByText('90% (9/10)')).toBeTruthy()
    expect(card.getByText('Channel disabled')).toBeTruthy()
    expect(card.getByText('North → South')).toBeTruthy()
    expect(card.getByText('Order now for group default:')).toBeTruthy()
    expect(
      card.getByText('Not routed, the only line of its group: Private (vip)')
    ).toBeTruthy()
    expect(card.queryByRole('switch', { name: 'Use Private' })).toBeNull()
    expect(within(modelCard('image')).getAllByText('Far → East')).toHaveLength(
      2
    )
  })

  it('lists only the models with a route when that filter is picked', async () => {
    renderSection()
    await screen.findByText('video')

    await userEvent.click(
      screen.getAllByRole('combobox', { name: 'Route mode' })[0]
    )
    await userEvent.click(
      await screen.findByRole('option', { name: 'With a route' })
    )

    expect(screen.queryByText('video')).toBeNull()
    expect(screen.getByText('image')).toBeTruthy()
  })

  it('saves a primary and backup route in the order and lines picked', async () => {
    const put = renderSection()
    await screen.findByText('video')
    const card = within(modelCard('video'))
    expect(
      (card.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled
    ).toBe(true)

    await userEvent.click(card.getByRole('combobox', { name: 'Route mode' }))
    await userEvent.click(
      await screen.findByRole('option', { name: 'Primary and backup' })
    )
    await userEvent.click(card.getAllByRole('button', { name: 'Move down' })[0])
    await userEvent.click(card.getByRole('switch', { name: 'Use West' }))
    expect(card.getByText('Save to see the new order')).toBeTruthy()
    await userEvent.click(card.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(put).toHaveBeenCalledWith('/api/models/routes', {
        model_name: 'video',
        mode: 'failover',
        lines: [
          { channel_id: 2 },
          { channel_id: 1 },
          { channel_id: 3, off: true },
        ],
      })
    )
  })

  it('saves a model’s own minimum margin, and blank follows the settings', async () => {
    const put = renderSection()
    await screen.findByText('image')
    const card = within(modelCard('image'))
    const margin = card.getByRole('spinbutton', {
      name: 'Minimum margin for this model (%)',
    }) as HTMLInputElement
    expect(margin.placeholder).toBe('15')

    fireEvent.change(margin, { target: { value: '25' } })
    await userEvent.click(card.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith('/api/models/routes', {
        model_name: 'image',
        mode: 'cost',
        lines: [{ channel_id: 4 }, { channel_id: 5 }],
        min_margin_percent: 25,
      })
    )

    fireEvent.change(margin, { target: { value: '' } })
    expect(
      (card.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled
    ).toBe(true)
  })

  it('saves a group’s own mode and the lines it turns off', async () => {
    const put = renderSection()
    await screen.findByText('image')
    const card = within(modelCard('image'))
    expect(
      card.queryByRole('switch', { name: 'Use East in group vip' })
    ).toBeNull()

    await userEvent.click(
      card.getByRole('combobox', { name: 'Route mode of group vip' })
    )
    await userEvent.click(
      await screen.findByRole('option', { name: 'Primary and backup' })
    )
    await userEvent.click(
      card.getByRole('switch', { name: 'Use East in group vip' })
    )
    await userEvent.click(card.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith('/api/models/routes', {
        model_name: 'image',
        mode: 'cost',
        lines: [{ channel_id: 4 }, { channel_id: 5 }],
        group_routes: { vip: { mode: 'failover', off: [4] } },
      })
    )
  })
})

describe('routing settings', () => {
  it('saves retries, the success window and the auto pause in one go', async () => {
    const put = renderSection()
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: 'Routing settings' })
    )
    const dialog = await screen.findByRole('dialog', {
      name: 'Routing settings',
    })
    const retries = within(dialog).getByRole('spinbutton', {
      name: 'Maximum retries',
    })
    expect(retries).toHaveValue(2)
    fireEvent.change(retries, { target: { value: '3' } })
    const window = within(dialog).getByRole('spinbutton', {
      name: 'Success window (minutes)',
    })
    fireEvent.change(window, { target: { value: '30' } })
    const margin = within(dialog).getByRole('spinbutton', {
      name: 'Minimum margin (%)',
    })
    fireEvent.change(margin, { target: { value: '20' } })
    const tolerance = within(dialog).getByRole('spinbutton', {
      name: 'Cost tolerance (%)',
    })
    fireEvent.change(tolerance, { target: { value: '0' } })
    await user.click(
      within(dialog).getByRole('switch', { name: 'Enable model auto pause' })
    )
    // The fast rule's reset comes before the slow rule's.
    const [reset] = within(dialog).getAllByRole('spinbutton', {
      name: 'Count resets after (minutes)',
    })
    fireEvent.change(reset, { target: { value: '20' } })
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith('/api/models/route-settings', {
        ...settings,
        retry_times: 3,
        success_window_minutes: 30,
        min_margin_percent: 20,
        cost_tolerance_percent: 0,
        breaker_enabled: false,
        breaker_reset_minutes: 20,
      })
    )
  })

  it('refuses a success window under ten minutes', async () => {
    const put = renderSection()
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: 'Routing settings' })
    )
    const dialog = await screen.findByRole('dialog', {
      name: 'Routing settings',
    })
    const window = within(dialog).getByRole('spinbutton', {
      name: 'Success window (minutes)',
    })
    fireEvent.change(window, { target: { value: '5' } })
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(window).toHaveAttribute('aria-invalid', 'true'))
    expect(put).not.toHaveBeenCalledWith(
      '/api/models/route-settings',
      expect.anything()
    )
  })
})
