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
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import i18next from 'i18next'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { PricingModel } from '@/features/pricing/types'
import { api } from '@/lib/api'
import {
  DEFAULT_CURRENCY_CONFIG,
  useSystemConfigStore,
} from '@/stores/system-config-store'

import { ModelPricing } from '../components/sections/model-pricing'

vi.mock('@tanstack/react-router', () => ({
  Link: (props: {
    to: string
    search?: Record<string, string | undefined>
    className?: string
    children: ReactNode
  }) => {
    const query = new URLSearchParams(
      Object.entries(props.search ?? {}).filter(
        (entry): entry is [string, string] => entry[1] !== undefined
      )
    ).toString()
    return (
      <a
        href={query ? `${props.to}?${query}` : props.to}
        className={props.className}
      >
        {props.children}
      </a>
    )
  },
}))

function secondModel(
  name: string,
  prices: Record<string, number>,
  limits?: PricingModel['model_limits']
): PricingModel {
  const options = Object.keys(prices)
  const expr = options
    .map((option, index) =>
      index === options.length - 1
        ? `tier("${option}", u("seconds") * ${prices[option]})`
        : `u("resolution") == "${option}" ? tier("${option}", u("seconds") * ${prices[option]}) : `
    )
    .join('')
  return {
    id: 1,
    model_name: name,
    quota_type: 0,
    model_ratio: 1,
    completion_ratio: 1,
    enable_groups: ['half'],
    billing_mode: 'tiered_expr',
    billing_expr: expr,
    billing_usage_schema: {
      seconds: { type: 'number', unit: 'second' },
      resolution: { enum: options },
    },
    model_limits: limits,
  }
}

const TOKEN_MINI: PricingModel = {
  id: 2,
  model_name: 'A-seedance-2.0-mini-P',
  quota_type: 0,
  model_ratio: 1,
  completion_ratio: 1,
  enable_groups: ['half'],
  billing_mode: 'tiered_expr',
  // 480p is 10044 tokens per second: $0.10 and $0.06 per second.
  billing_expr:
    'u("resolution") == "480p" ? tier("480p", u("tokens") * 9.95619275189 / 1000000) : ' +
    'tier("720p", u("tokens") * 2.77777777778 / 1000000)',
  billing_usage_schema: {
    tokens: { type: 'number', unit: 'token' },
    resolution: { enum: ['480p', '720p'] },
  },
}

const PER_VIDEO: PricingModel = {
  id: 3,
  model_name: 'D-sd2.5',
  quota_type: 0,
  model_ratio: 1,
  completion_ratio: 1,
  enable_groups: ['half'],
  billing_mode: 'tiered_expr',
  billing_expr:
    'u("resolution") == "480p" ? tier("480p", u("videos") * 2) : ' +
    'tier("720p", u("videos") * 3)',
  billing_usage_schema: {
    videos: { type: 'number', unit: 'count' },
    resolution: { enum: ['480p', '720p'] },
  },
}

const IMAGE_MODEL: PricingModel = {
  id: 4,
  model_name: 'gpt-image-x',
  quota_type: 0,
  model_ratio: 1,
  completion_ratio: 1,
  enable_groups: ['half'],
  billing_mode: 'tiered_expr',
  billing_expr:
    'u("resolution") == "1k" ? tier("1k", u("image_count") * 0.04) : ' +
    'tier("2k", u("image_count") * 0.08)',
  billing_usage_schema: {
    image_count: { type: 'number', unit: 'count' },
    resolution: { enum: ['1k', '2k'] },
  },
}

function mockPricingApi(
  models: PricingModel[],
  categories: {
    name: string
    models: string[]
    badges?: Record<string, string[]>
  }[],
  options: {
    membership?: Record<string, unknown>
  } = {}
) {
  vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
    if (url === '/api/membership' && options.membership) {
      return { data: { success: true, data: options.membership } }
    }
    if (url === '/api/pricing') {
      return {
        data: {
          success: true,
          data: models,
          vendors: [],
          categories: categories.map((category, index) => ({
            id: `cat-${index}`,
            ...category,
          })),
          group_ratio: { half: 0.5 },
          usable_group: {},
          supported_endpoint: {},
          auto_groups: [],
        },
      }
    }
    return { data: { success: true, data: {} } }
  })
}

