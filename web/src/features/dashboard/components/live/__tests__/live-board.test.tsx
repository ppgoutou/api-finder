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
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  getLiveFailures,
  getLiveTasks,
  getLiveUpstream,
  getLiveUsage,
  getOpsSupplierBalances,
} from '../../../api'
import type { LiveTasks, LiveUsage } from '../../../types'
import { LiveBoard } from '../live-board'

vi.mock('../../../api', () => ({
  getLiveTasks: vi.fn(),
  getLiveUsage: vi.fn(),
  getLiveFailures: vi.fn(),
  getLiveUpstream: vi.fn(),
  getOpsSupplierBalances: vi.fn(),
}))
vi.mock('../../ops/ops-chart', () => ({ OpsChart: () => null }))

const tasks: LiveTasks = {
  now: 1000,
  queued: 3,
  running: 4,
  overdue: 1,
  queued_longest_seconds: 95,
  success: 190,
  failure: 10,
  models: [
    {
      model_name: 'video-a',
      queued: 3,
      running: 3,
      overdue: 1,
      progress: [
        { progress: 20, count: 2, overdue: 0 },
        { progress: 50, count: 1, overdue: 1 },
      ],
    },
    {
      model_name: '',
      queued: 0,
      running: 1,
      overdue: 0,
      progress: [{ progress: 0, count: 1, overdue: 0 }],
    },
  ],
  hours: Array.from({ length: 24 }, (_, index) => ({
    start: index * 3600,
    success: index,
    failure: index % 3,
  })),
}

const usage: LiveUsage = {
  now: 1000,
  quota: 500_000,
  count: 321,
  rpm: 7,
  tpm: 4200,
  models: [
    { name: 'video-a', count: 300, quota: 400_000 },
    { name: 'chat-b', count: 21, quota: 100_000 },
  ],
  channels: [{ name: 'alpha', channel_id: 1, count: 321, quota: 500_000 }],
  hours: Array.from({ length: 24 }, (_, index) => ({
    start: index * 3600,
    count: index,
  })),
}

function renderBoard() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <LiveBoard />
    </QueryClientProvider>
  )
}

/** The card or panel whose heading has the given text. */
function region(heading: string) {
  const title = screen.getByText(heading, { selector: 'span, h2' })
  const box = title.closest('section') ?? title.parentElement?.parentElement
  if (!box) throw new Error(`no region for ${heading}`)
  return within(box as HTMLElement)
}

describe('LiveBoard', () => {
  beforeEach(() => {
    vi.mocked(getLiveTasks).mockResolvedValue({ success: true, data: tasks })
    vi.mocked(getLiveUsage).mockResolvedValue({ success: true, data: usage })
    vi.mocked(getLiveUpstream).mockResolvedValue({ success: true, data: [] })
    vi.mocked(getOpsSupplierBalances).mockResolvedValue({
      success: true,
      data: {
        suppliers: [
          {
            host: 'alpha.example',
            name: 'Alpha',
            channels: [{ id: 1, name: 'alpha' }],
            source: 'monitor',
            balance_usd: 88,
          },
        ],
        checked_at: 1000,
      },
    } as Awaited<ReturnType<typeof getOpsSupplierBalances>>)
    vi.mocked(getLiveFailures).mockResolvedValue({
      success: true,
      data: {
        total: 10,
        categories: [
          { category: 'timeout', count: 7 },
          { category: 'brand_new_kind', count: 3 },
        ],
        channels: [{ channel_id: 1, name: 'alpha', count: 10 }],
      },
    })
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('shows the task figures, success rate and waiting time', async () => {
    renderBoard()

    expect(await screen.findByText('3 queued, 4 generating')).toBeTruthy()
    expect(region('Unfinished tasks').getByText('7')).toBeTruthy()
    expect(screen.getByText('Longest wait 1 min')).toBeTruthy()
    expect(region('Completed today').getByText('190')).toBeTruthy()
    expect(region('Completed today').getByText('95%')).toBeTruthy()
    expect(region('Failed today').getByText('10')).toBeTruthy()
    // Finished tasks draw their last 24 hours at once, without waiting for
    // a second sample.
    expect(
      region('Completed today').getByRole('img', { name: 'Last 24 hours' })
    ).toBeTruthy()
    expect(
      region('Failed today').getByRole('img', { name: 'Last 24 hours' })
    ).toBeTruthy()
  })

  it('lists each model with its queued, running and total counts', async () => {
    renderBoard()

    const panel = region('Task progress distribution')
    const row = (await panel.findByText('video-a')).closest('tr')
    expect(row?.textContent).toContain('video-a')
    const cells = within(row as HTMLElement).getAllByRole('cell')
    expect(cells.slice(2).map((cell) => cell.textContent)).toEqual([
      '3',
      '3',
      '6',
    ])
    expect(panel.getByText('Unknown model')).toBeTruthy()
    expect(panel.getByText('2 models, 7 tasks')).toBeTruthy()
  })

  it('switches the progress panel to the stage summary', async () => {
    renderBoard()
    const panel = region('Task progress distribution')
    await panel.findByText('video-a')

    await userEvent.click(panel.getByRole('tab', { name: 'Stage summary' }))

    expect(panel.getByText('Tasks by stage')).toBeTruthy()
    expect(panel.getAllByTitle('Over 5 minutes: 1')).toHaveLength(1)
    expect(panel.getAllByTitle('Under half way: 2')).toHaveLength(1)
  })

  it('shows today’s usage and each supplier wallet with its usage', async () => {
    renderBoard()

    const usagePanel = region('Usage today')
    expect(await usagePanel.findByText('321')).toBeTruthy()
    expect(usagePanel.getByText('4,200')).toBeTruthy()
    expect(usagePanel.getByText('276 calls in this window')).toBeTruthy()

    const wallets = region('Supplier balance and usage')
    const row = (await wallets.findByText('Alpha')).closest('tr')
    expect(row?.textContent).toContain('$88')
    expect(row?.textContent).toContain('321')
    expect(row?.textContent).toContain('No recent usage')
  })

  it('reads the failure summary only when it is opened', async () => {
    renderBoard()
    await screen.findByText('3 queued, 4 generating')
    expect(getLiveFailures).not.toHaveBeenCalled()

    await userEvent.click(
      screen.getByRole('button', { name: 'View failure summary' })
    )

    const dialog = within(await screen.findByRole('dialog'))
    expect(await dialog.findByText('Timed out')).toBeTruthy()
    // A category this page has no text for is shown as the server names it.
    expect(dialog.getByText('brand_new_kind')).toBeTruthy()
    expect(dialog.getByText('alpha')).toBeTruthy()
    expect(getLiveFailures).toHaveBeenCalledTimes(1)
  })

  it('asks for every part again when Refresh is clicked', async () => {
    renderBoard()
    await screen.findByText('3 queued, 4 generating')
    await region('Supplier balance and usage').findByText('Alpha')

    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))

    await vi.waitFor(() => {
      expect(getLiveTasks).toHaveBeenCalledTimes(2)
      expect(getLiveUsage).toHaveBeenCalledTimes(2)
      expect(getOpsSupplierBalances).toHaveBeenCalledTimes(2)
      expect(getLiveUpstream).toHaveBeenCalledTimes(2)
    })
  })

  it('shows an error with a retry when the tasks cannot be read', async () => {
    vi.mocked(getLiveTasks).mockRejectedValue(new Error('boom'))
    renderBoard()

    expect(
      await screen.findByText('Failed to load the live board')
    ).toBeTruthy()
    expect(screen.getByText('boom')).toBeTruthy()
  })
})
