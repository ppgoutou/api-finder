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
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getOpsDashboard } from '../../../api'
import type { OpsDashboardData, OpsPeriodStats } from '../../../types'
import { OpsDashboard } from '../ops-dashboard'

vi.mock('../../../api', () => ({
  getOpsDashboard: vi.fn(),
  getOpsSupplierBalances: vi.fn(async () => ({
    success: true,
    data: { suppliers: [], checked_at: 0 },
  })),
}))
vi.mock('../ops-chart', () => ({ OpsChart: () => null }))

const emptyPeriod: OpsPeriodStats = {
  topup_quota: 0,
  topup_orders: 0,
  refund_quota: 0,
  refund_orders: 0,
  disputed_orders: 0,
  closed_orders: 0,
  new_users: 0,
  payers: 0,
  new_payers: 0,
  active_users: 0,
  used_quota: 0,
  other_credit_quota: 0,
  test_credit_quota: 0,
  registered_payers: 0,
  repeat_payers: 0,
  redemptions: 0,
  redemption_quota: 0,
  task_success: 0,
  task_failure: 0,
  task_avg_seconds: 0,
  task_median_seconds: 0,
}

const emptyDashboard: OpsDashboardData = {
  current: emptyPeriod,
  previous: emptyPeriod,
  wallet: {
    topup_quota: 0,
    all_channels_quota: 0,
    used_quota: 0,
    pending_task_quota: 0,
    balance_quota: 0,
    prepaid_unspent_quota: 0,
    negative_users: 0,
    negative_quota: 0,
    other_credit: { redemption_quota: 0, rebate_quota: 0, checkin_quota: 0 },
    recent_used_quota: 0,
    recent_used_seconds: 604800,
    test_credit: {
      granted_quota: 0,
      used_quota: 0,
      users: 0,
      used_up_users: 0,
      paid_after_users: 0,
    },
  },
  users: { registered: 0, total_payers: 0, repeat_payers: 0, dormant: 0 },
  pending: { pending: 0, overdue: 0 },
  channels: [],
  trend: [],
  models: [],
  model_perf: [],
  tasks: {
    success: 0,
    failure: 0,
    in_progress: 0,
    queued: 0,
    fail_reasons: [],
  },
  upstream: [],
  top_users: [],
  alerts: {
    overdue_orders: 0,
    usdt_exceptions: 0,
    disputed_orders: 0,
    low_balance_channels: 0,
  },
  live: { tasks_in_progress: 0, tasks_queued: 0 },
  funnel: { registered: 0, active: 0, paid: 0, repeat: 0 },
  sources: [],
  inviters: [],
  topup_tiers: [],
  model_durations: [],
}

function renderDashboard() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <OpsDashboard />
    </QueryClientProvider>
  )
}

function lastRequest() {
  return vi.mocked(getOpsDashboard).mock.lastCall?.[0]
}

async function waitForRequests(count: number) {
  await waitFor(() => {
    expect(getOpsDashboard).toHaveBeenCalledTimes(count)
  })
}

