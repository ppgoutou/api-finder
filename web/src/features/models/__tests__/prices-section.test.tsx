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
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { pricingOptions } from '@/features/model-pricing/pricing'
import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import { PricesSection } from '../components/prices-section'

// The section links to the video card models; the test has no router.
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  Link: (props: { children?: ReactNode }) => (
    <a href='/models/metadata'>{props.children}</a>
  ),
}))

const secondSchema = {
  seconds: { type: 'number', unit: 'second' },
  resolution: { enum: ['480p', '720p'] },
}

function secondEntry(name: string, price: number) {
  const configured = {
    'billing_setting.billing_mode': 'tiered_expr',
    'billing_setting.billing_expr': `u("resolution") == "480p" ? tier("480p", u("seconds") * ${price}) : tier("720p", u("seconds") * ${price * 2})`,
  }
  return {
    model_name: name,
    version: 'v1',
    configured,
    effective: configured,
    usage_schema: secondSchema,
  }
}

function imageEntry(name: string, price: number) {
  const configured = {
    'billing_setting.billing_mode': 'tiered_expr',
    'billing_setting.billing_expr': `tier("base", u("image_count") * ${price})`,
  }
  return {
    model_name: name,
    version: 'v1',
    configured,
    effective: configured,
    usage_schema: { image_count: { type: 'number', unit: 'count' } },
  }
}

const emptyReport = {
  channels: [],
  changes: [],
  markups: {},
  price_factor: 1.2,
}

function mockApi(report: Record<string, unknown> = emptyReport) {
  vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
    if (url === '/api/option/model_pricing') {
      const ratio = { ModelRatio: 1 }
      return {
        data: {
          success: true,
          data: {
            entries: [
              secondEntry('video-a', 0.1),
              secondEntry('video-b', 0.2),
              imageEntry('image-a', 0.05),
              // Priced once, but no enabled channel serves them now.
              secondEntry('video-old', 0.3),
              imageEntry('image-gone', 0.04),
              // A token ratio price takes no adjustment: it is priced
              // another way and edited in the full pricing editor.
              {
                model_name: 'chat',
                version: 'v1',
                configured: ratio,
                effective: ratio,
              },
            ],
            options: pricingOptions({}),
            empty_version: 'empty',
          },
        },
      }
    }
    if (url === '/api/models/onboarding/upstream_prices') {
      return { data: { success: true, data: report } }
    }
    if (url === '/api/models/') {
      return {
        data: {
          success: true,
          data: {
            items: [
              {
                model_name: 'video-a',
                square_state: 'visible',
                display_name: 'Zeta Video',
                name_rule: 0,
                enable_groups: ['default', 'vip'],
                bound_channels: [{ name: 'North', type: 1 }],
              },
              {
                model_name: 'video-b',
                square_state: 'visible',
                name_rule: 0,
                enable_groups: ['default'],
                bound_channels: [{ name: 'South', type: 1 }],
              },
              {
                model_name: 'image-a',
                square_state: 'visible',
                name_rule: 0,
                enable_groups: ['default'],
                bound_channels: [{ name: 'North', type: 1 }],
              },
              {
                model_name: 'video-old',
                name_rule: 0,
                square_state: 'unavailable',
              },
              { model_name: 'chat', name_rule: 0, square_state: 'hidden' },
              // A prefix rule's groups do not belong to one model.
              { model_name: 'video', name_rule: 1, enable_groups: ['vip'] },
            ],
            total: 4,
            page: 1,
            page_size: 1000,
          },
        },
      }
    }
    if (url === '/api/vendors/') {
      return { data: { success: true, data: { items: [] } } }
    }
    if (url === '/api/option/') {
      return {
        data: {
          success: true,
          data: [
            {
              key: 'GroupRatio',
              value: JSON.stringify({ default: 1.2, vip: 2.4 }),
            },
          ],
        },
      }
    }
    throw new Error(`unexpected GET ${url}`)
  })
  return vi.spyOn(api, 'put').mockResolvedValue({
    data: {
      success: true,
      data: { channels: [], changes: [], markups: {}, price_factor: 1.2 },
    },
  })
}

function renderSection() {
  useAuthStore
    .getState()
    .auth.setUser({ id: 1, username: 'administrator', role: 100 })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <PricesSection />
    </QueryClientProvider>
  )
}

function modelCard(name: string | HTMLElement): HTMLElement {
  const element = typeof name === 'string' ? screen.getByText(name) : name
  return element.closest('[data-slot="price-row"]') as HTMLElement
}

