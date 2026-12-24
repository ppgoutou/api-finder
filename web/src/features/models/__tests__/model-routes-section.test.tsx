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
import type {
  ModelRouteSettings,
  ModelRouteView,
  RouteLineHour,
} from '../types'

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

/** A day of hours with every attempt in the latest one. */
function day(
  successes: number,
  total: number,
  time?: { seconds: number; slowest: number }
): RouteLineHour[] {
  return Array.from({ length: 24 }, (_, index) => ({
    ts: 1_800_000_000 + index * 3600,
    successes: index === 23 ? successes : 0,
    total: index === 23 ? total : 0,
    // Every success of the hour was a task when times are given.
    timed: index === 23 && time ? successes : 0,
    seconds: index === 23 && time ? time.seconds : 0,
    slowest: index === 23 && time ? time.slowest : 0,
  }))
}

const views: ModelRouteView[] = [
  {
    model_name: 'video',
    route: { mode: 'success' },
    cost_example: '5s 720p',
    specs: [{ label: '', price: 1, costs: { '1': 0.5, '2': 0.2 } }],
    group_ratios: { default: 1, vip: 0.92 },
    lines: [
      {
        channel_id: 1,
        channel_name: 'North',
        enabled: true,
        priority: 10,
        weight: 0,
        cost: 0.5,
        success: { successes: 9, total: 10 },
        hourly: day(9, 10),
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
    // East earns 40% everywhere; Far earns 10% at 720p, under the 15% floor.
    specs: [
      { label: '720p', price: 1, costs: { '4': 0.6, '5': 0.9 } },
      { label: '1080p', price: 2, costs: { '4': 1.2, '5': 1 } },
      { label: '4k', price: 2, costs: { '4': 1.2, '5': 1 } },
    ],
    group_ratios: { default: 1, vip: 0.92 },
    refusals_24h: 3,
    lines: [
      {
        channel_id: 4,
        channel_name: 'East',
        enabled: true,
        priority: 0,
        weight: 0,
        success: { successes: 0, total: 0 },
        hourly: day(18, 20, { seconds: 1800, slowest: 245 }),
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
        hourly: day(2, 5, { seconds: 290, slowest: 150 }),
        groups: ['default', 'vip'],
        routable: true,
      },
    ],
    orders: [
      { group: 'default', order: [[5], [4]] },
      { group: 'vip', order: [[5], [4]] },
    ],
  },
  {
    model_name: 'clip',
    route: { mode: 'failover', lines: [{ channel_id: 7 }, { channel_id: 8 }] },
    lines: [
      {
        channel_id: 7,
        channel_name: 'First',
        enabled: true,
        priority: 0,
        weight: 0,
        success: { successes: 0, total: 0 },
        groups: ['default'],
        routable: true,
      },
      {
        channel_id: 8,
        channel_name: 'Second',
        enabled: true,
        priority: 0,
        weight: 0,
        success: { successes: 0, total: 0 },
        groups: ['default'],
        routable: true,
      },
    ],
    orders: [{ group: 'default', order: [[7], [8]] }],
  },
]

function renderSection(shown: ModelRouteView[] = views) {
  vi.spyOn(api, 'get').mockImplementation(async (url) => ({
    data: {
      success: true,
      data: url === '/api/models/route-settings' ? settings : shown,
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

function modelRow(name: string): HTMLElement {
  return screen
    .getByText(name)
    .closest('[data-slot="route-row"]') as HTMLElement
}

/** Opens a model's row and returns it. */
async function openRow(name: string) {
  await userEvent.click(screen.getByText(name))
  return within(modelRow(name))
}

/** Opens a model's route settings and returns the dialog. */
async function openSettings(name: string) {
  await userEvent.click(
    screen.getByRole('button', { name: `Route settings of ${name}` })
  )
  return within(await screen.findByRole('dialog', { name: 'Route settings' }))
}

function rowNames(): string[] {
  return [...document.querySelectorAll('[data-slot="route-row"]')].map(
    (row) => row.querySelector('.font-mono')?.textContent ?? ''
  )
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ModelRoutesSection', () => {
  it('sums up each model in its closed row: mode, a day of results, margins and alerts', async () => {
    renderSection()
    await screen.findByText('image')
    const row = within(modelRow('image'))

    expect(row.getByText('Lowest cost first')).toBeTruthy()
    expect(row.getByText('2 lines')).toBeTruthy()
    // 20 of 25 attempts succeeded across both lines.
    expect(row.getByText('80%')).toBeTruthy()
    expect(row.getByText('25')).toBeTruthy()
    expect(row.getByText('10% – 50%')).toBeTruthy()
    expect(row.getByText('1 under minimum margin')).toBeTruthy()
    expect(row.queryByText('East')).toBeNull()
    expect(
      within(modelRow('video')).getByText('1 channels disabled')
    ).toBeTruthy()
  })

  it('keeps room for the list scrollbar so opening a row does not shift its columns', async () => {
    renderSection()
    await screen.findByText('video')

    const list = modelRow('video').parentElement as HTMLElement

    expect(list.className).toContain('overflow-y-auto')
    expect(list.className).toContain('[scrollbar-gutter:stable]')
  })

  it('keeps the text of a row still while it is pressed and opened', async () => {
    renderSection()
    await screen.findByText('video')
    const row = modelRow('video')

    // The global pressed-button shrink would move every column of the row.
    expect(
      row.querySelector('[data-slot="collapsible-trigger"]')?.className
    ).toContain('active:transform-none!')
    // Scroll anchoring would jump the list when a lower row opens.
    expect(row.parentElement?.className).toContain('[overflow-anchor:none]')

    await openRow('video')
    // The rows of the opened tables do not slide in.
    expect(
      row.querySelector('[data-slot="collapsible-content"]')?.className
    ).toContain('[&_tbody_tr]:animate-none!')
  })

  it('opens and closes a row from a click on its arrow', async () => {
    renderSection()
    await screen.findByText('video')
    const arrow = modelRow('video').querySelector(
      '[data-slot="collapsible-trigger"] svg'
    ) as SVGElement
    const video = within(modelRow('video'))

    await userEvent.click(arrow)
    expect(video.getByText('9 / 10 succeeded')).toBeTruthy()

    await userEvent.click(arrow)
    await waitFor(() =>
      expect(video.queryByText('9 / 10 succeeded')).toBeNull()
    )
  })

  it('closes an open row from the button under its tables', async () => {
    Element.prototype.scrollIntoView = vi.fn()
    renderSection()
    await screen.findByText('video')
    const video = await openRow('video')
    expect(video.getByText('9 / 10 succeeded')).toBeTruthy()

    await userEvent.click(video.getByRole('button', { name: 'Collapse' }))

    await waitFor(() =>
      expect(video.queryByText('9 / 10 succeeded')).toBeNull()
    )
  })

  it('shows each line’s day, share and the order now when a row is opened', async () => {
    renderSection()
    await screen.findByText('video')
    const video = await openRow('video')

    expect(video.getByText('9 / 10 succeeded')).toBeTruthy()
    expect(video.getByText('100%')).toBeTruthy()
    expect(video.getByText('Channel disabled')).toBeTruthy()
    expect(video.getByText('North → South')).toBeTruthy()
    expect(video.getByText('Order now for group default:')).toBeTruthy()
    expect(
      video.getByText('Not routed, the only line of its group: Private (vip)')
    ).toBeTruthy()
    expect(video.queryByRole('switch', { name: 'Use Private' })).toBeNull()
    expect(
      video.getByRole('img', {
        name: 'Success of North by hour over 24 hours',
      }).children
    ).toHaveLength(24)

    const image = await openRow('image')
    // Both groups go in the same order, so it is said once.
    expect(image.getByText('Order now for group default, vip:')).toBeTruthy()
    expect(image.getAllByText('Far → East')).toHaveLength(1)
    expect(image.getByText('18 / 20 succeeded')).toBeTruthy()
    expect(
      image.getByText(/Refused for margin in 24 hours/).textContent
    ).toContain('Refused for margin in 24 hours: 3')
  })

  it('lists the lines by their real order with a priority column in front', async () => {
    renderSection()
    await screen.findByText('image')
    const image = await openRow('image')

    const table = image.getAllByRole('table')[0]
    expect(within(table).getAllByRole('columnheader')[0].textContent).toBe(
      'Priority'
    )
    const rows = within(table).getAllByRole('row').slice(1)
    // Far is cheaper, so it goes before East, which the route lists first.
    expect(rows.map((row) => row.textContent?.slice(0, 16))).toEqual([
      '1Tried firstFarG',
      '2EastGroups: def',
    ])

    // West's channel is disabled: it serves nothing, so it has no place.
    const video = await openRow('video')
    const west = video.getByText('West').closest('tr') as HTMLElement
    expect(within(west).getAllByRole('cell')[0].textContent).toBe('—')
  })

  it('shows each line’s average generation time, the fastest and how far the others are behind', async () => {
    renderSection()
    await screen.findByText('image')
    const image = await openRow('image')

    const east = within(
      image.getByText('18 / 20 succeeded').closest('tr') as HTMLElement
    )
    expect(east.getByText('1m 40s')).toBeTruthy()
    expect(east.getByText('Fastest')).toBeTruthy()
    expect(east.getByText('Slowest 4m 5s · 18 finished tasks')).toBeTruthy()
    const far = within(
      image.getByText('2 / 5 succeeded').closest('tr') as HTMLElement
    )
    expect(far.getByText('2m 25s')).toBeTruthy()
    expect(far.getByText('45s slower')).toBeTruthy()
    expect(far.queryByText('Fastest')).toBeNull()

    // North answered at once: its successes carry no generation time.
    const video = await openRow('video')
    const north = within(
      video.getByText('9 / 10 succeeded').closest('tr') as HTMLElement
    )
    expect(north.queryByText('Fastest')).toBeNull()
    expect(north.queryByText(/finished tasks/)).toBeNull()
  })

  it('lists price, cost and margin at each option and marks a margin under the floor', async () => {
    renderSection()
    await screen.findByText('image')
    const image = await openRow('image')

    expect(image.getByRole('columnheader', { name: 'East' })).toBeTruthy()
    expect(image.getByRole('columnheader', { name: 'Far' })).toBeTruthy()
    const row720 = within(
      image.getByRole('cell', { name: '720p' }).closest('tr') as HTMLElement
    )
    expect(row720.getByText('$1.0000')).toBeTruthy()
    expect(row720.getByText('$0.9000')).toBeTruthy()
    expect(row720.getByText('40%')).toBeTruthy()
    expect(row720.getByText('10%')).toBeTruthy()
    expect(
      row720.getByText('Under 15%, this option skips the line')
    ).toBeTruthy()
    // 1080p and 4k cost the same on both lines, so they share a row.
    expect(image.queryByRole('cell', { name: '1080p' })).toBeNull()
    const row1080 = within(
      image.getByText('1080p · 4k').closest('tr') as HTMLElement
    )
    expect(row1080.getByText('2 options at the same price')).toBeTruthy()
    expect(image.getAllByText('Line cost')).toHaveLength(4)
    expect(row1080.getByText('50%')).toBeTruthy()
    expect(
      row1080.queryByText('Under 15%, this option skips the line')
    ).toBeNull()

    // VIP pays 0.92 of the price, so every margin is thinner.
    await userEvent.click(screen.getByRole('button', { name: 'vip' }))
    expect(within(modelRow('image')).getByText('2.2% – 45.7%')).toBeTruthy()
    expect(row720.getByText('$0.9200')).toBeTruthy()
  })

  it('lists only the models with the picked route mode', async () => {
    renderSection()
    await screen.findByText('video')

    await userEvent.click(screen.getByRole('combobox', { name: 'Route mode' }))
    await userEvent.click(
      await screen.findByRole('option', { name: 'Lowest cost first' })
    )

    expect(screen.queryByText('video')).toBeNull()
    expect(screen.getByText('image')).toBeTruthy()
  })

  it('lists only the models with a thin margin, a paused line or a disabled channel when asked', async () => {
    renderSection()
    await screen.findByText('video')

    await userEvent.click(screen.getByRole('combobox', { name: 'Route mode' }))
    await userEvent.click(
      await screen.findByRole('option', { name: 'Needs attention' })
    )

    expect(rowNames()).toEqual(['image', 'video'])
  })

  it('puts the busiest model first, or sorts by name when picked', async () => {
    renderSection()
    await screen.findByText('video')
    expect(rowNames()).toEqual(['image', 'video', 'clip'])

    await userEvent.click(screen.getByRole('combobox', { name: 'Sort models' }))
    await userEvent.click(
      await screen.findByRole('option', { name: 'By model name' })
    )

    expect(rowNames()).toEqual(['clip', 'image', 'video'])
  })

  it('saves the mode picked in the settings dialog with the lines as listed', async () => {
    const put = renderSection()
    await screen.findByText('video')
    const dialog = await openSettings('video')

    await userEvent.click(dialog.getByRole('combobox', { name: 'Route mode' }))
    await userEvent.click(
      await screen.findByRole('option', { name: 'Primary and backup' })
    )
    await userEvent.click(dialog.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(put).toHaveBeenCalledWith('/api/models/routes', {
        model_name: 'video',
        mode: 'failover',
        lines: [{ channel_id: 1 }, { channel_id: 2 }, { channel_id: 3 }],
      })
    )
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Route settings' })
      ).toBeNull()
    )
  })

  it('saves a primary and backup route in the order and lines picked', async () => {
    const put = renderSection()
    await screen.findByText('clip')
    const row = await openRow('clip')
    expect(
      (row.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled
    ).toBe(true)

    await userEvent.click(row.getAllByRole('button', { name: 'Move down' })[0])
    await userEvent.click(row.getByRole('switch', { name: 'Use First' }))
    expect(row.getByText('Save to see the new order')).toBeTruthy()
    await userEvent.click(row.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(put).toHaveBeenCalledWith('/api/models/routes', {
        model_name: 'clip',
        mode: 'failover',
        lines: [{ channel_id: 8 }, { channel_id: 7, off: true }],
      })
    )
  })

  it('saves a model’s own minimum margin, and blank follows the settings', async () => {
    const put = renderSection()
    await screen.findByText('image')
    const dialog = await openSettings('image')
    const margin = dialog.getByRole('spinbutton', {
      name: 'Minimum margin for this model (%)',
    }) as HTMLInputElement
    expect(margin.placeholder).toBe('15')

    fireEvent.change(margin, { target: { value: '25' } })
    await userEvent.click(dialog.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith('/api/models/routes', {
        model_name: 'image',
        mode: 'cost',
        lines: [{ channel_id: 4 }, { channel_id: 5 }],
        min_margin_percent: 25,
      })
    )
  })

  it('moves a line of a tiered route to the tier picked for it', async () => {
    const put = renderSection(
      views.map((view) =>
        view.model_name === 'image'
          ? {
              ...view,
              route: {
                mode: 'tiered',
                lines: [{ channel_id: 4, weight: 3 }, { channel_id: 5 }],
              },
            }
          : view
      )
    )
    await screen.findByText('image')
    const row = await openRow('image')
    expect(row.getAllByRole('spinbutton', { name: 'Weight' })).toHaveLength(2)

    await userEvent.click(row.getByRole('combobox', { name: 'Tier of East' }))
    await userEvent.click(
      await screen.findByRole('option', { name: 'Route tier 2' })
    )
    await userEvent.click(row.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith('/api/models/routes', {
        model_name: 'image',
        mode: 'tiered',
        lines: [{ channel_id: 4, weight: 3, tier: 2 }, { channel_id: 5 }],
      })
    )
  })

  it('saves a model’s own session behavior, retries and longest wait, 0 included', async () => {
    const put = renderSection()
    await screen.findByText('image')
    const dialog = await openSettings('image')
    const retries = dialog.getByRole('spinbutton', {
      name: 'Retries for this model',
    }) as HTMLInputElement
    expect(retries.placeholder).toBe('2')

    fireEvent.change(retries, { target: { value: '0' } })
    fireEvent.change(
      dialog.getByRole('spinbutton', {
        name: 'Longest wait for this model (seconds)',
      }),
      { target: { value: '90' } }
    )
    await userEvent.click(
      dialog.getByRole('combobox', { name: 'Session behavior' })
    )
    await userEvent.click(
      await screen.findByRole('option', {
        name: 'Prefer the original channel, allow switching',
      })
    )
    await userEvent.click(dialog.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith('/api/models/routes', {
        model_name: 'image',
        mode: 'cost',
        lines: [{ channel_id: 4 }, { channel_id: 5 }],
        session_mode: 'prefer',
        retry_times: 0,
        max_wait_seconds: 90,
      })
    )
  })

  it('saves a group’s own mode and the lines it turns off', async () => {
    const put = renderSection()
    await screen.findByText('image')
    const dialog = await openSettings('image')
    expect(
      dialog.queryByRole('switch', { name: 'Use East in group vip' })
    ).toBeNull()

    await userEvent.click(
      dialog.getByRole('combobox', { name: 'Route mode of group vip' })
    )
    await userEvent.click(
      await screen.findByRole('option', { name: 'Primary and backup' })
    )
    await userEvent.click(
      dialog.getByRole('switch', { name: 'Use East in group vip' })
    )
    await userEvent.click(dialog.getByRole('button', { name: 'Save' }))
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
