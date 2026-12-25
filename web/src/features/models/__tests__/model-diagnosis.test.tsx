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
import { useAuthStore } from '@/stores/auth-store'

import { DiagnosisActions } from '../components/diagnosis/diagnosis-actions'
import { DiagnosisSection } from '../components/diagnosis/diagnosis-section'
import { ModelIssueStrip } from '../components/diagnosis/model-issue-strip'
import {
  type ModelDiagnosis,
  type ModelIssue,
  urgentIssueCount,
} from '../lib/diagnosis'

const rules = {
  success_percent: 80,
  min_failures: 3,
  recent_requests: 20,
  recovered_run: 10,
  margin_below_points: 0,
  margin_near_points: 2,
  customer_errors: 5,
}

function issue(change: Partial<ModelIssue>): ModelIssue {
  return {
    id: 1,
    kind: 'unstable',
    topic: 'unstable',
    severity: 'critical',
    status: 'open',
    model_name: 'video',
    channel_id: 1,
    channel_name: 'North',
    first_seen_at: 1_700_000_000,
    last_seen_at: 1_700_000_000,
    ignored_until: 0,
    evidence: {
      successes: 31,
      failures: 19,
      excluded: 2,
      refused: 0,
      users: 4,
      recent: '1100110',
      recent_minutes: 30,
      state: 'ongoing',
      reasons: [{ text: 'upstream busy', count: 19 }],
      supplier_samples: ['task-1'],
      lines: [
        {
          channel_id: 1,
          channel_name: 'North',
          successes: 31,
          total: 50,
          median_seconds: 90,
          enabled: true,
        },
        {
          channel_id: 2,
          channel_name: 'South',
          successes: 40,
          total: 41,
          median_seconds: 60,
          enabled: true,
        },
      ],
    },
    ...change,
  } as ModelIssue
}

const margin = issue({
  id: 2,
  kind: 'margin',
  topic: 'margin',
  severity: 'warning',
  model_name: 'image',
  evidence: {
    successes: 0,
    failures: 0,
    excluded: 0,
    refused: 0,
    users: 0,
    other_lines: 0,
    floor: 0.2,
    can_reprice: true,
    margins: [{ group: 'vip', spec: '720p', margin: 0.12 }],
  },
})

function answer(issues: ModelIssue[], failed = false): ModelDiagnosis {
  return {
    issues,
    check: { at: 1_700_000_000, failed },
    rules,
    default_rules: { ...rules, success_percent: 75 },
    margin_floor: 0.2,
    check_every_minutes: 10,
  } as ModelDiagnosis
}