/** Opens a model's row, whose price table shows only then. */
async function openRow(name: string | HTMLElement): Promise<HTMLElement> {
  const row = modelCard(name)
  await userEvent.click(within(row).getByRole('button', { expanded: false }))
  return row
}

afterEach(() => {
  useAuthStore.getState().auth.setUser(null)
  vi.restoreAllMocks()
})

describe('PricesSection', () => {
  it('lists every model whose price takes an adjustment', async () => {
    mockApi()
    renderSection()

    expect(await screen.findByText('video-a')).toBeTruthy()
    expect(screen.getByText('video-b')).toBeTruthy()
    expect(screen.queryByText('chat')).toBeNull()
  })

  it('leaves out a model sold for video cards and points to its own page', async () => {
    mockApi({ ...emptyReport, card_models: ['video-b'] })
    renderSection()

    expect(await screen.findByText('video-a')).toBeTruthy()
    expect(screen.queryByText('video-b')).toBeNull()
    expect(
      screen.getByText(
        '1 video card models are left out: their price follows the supplier cost by itself.'
      )
    ).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Video card models' })).toBeTruthy()
  })

  it('hides models off sale until the off-sale status is picked', async () => {
    mockApi()
    renderSection()
    await screen.findByText('video-a')

    expect(screen.queryByText('video-old')).toBeNull()
    expect(screen.queryByText('image-gone')).toBeNull()
    expect(screen.getByText('3 models')).toBeTruthy()

    await userEvent.click(screen.getByRole('combobox', { name: 'Sale status' }))
    await userEvent.click(
      await screen.findByRole('option', { name: 'Off sale' })
    )

    expect(screen.getByText('video-old')).toBeTruthy()
    expect(screen.getByText('image-gone')).toBeTruthy()
    expect(screen.queryByText('video-a')).toBeNull()

    await userEvent.click(screen.getByRole('combobox', { name: 'Sale status' }))
    await userEvent.click(
      await screen.findByRole('option', { name: 'All Status' })
    )

    expect(screen.getByText('6 models')).toBeTruthy()
  })

  it('lists models priced another way and models with no price yet', async () => {
    mockApi({
      ...emptyReport,
      // A supplier price was read for a model that has no price yet.
      models: {
        'video-new': {
          channel_id: 7,
          channel_name: 'North',
          pricing: secondEntry('video-new', 0.1).configured,
          in_sync: false,
        },
      },
    })
    renderSection()
    await screen.findByText('video-a')

    await userEvent.click(screen.getByRole('combobox', { name: 'Sale status' }))
    await userEvent.click(
      await screen.findByRole('option', { name: 'All Status' })
    )
    await userEvent.click(screen.getByRole('combobox', { name: 'Pricing' }))
    await userEvent.click(
      await screen.findByRole('option', { name: 'Priced another way' })
    )
    expect(screen.getByText('1 models')).toBeTruthy()
    expect(
      within(await openRow('chat')).getByRole('button', {
        name: 'Edit price',
      })
    ).toBeTruthy()

    await userEvent.click(screen.getByRole('combobox', { name: 'Pricing' }))
    await userEvent.click(
      await screen.findByRole('option', { name: 'Not priced' })
    )
    const card = await openRow('video-new')
    expect(screen.queryByText('chat')).toBeNull()
    expect(
      within(card).getByRole('button', { name: 'Use supplier price' })
    ).toBeTruthy()
  })

  it('titles a row with the visitor name and keeps the API name under it', async () => {
    mockApi()
    renderSection()

    const card = modelCard(await screen.findByText('Zeta Video'))
    expect(within(card).getByText('video-a')).toBeTruthy()
  })

  it('searches by the visitor name, not the API name', async () => {
    mockApi()
    renderSection()
    await screen.findByText('Zeta Video')

    await userEvent.type(
      screen.getByRole('textbox', { name: 'Search models...' }),
      'zeta'
    )

    expect(screen.getByText('video-a')).toBeTruthy()
    expect(screen.queryByText('video-b')).toBeNull()
    await userEvent.clear(
      screen.getByRole('textbox', { name: 'Search models...' })
    )
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Search models...' }),
      'video-a'
    )
    expect(screen.getByText('No models found')).toBeTruthy()
  })

  it('shows only the models of the picked channel', async () => {
    mockApi()
    renderSection()
    await screen.findByText('Zeta Video')

    await userEvent.click(screen.getByRole('combobox', { name: 'Channel' }))
    await userEvent.click(await screen.findByRole('option', { name: 'North' }))

    expect(screen.getByText('Zeta Video')).toBeTruthy()
    expect(screen.getByText('image-a')).toBeTruthy()
    expect(screen.queryByText('video-b')).toBeNull()
  })

  it('shows only image models when the image type is picked', async () => {
    mockApi()
    renderSection()
    await screen.findByText('Zeta Video')

    await userEvent.click(screen.getByRole('combobox', { name: 'Type' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Image' }))

    expect(screen.getByText('image-a')).toBeTruthy()
    expect(screen.queryByText('Zeta Video')).toBeNull()
    expect(screen.queryByText('video-b')).toBeNull()
  })

  it('shows only the picked group models at that group ratio', async () => {
    mockApi()
    renderSection()
    await screen.findByText('video-a')

    await userEvent.click(screen.getByRole('combobox', { name: 'Group' }))
    await userEvent.click(await screen.findByRole('option', { name: /vip/ }))

    expect(screen.queryByText('video-b')).toBeNull()
    const card = await openRow('video-a')
    expect(within(card).queryByRole('combobox', { name: 'Group' })).toBeNull()
    expect(within(card).getByText('Group ratio price (×2.4)')).toBeTruthy()
    // 480p: 0.1 supply × 2.4, as the ratio price and, unadjusted, the final.
    expect(within(card).getAllByText('$0.2400')).toHaveLength(2)
  })

  it('saves one model adjustment without touching the others', async () => {
    const put = mockApi()
    renderSection()
    await screen.findByText('video-b')

    const card = await openRow('video-b')
    await userEvent.type(
      within(card).getByRole('textbox', { name: /480p/ }),
      '0.05'
    )
    await userEvent.click(
      within(card).getByRole('button', { name: 'Save price adjustments' })
    )

    await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
    expect(put.mock.calls[0][1]).toEqual({
      model_name: 'video-b',
      tiers: { '480p': { field: 'seconds', per_second: 0.05 } },
    })
    const other = await openRow('video-a')
    expect(within(other).queryByText(/unsaved/)).toBeNull()
  })

  it('sums up the saved prices of a closed row and shows no price table', async () => {
    mockApi()
    renderSection()

    const row = modelCard(await screen.findByText('Zeta Video'))
    // Supply 0.1 and 0.2 per second, sold at × 1.2.
    expect(within(row).getByText('$0.1000 – $0.2000')).toBeTruthy()
    expect(within(row).getByText('$0.1200 – $0.2400')).toBeTruthy()
    expect(within(row).getByText('16.67%')).toBeTruthy()
    expect(within(row).queryByRole('textbox')).toBeNull()
  })

  it('keeps the text of a row still when it is pressed and opened', async () => {
    mockApi()
    renderSection()
    await screen.findByText('video-b')

    const row = await openRow('video-b')
    expect(
      row.querySelector('[data-slot="collapsible-trigger"]')?.className
    ).toContain('active:transform-none!')
    expect(
      row.querySelector('[data-slot="collapsible-content"]')?.className
    ).toContain('[&_tbody_tr]:animate-none!')
  })

  it('keeps an unsaved adjustment when the row is closed and opened again', async () => {
    mockApi()
    renderSection()
    await screen.findByText('video-b')

    const row = await openRow('video-b')
    await userEvent.type(
      within(row).getByRole('textbox', { name: /480p/ }),
      '0.05'
    )
    await userEvent.click(within(row).getByRole('button', { expanded: true }))
    expect(within(row).queryByRole('textbox', { name: /480p/ })).toBeNull()
    await openRow('video-b')

    expect(
      within(row).getByRole<HTMLInputElement>('textbox', { name: /480p/ }).value
    ).toBe('0.05')
  })

  describe('supplier lines', () => {
    const line = (channel: number, name: string, cost: number) => ({
      channel_id: channel,
      channel_name: name,
      serving: true,
      baseline: secondEntry('video-a', cost).configured,
      latest: secondEntry('video-a', cost).configured,
      changed: false,
    })
    const report = {
      ...emptyReport,
      channels: [
        {
          id: 1,
          name: 'North',
          has_token: true,
          baseline_time: 1,
          latest_time: 2,
        },
        {
          id: 2,
          name: 'Backup',
          has_token: true,
          baseline_time: 1,
          latest_time: 2,
        },
      ],
      models: {
        'video-a': {
          channel_id: 1,
          channel_name: 'North',
          pricing: secondEntry('video-a', 0.05).configured,
          in_sync: true,
        },
      },
      lines: {
        'video-a': [
          line(1, 'North', 0.05),
          {
            ...line(2, 'Backup', 0.06),
            latest: secondEntry('video-a', 0.07).configured,
            changed: true,
          },
        ],
      },
    }

    it('takes the margin from the latest cost of an only line and flags the price not applied yet', async () => {
      mockApi({
        ...report,
        // The supplier went from 0.1 to 0.2 and the row was marked handled.
        lines: { 'video-a': [line(1, 'North', 0.2)] },
      })
      renderSection()

      await screen.findByText('Zeta Video')
      const card = await openRow('Zeta Video')
      const table = within(card).getAllByRole('table')[0]
      // Sold at 0.1 × 1.2 = 0.12 for 480p, which now costs 0.2.
      const row = within(table).getByRole('row', { name: /480p/ })
      expect(within(row).getByText('-66.67%')).toBeTruthy()
      expect(within(row).getByText('Below supply price')).toBeTruthy()
      expect(
        within(row).getByText('Supplier now charges $0.2000, not applied yet')
      ).toBeTruthy()
    })

    it('does not flag the supply price when only another line costs more', async () => {
      mockApi({
        ...report,
        lines: {
          'video-a': [line(1, 'North', 0.1), line(2, 'Backup', 0.11)],
        },
      })
      renderSection()

      await screen.findByText('Zeta Video')
      const card = await openRow('Zeta Video')
      expect(within(card).queryByText(/not applied yet/)).toBeNull()
    })

    it('shows each line next to the one sale price and marks the price basis', async () => {
      mockApi(report)
      renderSection()

      await screen.findByText('Zeta Video')
      const card = await openRow('Zeta Video')
      const north = within(card).getByRole('columnheader', { name: /North/ })
      expect(within(north).getByText('Price basis')).toBeTruthy()
      expect(within(north).getByText('Unchanged')).toBeTruthy()
      const backup = within(card).getByRole('columnheader', { name: /Backup/ })
      expect(within(backup).getByText('Price changed')).toBeTruthy()
      expect(within(backup).queryByText('Price basis')).toBeNull()
      // Sale 0.12/s at 480p for the default group; the backup went from 0.06
      // to 0.07.
      expect(within(card).getAllByText('41.67%')).toHaveLength(2)
      expect(within(card).getByText(/\$0\.0600\/s/)).toBeTruthy()
      expect(within(card).getByText('$0.0700/s')).toBeTruthy()
      // The price row bounds the margin by both lines.
      expect(
        within(card).getAllByText('41.67% – 58.33%').length
      ).toBeGreaterThan(0)
      expect(
        within(card).getAllByText('Lowest on Backup').length
      ).toBeGreaterThan(0)
    })

    it('folds a single unchanged line into one row without repeating prices', async () => {
      mockApi({
        ...report,
        lines: {
          'video-a': [
            {
              ...line(1, 'North', 0.1),
              baseline: secondEntry('video-a', 0.1).configured,
            },
          ],
        },
      })
      renderSection()
      await screen.findByText('Zeta Video')

      const card = await openRow('Zeta Video')

      expect(within(card).getByRole('listitem').textContent).toContain('North')
      expect(
        within(card).queryByRole('columnheader', { name: /North/ })
      ).toBeNull()
    })

    it('opens on the models whose supplier price changed, until every model is asked for', async () => {
      mockApi(report)
      renderSection()

      expect(await screen.findByText('Zeta Video')).toBeTruthy()
      expect(screen.queryByText('video-b')).toBeNull()
      expect(screen.getByText('1 models')).toBeTruthy()
      const picker = screen.getByRole('combobox', { name: 'Supplier price' })
      expect(picker.textContent).toContain('Needs action (1)')

      await userEvent.click(picker)
      await userEvent.click(
        await screen.findByRole('option', { name: 'All supplier prices' })
      )

      expect(screen.getByText('video-b')).toBeTruthy()
    })

    it('opens on the models on sale when no supplier price changed', async () => {
      mockApi({
        ...report,
        lines: Object.fromEntries(
          Object.entries(report.lines).map(([name, lines]) => [
            name,
            lines.map((line) => ({ ...line, changed: false })),
          ])
        ),
      })
      renderSection()

      expect(await screen.findByText('Zeta Video')).toBeTruthy()
      expect(screen.getByText('video-b')).toBeTruthy()
      expect(
        screen.getByRole('combobox', { name: 'Supplier price' }).textContent
      ).toContain('All supplier prices')
    })

    it('lists only models whose supplier cost went up when asked', async () => {
      mockApi({
        ...report,
        cost_rises: [
          {
            model_name: 'video-a',
            channel_id: 2,
            channel_name: 'Backup',
            max_rise: 0.1667,
          },
        ],
      })
      renderSection()
      await screen.findByText('Zeta Video')

      await userEvent.click(
        screen.getByRole('combobox', { name: 'Supplier price' })
      )
      await userEvent.click(
        await screen.findByRole('option', {
          name: 'Supplier cost went up (1)',
        })
      )

      expect(screen.getByText('Zeta Video')).toBeTruthy()
      expect(screen.queryByText('video-b')).toBeNull()
      expect(screen.getByText('1 models')).toBeTruthy()
    })

    it('lists only models a supplier took down when asked', async () => {
      mockApi({
        ...report,
        gone_lines: [
          {
            model_name: 'video-b',
            channel_id: 2,
            channel_name: 'Backup',
            other_lines: 0,
          },
        ],
      })
      renderSection()
      await screen.findByText('Zeta Video')

      await userEvent.click(
        screen.getByRole('combobox', { name: 'Supplier price' })
      )
      await userEvent.click(
        await screen.findByRole('option', {
          name: 'Taken down by supplier (1)',
        })
      )

      expect(screen.queryByText('Zeta Video')).toBeNull()
      expect(screen.getByText('1 models')).toBeTruthy()
    })

    it('opens on the models to handle, off sale ones included', async () => {
      mockApi({
        ...report,
        cost_rises: [
          {
            model_name: 'video-a',
            channel_id: 2,
            channel_name: 'Backup',
            max_rise: 0.1667,
          },
        ],
        gone_lines: [
          {
            model_name: 'image-gone',
            channel_id: 2,
            channel_name: 'Backup',
            other_lines: 0,
          },
        ],
      })
      renderSection()

      expect(await screen.findByText('Zeta Video')).toBeTruthy()
      expect(screen.getByText('image-gone')).toBeTruthy()
      expect(screen.queryByText('video-b')).toBeNull()
      expect(screen.getByText('2 models')).toBeTruthy()
      expect(
        screen.getByRole('combobox', { name: 'Supplier price' }).textContent
      ).toContain('Needs action (2)')
    })

    it('fetches the latest prices of one model or of every model', async () => {
      mockApi(report)
      const post = vi
        .spyOn(api, 'post')
        .mockResolvedValue({ data: { success: true, data: report } })
      renderSection()

      await screen.findByText('Zeta Video')
      const card = await openRow('Zeta Video')
      await userEvent.click(
        within(card).getByRole('button', { name: 'Fetch latest price' })
      )
      await waitFor(() =>
        expect(post).toHaveBeenCalledWith(
          '/api/models/onboarding/upstream_prices/check',
          { model_names: ['video-a'] }
        )
      )

      await userEvent.click(
        screen.getByRole('button', { name: 'Fetch all latest prices' })
      )
      await waitFor(() =>
        expect(post).toHaveBeenCalledWith(
          '/api/models/onboarding/upstream_prices/check',
          undefined
        )
      )
    })

    it('applies a changed line from that line, or marks only that line handled', async () => {
      mockApi(report)
      const post = vi
        .spyOn(api, 'post')
        .mockResolvedValue({ data: { success: true, data: report } })
      renderSection()

      await screen.findByText('Zeta Video')
      const card = await openRow('Zeta Video')
      await userEvent.click(
        within(card).getByRole('button', { name: 'Review change Backup' })
      )
      let dialog = await screen.findByRole('dialog')
      await userEvent.click(
        within(dialog).getByRole('button', { name: 'Apply upstream price' })
      )
      await waitFor(() =>
        expect(post).toHaveBeenCalledWith(
          '/api/models/onboarding/upstream_prices/apply',
          { model_name: 'video-a', channel_id: 2 }
        )
      )

      await userEvent.click(
        within(card).getByRole('button', { name: 'Review change Backup' })
      )
      dialog = await screen.findByRole('dialog')
      await userEvent.click(
        within(dialog).getByRole('button', { name: 'Mark handled' })
      )
      await waitFor(() =>
        expect(post).toHaveBeenCalledWith(
          '/api/models/onboarding/upstream_prices/acknowledge',
          { channel_id: 2, model_names: ['video-a'] }
        )
      )
    })
  })
})