function renderPricing() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <ModelPricing />
    </QueryClientProvider>
  )
}

/** The table row of a series, found by its name. */
async function seriesRow(name: string): Promise<HTMLElement> {
  const table = await screen.findByRole('table', {
    name: 'Models and pricing',
  })
  return within(table).getByText(name).closest('tr') as HTMLElement
}

function cellTexts(row: HTMLElement): (string | null)[] {
  return within(row)
    .getAllByRole('cell')
    .map((cell) => {
      // The phone-only copy of the official price repeats its column.
      const copy = cell.cloneNode(true) as HTMLElement
      copy.querySelector('.sm\\:hidden')?.remove()
      return copy.textContent
    })
}

function seriesNames(): (string | undefined)[] {
  const table = screen.getByRole('table', { name: 'Models and pricing' })
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0].textContent ?? undefined)
}

beforeEach(() => {
  useSystemConfigStore.getState().setConfig({
    currency: { ...DEFAULT_CURRENCY_CONFIG, quotaDisplayType: 'USD' },
  })
})

afterEach(async () => {
  cleanup()
  await i18next.changeLanguage('en')
  vi.restoreAllMocks()
  useSystemConfigStore
    .getState()
    .setConfig({ currency: { ...DEFAULT_CURRENCY_CONFIG } })
})