async function renderSection(
  data: ModelDiagnosis,
  proposal?: Record<string, unknown>
) {
  useAuthStore
    .getState()
    .auth.setUser({ id: 1, username: 'administrator', role: 100 })
  vi.spyOn(api, 'get').mockImplementation(async (path: string) => ({
    data: {
      success: true,
      data: path.includes('/reprice') ? proposal : data,
    },
  }))
  const root = createRootRoute()
  const page = createRoute({
    getParentRoute: () => root,
    path: '/',
    component: () => (
      <>
        <ModelIssueStrip modelName='image' />
        <DiagnosisActions />
        <DiagnosisSection />
      </>
    ),
  })
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

afterEach(() => {
  useAuthStore.getState().auth.setUser(null)
  vi.restoreAllMocks()
})

describe('Model diagnosis', () => {
  it('counts only open serious issues and warnings', () => {
    expect(
      urgentIssueCount([
        issue({}),
        margin,
        issue({ id: 3, severity: 'notice' }),
        issue({ id: 4, severity: 'recovering' }),
        issue({ id: 5, status: 'ignored' }),
      ])
    ).toBe(2)
  })

  it('opens an issue with its data, basis and buttons, and filters by kind', async () => {
    await renderSection(answer([issue({}), margin]))
    const user = userEvent.setup()

    const row = await screen.findByRole('button', { name: /Serious.*video/ })
    expect(row).toHaveTextContent('31 / 50')
    expect(screen.queryByText('upstream busy')).toBeNull()
    await user.click(row)
    expect(await screen.findByText('upstream busy')).toBeInTheDocument()
    expect(screen.getByText('Why it was raised')).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'South' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Low margin 1' }))
    expect(screen.queryByRole('button', { name: /Serious.*video/ })).toBeNull()
    expect(
      screen.getByRole('button', { name: /Warning.*image/ })
    ).toBeInTheDocument()
  })

  it('shows a video card model by its cards, with no price to raise', async () => {
    const cards = issue({
      id: 7,
      kind: 'margin',
      topic: 'card_margin',
      severity: 'warning',
      model_name: 'film-card',
      evidence: {
        successes: 0,
        failures: 0,
        excluded: 0,
        refused: 0,
        users: 0,
        other_lines: 1,
        floor: 0.2,
        card_margins: [
          { spec: '1080p', cards: 2, margin: 0.31 },
          { spec: '720p', cards: 1, margin: 0.167 },
        ],
      },
    })
    await renderSection(answer([cards]))
    const row = await screen.findByRole('button', {
      name: /Warning.*film-card/,
    })
    expect(row).toHaveTextContent('Card margin 16.7% is under the 20% floor')
    await userEvent.click(row)

    expect(await screen.findByText('Margin on video cards')).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: '16.7%' })).toBeInTheDocument()
    expect(screen.queryByText('Margin by user group')).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Change the cards' })
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Preview the new price' })
    ).toBeNull()
    expect(
      screen.queryByRole('button', { name: 'Set its own floor' })
    ).toBeNull()
  })

  it('pauses a line only after confirming, then checks again', async () => {
    await renderSection(answer([issue({})]))
    const post = vi.spyOn(api, 'post').mockResolvedValue({
      data: { success: true, data: answer([]) },
    })
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: /Serious.*video/ })
    )
    await user.click(
      await screen.findByRole('button', { name: 'Pause this line' })
    )
    expect(post).not.toHaveBeenCalled()
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Confirm',
      })
    )

    expect(
      await screen.findByText('Every model runs normally')
    ).toBeInTheDocument()
    expect(post.mock.calls.map((call) => call[0])).toEqual([
      '/api/models/lines/pause',
      '/api/models/diagnosis/check',
    ])
    expect(post.mock.calls[0][1]).toEqual({
      model_name: 'video',
      channel_id: 1,
      paused: true,
    })
  })

  it('offers no pause when no other line can take over', async () => {
    const alone = issue({})
    alone.evidence.lines = alone.evidence.lines?.slice(0, 1)
    await renderSection(answer([alone]))
    await userEvent.click(
      await screen.findByRole('button', { name: /Serious.*video/ })
    )
    expect(
      await screen.findByRole('button', {
        name: 'Copy feedback for the supplier',
      })
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Pause this line' })).toBeNull()
  })

  it('saves a new price only after its preview is confirmed', async () => {
    await renderSection(answer([margin]), {
      model_name: 'image',
      floor: 0.2,
      tiers: { base: { percent: 25 } },
      rows: [
        {
          group: 'vip',
          spec: '720p',
          price_before: 1,
          price_after: 1.1,
          margin_before: 0.12,
          margin_after: 0.2,
        },
      ],
    })
    const put = vi
      .spyOn(api, 'put')
      .mockResolvedValue({ data: { success: true, data: {} } })
    vi.spyOn(api, 'post').mockResolvedValue({
      data: { success: true, data: answer([]) },
    })
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: /Warning.*image/ })
    )
    await user.click(
      await screen.findByRole('button', { name: 'Preview the new price' })
    )
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText('720p')).toBeInTheDocument()
    expect(put).not.toHaveBeenCalled()
    await user.click(
      within(dialog).getByRole('button', { name: 'Confirm new price' })
    )
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
    expect(put.mock.calls[0][1]).toEqual({
      model_name: 'image',
      tiers: { base: { percent: 25 } },
    })
  })

  it('ignores an issue and shows it again from the ignored list', async () => {
    await renderSection(answer([issue({})]))
    const post = vi
      .spyOn(api, 'post')
      .mockResolvedValueOnce({
        data: { success: true, data: answer([issue({ status: 'ignored' })]) },
      })
      .mockResolvedValueOnce({
        data: { success: true, data: answer([issue({})]) },
      })
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: /Serious.*video/ })
    )
    await user.click(await screen.findByRole('button', { name: '7 days' }))
    expect(
      await screen.findByText('Every model runs normally')
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Ignored 1' }))
    await user.click(
      await screen.findByRole('button', { name: /Serious.*video/ })
    )
    await user.click(
      await screen.findByRole('button', { name: 'Show it again' })
    )
    await waitFor(() => expect(post).toHaveBeenCalledTimes(2))
    expect(post.mock.calls.map((call) => call[1])).toEqual([
      expect.objectContaining({ id: 1, hours: 168 }),
      expect.objectContaining({ id: 1, restore: true }),
    ])
  })

  it('says when the latest check failed and still shows the last result', async () => {
    await renderSection(answer([issue({})], true))
    expect(
      await screen.findByText(/The latest check did not finish/)
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /Serious.*video/ })
    ).toBeInTheDocument()
  })

  it('restores the default rules and refuses a run longer than the window', async () => {
    await renderSection(answer([]))
    const put = vi
      .spyOn(api, 'put')
      .mockResolvedValue({ data: { success: true, data: answer([]) } })
    const user = userEvent.setup()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Rules' })).toBeEnabled()
    )
    await user.click(screen.getByRole('button', { name: 'Rules' }))
    const run = await screen.findByLabelText(
      'Successes in a row that count as recovering'
    )
    fireEvent.change(run, { target: { value: '30' } })
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(
      await screen.findByText('Must not exceed the number of recent requests')
    ).toBeInTheDocument()
    expect(put).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Restore defaults' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
    expect(put.mock.calls[0][1]).toEqual({ ...rules, success_percent: 75 })
  })

  it('points a model page at the open issues of that model only', async () => {
    await renderSection(answer([issue({}), margin]))
    const link = await screen.findByRole('button', {
      name: 'View diagnosis',
    })
    expect(link).toHaveAttribute('href', '/models/diagnosis?issue_model=image')
  })
})