describe('OpsDashboard date range', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 6, 10, 0, 0))
    vi.mocked(getOpsDashboard).mockReset()
    vi.mocked(getOpsDashboard).mockResolvedValue({
      success: true,
      data: emptyDashboard,
    })
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('opens on all-time totals', async () => {
    renderDashboard()
    await waitForRequests(1)

    expect(lastRequest()).toMatchObject({ all_time: true })
    expect(lastRequest()?.start_timestamp).toBeUndefined()
    expect(
      await screen.findByText('Lifetime usage excluding running tasks, test credit included')
    ).toBeTruthy()
  })

  it('shows only the period figures once a period is picked', async () => {
    vi.mocked(getOpsDashboard).mockResolvedValue({
      success: true,
      data: {
        ...emptyDashboard,
        current: { ...emptyPeriod, topup_quota: 500000 },
        wallet: { ...emptyDashboard.wallet, topup_quota: 9 * 500000 },
      },
    })
    renderDashboard()
    await waitForRequests(1)
    await userEvent.click(screen.getByRole('tab', { name: 'Last 7 days' }))
    await waitForRequests(2)

    await screen.findByText('Usage in this period excluding running tasks, test credit included')
    expect(screen.queryByText('Test credit used')).toBeNull()
  })

  it('adds up profit only over channels with a supplier cost', async () => {
    const channel = {
      count: 0,
      balance: 0,
      balance_updated_time: 0,
      task_success: 0,
      task_failure: 0,
      recent_daily_quota: null,
      recent_hour_quota: 0,
      task_cost_quota: 0,
      task_cost_charged: 0,
      task_cost_estimated: 0,
      supply_cost_quota: 0,
      supply_covered_quota: 0,
      supply_estimated_quota: 0,
    }
    vi.mocked(getOpsDashboard).mockResolvedValue({
      success: true,
      data: {
        ...emptyDashboard,
        upstream: [
          {
            ...channel,
            channel_id: 1,
            name: 'costed',
            quota: 1250000,
            cost_quota: 1000000,
            cost_status: 'ok',
          },
          {
            ...channel,
            channel_id: 2,
            name: 'untracked',
            quota: 900000,
            cost_quota: 0,
            cost_status: 'no_token',
          },
          {
            ...channel,
            channel_id: 3,
            name: 'broken',
            quota: 100000,
            cost_quota: 0,
            cost_status: 'error',
            cost_error: 'supplier down',
          },
        ],
      },
    })
    renderDashboard()

    const broken = await screen.findByText('Failed to fetch')
    expect(broken.getAttribute('title')).toBe('supplier down')
    const total = screen
      .getByText('Total of channels with a cost')
      .closest('tr')
    expect(total?.textContent).toContain('20%')
  })

  it('filters on Stripe, USDT and redemption codes only', async () => {
    renderDashboard()
    await waitForRequests(1)

    const tabs = within(
      screen.getByText('Top-up channel').parentElement as HTMLElement
    ).getAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'All',
      'Stripe',
      'USDT',
      'Redemption codes',
    ])
    await userEvent.click(screen.getByRole('tab', { name: 'Redemption codes' }))
    await waitForRequests(2)

    expect(lastRequest()).toMatchObject({ channel: 'redemption' })
  })

  it('takes 5% of Stripe top-ups as fees in the net profit', async () => {
    vi.mocked(getOpsDashboard).mockResolvedValue({
      success: true,
      data: {
        ...emptyDashboard,
        channels: [
          {
            channel: 'stripe',
            total_quota: 0,
            topup_quota: 2000000,
            topup_orders: 1,
            pending: 0,
            overdue: 0,
            closed_orders: 0,
            failed_orders: 0,
            expired_orders: 0,
            refund_orders: 0,
            disputed_orders: 0,
          },
        ],
        upstream: [
          {
            channel_id: 1,
            name: 'costed',
            quota: 1000000,
            cost_quota: 500000,
            cost_status: 'ok',
            count: 1,
            balance: 0,
            balance_updated_time: 0,
            task_success: 0,
            task_failure: 0,
            recent_daily_quota: null,
            recent_hour_quota: 0,
            task_cost_quota: 0,
            task_cost_charged: 0,
            task_cost_estimated: 0,
            supply_cost_quota: 0,
            supply_covered_quota: 0,
            supply_estimated_quota: 0,
          },
        ],
      },
    })
    renderDashboard()

    const fee = await screen.findByText(/^5% of Stripe top-ups/)
    expect(fee).toBeTruthy()
    expect(screen.getAllByText('Stripe fees (5%)').length).toBeGreaterThan(0)
  })

  it('marks a cost added up from task charges and says how it was counted', async () => {
    vi.mocked(getOpsDashboard).mockResolvedValue({
      success: true,
      data: {
        ...emptyDashboard,
        upstream: [
          {
            channel_id: 11,
            name: 'by-tasks',
            quota: 1000000,
            cost_quota: 700000,
            cost_status: 'ok',
            count: 3,
            balance: 0,
            balance_updated_time: 0,
            task_success: 3,
            task_failure: 0,
            recent_daily_quota: null,
            recent_hour_quota: 0,
            task_cost_quota: 700000,
            task_cost_charged: 2,
            task_cost_estimated: 1,
            cost_source: 'tasks',
            supply_cost_quota: 0,
            supply_covered_quota: 0,
            supply_estimated_quota: 0,
          },
        ],
      },
    })
    renderDashboard()

    const note = await screen.findByText('by task')
    expect(note.closest('td')?.getAttribute('title')).toBe(
      'Added up from the charges of 2 tasks; 1 tasks without one are priced at the same ratio'
    )
  })

  it('keeps what the supplier charged and compares it with the supply price', async () => {
    vi.mocked(getOpsDashboard).mockResolvedValue({
      success: true,
      data: {
        ...emptyDashboard,
        upstream: [
          {
            channel_id: 1,
            name: 'reported',
            quota: 1000000,
            cost_quota: 810000,
            cost_status: 'ok',
            cost_source: 'supplier',
            count: 3,
            balance: 0,
            balance_updated_time: 0,
            task_success: 0,
            task_failure: 0,
            recent_daily_quota: null,
            recent_hour_quota: 0,
            task_cost_quota: 0,
            task_cost_charged: 0,
            task_cost_estimated: 0,
            supply_cost_quota: 800000,
            supply_covered_quota: 900000,
            supply_estimated_quota: 80000,
          },
          {
            channel_id: 2,
            name: 'supplied',
            quota: 500000,
            cost_quota: 300000,
            cost_status: 'ok',
            cost_source: 'supply',
            count: 1,
            balance: 0,
            balance_updated_time: 0,
            task_success: 0,
            task_failure: 0,
            recent_daily_quota: null,
            recent_hour_quota: 0,
            task_cost_quota: 0,
            task_cost_charged: 0,
            task_cost_estimated: 0,
            supply_cost_quota: 300000,
            supply_covered_quota: 500000,
            supply_estimated_quota: 0,
          },
        ],
      },
    })
    renderDashboard()

    const actual = await screen.findByText('actual charge')
    expect(actual.closest('td')?.getAttribute('title')).toMatch(
      /^What the supplier charged, read from its logs\. At the supply price it comes to .+\.$/
    )
    const supply = screen.getByText('supply price')
    expect(supply.closest('td')?.getAttribute('title')).toMatch(
      /^At the supply price recorded on .+ of revenue; .+ estimated at the same ratio\.$/
    )
  })

  it('links every dashboard section from the section navigation', async () => {
    renderDashboard()
    await waitForRequests(1)

    const nav = screen.getByRole('navigation', { name: 'Dashboard sections' })
    const links = within(nav).getAllByRole('link')
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '#ops-overview',
      '#ops-wallet',
      '#ops-users',
      '#ops-orders',
      '#ops-models',
      '#ops-upstream',
    ])
    for (const link of links) {
      const id = link.getAttribute('href')?.slice(1) ?? ''
      expect(document.getElementById(id)).toBeTruthy()
    }
  })

  it('reaches the present when refreshed on a page that stayed open', async () => {
    renderDashboard()
    await waitForRequests(1)
    await userEvent.click(screen.getByRole('tab', { name: 'Last 7 days' }))
    await waitForRequests(2)
    await screen.findByRole('heading', { name: 'Wallet' })

    vi.setSystemTime(new Date(2026, 10, 6, 11, 0, 0))
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    await waitForRequests(3)

    expect(lastRequest()?.end_timestamp).toBe(
      new Date(2026, 10, 6, 11, 0, 0).getTime() / 1000
    )
  })

  it('reaches the present when another range is picked later', async () => {
    renderDashboard()
    await waitForRequests(1)

    vi.setSystemTime(new Date(2026, 10, 6, 11, 0, 0))
    await userEvent.click(screen.getByRole('tab', { name: 'Today' }))
    await waitForRequests(2)

    expect(lastRequest()).toMatchObject({
      start_timestamp: new Date(2026, 10, 6).getTime() / 1000,
      end_timestamp: new Date(2026, 10, 6, 11, 0, 0).getTime() / 1000,
    })
  })

  it('asks for dates instead of showing another period for an empty custom range', async () => {
    renderDashboard()
    await waitForRequests(1)
    await screen.findByRole('heading', { name: 'Wallet' })

    await userEvent.click(screen.getByRole('tab', { name: 'Custom' }))

    expect(
      await screen.findByText('Select a start and end date to see the figures')
    ).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Wallet' })).toBeNull()
    expect(getOpsDashboard).toHaveBeenCalledTimes(1)
  })
})