describe('home model pricing', () => {
  it('shows a series in one row with its own lowest price, discount, length and resolutions, listing variant categories by name', async () => {
    mockPricingApi(
      [
        secondModel(
          'E-seedance-2.0',
          { '480p': 0.2, '720p': 0.4, '4k': 1 },
          { minDuration: 4, maxDuration: 15 }
        ),
        {
          ...secondModel(
            'G-seedance-2.0',
            { '480p': 0.3, '720p': 0.3 },
            { minDuration: 5, maxDuration: 12 }
          ),
          // Display-only, so the half group ratio never applies to it.
          official_price_expr:
            'u("resolution") == "480p" ? tier("480p", u("seconds") * 0.4) : ' +
            'tier("720p", u("seconds") * 0.5)',
        },
        secondModel('G-seedance-2.0-fast', { '480p': 0.01 }),
        secondModel('E-seedance-2.0-mini', { '480p': 0.01 }),
      ],
      [
        { name: 'Seedance 2.0', models: ['E-seedance-2.0', 'G-seedance-2.0'] },
        { name: 'Seedance 2.0 fast', models: ['G-seedance-2.0-fast'] },
        { name: 'Seedance 2.0 Mini', models: ['E-seedance-2.0-mini'] },
      ]
    )
    renderPricing()

    // $0.1 is E's 480p price, compared with the only 480p official price.
    // The cheaper variant categories never set the series price.
    // Without a model logo the tile shows the series initial.
    expect(cellTexts(await seriesRow('Seedance 2.0'))).toEqual([
      'SSeedance 2.0Also in the series: fast · Mini',
      '$0.1 / second',
      '$0.4',
      '75% off',
      '4–15 seconds',
      '480p–4K',
      '$1',
      'Generate →',
    ])
    expect(seriesNames()).toHaveLength(1)
  })

  it('compares the lowest price with the official price of its own model, whatever order the models arrive in', async () => {
    const withOfficial = (model: PricingModel, official: number) => ({
      ...model,
      official_price_expr: `tier("720p", u("seconds") * ${official})`,
    })
    mockPricingApi(
      [
        withOfficial(secondModel('seedance-2.6', { '720p': 0.8 }), 2),
        withOfficial(secondModel('seedance-2.6-flash', { '720p': 0.2 }), 0.5),
      ],
      [{ name: 'Seedance 2.6', models: ['seedance-2.6', 'seedance-2.6-flash'] }]
    )
    renderPricing()

    // Flash's $0.1 against Flash's own $0.5, not the other model's $2.
    expect(
      within(await seriesRow('Seedance 2.6')).getByText('80% off')
    ).toBeVisible()
  })

  it('lists series in category order and leaves out categories without a priced model', async () => {
    mockPricingApi(
      [
        secondModel('E-MiniMax-H3', { '768P': 0.2 }),
        secondModel('G-seedance-2.5', { '480p': 0.2 }),
      ],
      [
        { name: 'MiniMax-H3', models: ['E-MiniMax-H3'] },
        { name: 'Wan 3.0', models: [] },
        { name: 'Seedance 2.5', models: ['G-seedance-2.5'] },
        { name: 'Seedream', models: ['missing-model'] },
      ]
    )
    renderPricing()

    await seriesRow('Seedance 2.5')
    expect(seriesNames()).toEqual(['MMiniMax-H3', 'SSeedance 2.5'])
  })

  it('switches to image series priced per image by their billing expression', async () => {
    mockPricingApi(
      [secondModel('G-seedance-2.5', { '480p': 0.2 }), IMAGE_MODEL],
      [
        { name: 'Seedance 2.5', models: ['G-seedance-2.5'] },
        { name: 'GPT Image', models: ['gpt-image-x'] },
      ]
    )
    renderPricing()

    await seriesRow('Seedance 2.5')
    expect(screen.queryByText('gpt-image-x')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'Image models · 1' }))

    // The cheapest option, 1k at $0.04, at the half group ratio.
    const row = await seriesRow('gpt-image-x')
    expect(cellTexts(row).slice(1)).toEqual([
      '$0.02 / image',
      '1K–2K',
      'Generate →',
    ])
    expect(within(row).getByRole('link')).toHaveAttribute(
      'href',
      '/video-studio?model=gpt-image-x&kind=image'
    )
    expect(
      screen.queryByRole('columnheader', { name: 'Clip length' })
    ).not.toBeInTheDocument()
  })

  it('leaves out the video and image switch when there is no image series', async () => {
    mockPricingApi(
      [secondModel('G-seedance-2.5', { '480p': 0.2 })],
      [{ name: 'Seedance 2.5', models: ['G-seedance-2.5'] }]
    )
    renderPricing()

    await seriesRow('Seedance 2.5')
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
  })

  it('adds a VIP price column for a viewer who is not VIP yet', async () => {
    mockPricingApi(
      [secondModel('E-seedance-2.0', { '480p': 0.2, '720p': 0.4 })],
      [{ name: 'Seedance 2.0', models: ['E-seedance-2.0'] }],
      { membership: { enabled: true, vip_price_rate: 0.8, signed_in: false } }
    )
    renderPricing()

    expect(
      await screen.findByRole('columnheader', { name: 'VIP' })
    ).toBeVisible()
    expect(cellTexts(await seriesRow('Seedance 2.0')).slice(1, 3)).toEqual([
      '$0.1 / second',
      '$0.08',
    ])
  })

  it('leaves the VIP column out for a VIP member, whose prices already are VIP prices', async () => {
    mockPricingApi(
      [secondModel('E-seedance-2.0', { '480p': 0.2 })],
      [{ name: 'Seedance 2.0', models: ['E-seedance-2.0'] }],
      {
        membership: {
          enabled: true,
          vip_price_rate: 0.8,
          signed_in: true,
          is_vip: true,
        },
      }
    )
    renderPricing()

    await waitFor(() => expect(api.get).toHaveBeenCalledWith('/api/membership'))
    await seriesRow('Seedance 2.0')
    expect(
      screen.queryByRole('columnheader', { name: 'VIP' })
    ).not.toBeInTheDocument()
  })

  it('names models billed per video, with their logos, under the table instead of giving them a row', async () => {
    mockPricingApi(
      [
        secondModel('G-seedance-2.5', { '480p': 0.2 }),
        {
          ...PER_VIDEO,
          model_name: 'seedance-flat',
          display_name: 'Flat',
          icon: 'Moss',
        },
        { ...PER_VIDEO, display_name: 'Gemini Omni' },
      ],
      [
        { name: 'Seedance 2.5', models: ['G-seedance-2.5', 'seedance-flat'] },
        { name: 'Omni', models: ['D-sd2.5'] },
      ]
    )
    renderPricing()

    await seriesRow('Seedance 2.5')
    expect(seriesNames()).toEqual(['Seedance 2.5'])
    const others = screen.getByRole('list', { name: 'More models:' })
    const items = within(others).getAllByRole('listitem')
    expect(items.map((item) => item.textContent)).toEqual([
      'Flat',
      'Gemini Omni',
    ])
    expect(items[0].querySelector('img')).toBeInTheDocument()
    expect(items[1].querySelector('img')).not.toBeInTheDocument()
  })

  it('leaves the 10-second price out when the model cannot make a 10-second clip', async () => {
    mockPricingApi(
      [
        secondModel(
          'short-clip',
          { '480p': 0.2 },
          { minDuration: 4, maxDuration: 8 }
        ),
      ],
      [{ name: 'Short', models: ['short-clip'] }]
    )
    renderPricing()

    expect(cellTexts(await seriesRow('Short')).at(-2)).toBe('—')
  })

  it('gives image models as many rows as videos, taking one from each series in turn, and names the rest', async () => {
    const image = (name: string) => ({ ...IMAGE_MODEL, model_name: name })
    mockPricingApi(
      [
        secondModel('video-a', { '480p': 0.2 }),
        secondModel('video-b', { '480p': 0.2 }),
        secondModel('video-c', { '480p': 0.2 }),
        ...['banana-1', 'banana-2', 'banana-3', 'gpt-1'].map(image),
      ],
      [
        { name: 'A', models: ['video-a'] },
        { name: 'B', models: ['video-b'] },
        { name: 'C', models: ['video-c'] },
        { name: 'Banana', models: ['banana-1', 'banana-2', 'banana-3'] },
        { name: 'GPT', models: ['gpt-1'] },
      ]
    )
    renderPricing()

    fireEvent.click(
      await screen.findByRole('tab', { name: 'Image models · 4' })
    )
    await seriesRow('banana-1')
    expect(seriesNames()).toEqual(['bbanana-1', 'bbanana-2', 'ggpt-1'])
    expect(
      screen.getByRole('list', { name: 'More models:' })
    ).toHaveTextContent('banana-3')
  })

  it('compares an image price with the official price of the same resolution', async () => {
    mockPricingApi(
      [
        secondModel('video-a', { '480p': 0.2 }),
        {
          ...IMAGE_MODEL,
          official_price_expr:
            'u("resolution") == "1k" ? tier("1k", u("image_count") * 0.08) : ' +
            'tier("2k", u("image_count") * 0.5)',
        },
      ],
      [
        { name: 'A', models: ['video-a'] },
        { name: 'GPT', models: ['gpt-image-x'] },
      ]
    )
    renderPricing()

    fireEvent.click(
      await screen.findByRole('tab', { name: 'Image models · 1' })
    )
    // $0.02 against $0.08 for the same 1k image.
    expect(cellTexts(await seriesRow('gpt-image-x')).slice(1, 4)).toEqual([
      '$0.02 / image',
      '$0.08',
      '75% off',
    ])
  })

  it('compares an image model priced by several options with the lowest official price of its cheapest resolution', async () => {
    const byQuality = (prices: number[]) =>
      'u("resolution") == "1k" && u("quality") == "standard" ? ' +
      `tier("1k-standard", u("image_count") * ${prices[0]}) : ` +
      'u("resolution") == "1k" && u("quality") == "premium" ? ' +
      `tier("1k-premium", u("image_count") * ${prices[1]}) : ` +
      'u("resolution") == "2k" && u("quality") == "standard" ? ' +
      `tier("2k-standard", u("image_count") * ${prices[2]}) : ` +
      `tier("2k-premium", u("image_count") * ${prices[3]})`
    mockPricingApi(
      [
        secondModel('video-a', { '480p': 0.2 }),
        {
          ...IMAGE_MODEL,
          billing_expr: byQuality([0.04, 0.08, 0.06, 0.12]),
          official_price_expr: byQuality([0.05, 0.1, 0.09, 0.2]),
          billing_usage_schema: {
            image_count: { type: 'number', unit: 'count' },
            quality: { enum: ['standard', 'premium'] },
            resolution: { enum: ['1k', '2k'] },
          },
        },
      ],
      [
        { name: 'A', models: ['video-a'] },
        { name: 'GPT', models: ['gpt-image-x'] },
      ]
    )
    renderPricing()

    fireEvent.click(
      await screen.findByRole('tab', { name: 'Image models · 1' })
    )
    // $0.02 against $0.05, both the standard 1k image.
    expect(cellTexts(await seriesRow('gpt-image-x')).slice(1, 4)).toEqual([
      '$0.02 / image',
      '$0.05',
      '60% off',
    ])
  })

  it('shows an official price that is not above ours without a discount', async () => {
    mockPricingApi(
      [
        {
          ...secondModel('video-a', { '480p': 0.2 }),
          official_price_expr: 'tier("480p", u("seconds") * 0.4)',
        },
        {
          ...secondModel('video-b', { '480p': 0.2 }),
          official_price_expr: 'tier("480p", u("seconds") * 0.1)',
        },
      ],
      [
        { name: 'A', models: ['video-a'] },
        { name: 'Beta', models: ['video-b'] },
      ]
    )
    renderPricing()

    expect(cellTexts(await seriesRow('Beta')).slice(1, 4)).toEqual([
      '$0.1 / second',
      '$0.1',
      '—',
    ])
  })

  it('puts the percentage under a discount stated in tenths', async () => {
    i18next.addResourceBundle('zhCN', 'translation', {
      '{{percentOff}}% off': '{{zhe}} 折',
    })
    await i18next.changeLanguage('zhCN')
    mockPricingApi(
      [
        {
          ...secondModel('video-a', { '480p': 0.2 }),
          official_price_expr: 'tier("480p", u("seconds") * 0.4)',
        },
      ],
      [{ name: 'A', models: ['video-a'] }]
    )
    renderPricing()

    const cell = (await screen.findByText('2.5 折')).closest('td')
    expect(cell).toHaveTextContent('2.5 折-75%')
  })

  it('quotes a token-billed price as an estimate only when it is the cheapest', async () => {
    mockPricingApi(
      [secondModel('E-seedance-2.0-mini', { '480p': 0.1 }), TOKEN_MINI],
      [
        {
          name: 'Seedance 2.0 Mini',
          models: ['E-seedance-2.0-mini', 'A-seedance-2.0-mini-P'],
        },
      ]
    )
    renderPricing()

    expect(cellTexts(await seriesRow('Seedance 2.0 Mini'))[1]).toBe(
      '≈$0.03 / second'
    )
  })

  it('leaves an unavailable model out of the series prices', async () => {
    mockPricingApi(
      [
        secondModel('G-seedance-2.5', { '480p': 0.2 }),
        { ...secondModel('D-sd2.5-G3-1', { '480p': 0.1 }), unavailable: true },
      ],
      [{ name: 'Seedance 2.5', models: ['G-seedance-2.5', 'D-sd2.5-G3-1'] }]
    )
    renderPricing()

    expect(cellTexts(await seriesRow('Seedance 2.5'))[1]).toBe('$0.1 / second')
  })

  it('links to the model square without a table when no series has a priced model', async () => {
    mockPricingApi(
      [secondModel('other', { '480p': 1 })],
      [{ name: 'Seedream', models: ['other'] }]
    )
    renderPricing()

    expect(
      await screen.findByRole('link', {
        name: /See more model prices in the model square/,
      })
    ).toHaveAttribute('href', '/pricing?modelType=video')
    expect(screen.queryByRole('table')).toBeNull()
  })
})
