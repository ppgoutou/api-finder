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
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ModelPricingEntry } from '@/features/model-pricing/api'
import type {
  BillingUsageSchema,
  PricingCategory,
} from '@/features/pricing/types'
import { api } from '@/lib/api'

import { OnboardingMarkupTable } from '../components/onboarding/onboarding-markup-table'
import { UpstreamPriceDialog } from '../components/onboarding/onboarding-upstream-price-dialog'
import { WithdrawnDescriptionDialog } from '../components/withdrawn-description-dialog'
import {
  batchAdjustment,
  comparePriceRows,
  keepSalePriceMarkup,
  marginAdjustment,
  markupRows,
  officialSecondPrice,
  onboardingOfficialPricing,
  optionsWithdrawnBy,
  tierLineCosts,
  tierMarkups,
} from '../lib/onboarding-markup'
import type { OnboardingMarkup, UpstreamModelLine } from '../types'

const schema: BillingUsageSchema = {
  tokens: { type: 'number', unit: 'token' },
  resolution: { enum: ['480p', '720p'] },
  video_input: { enum: ['none', 'video'] },
}

const tokenExpr =
  'u("resolution") == "480p" && u("video_input") == "none" ? tier("480p·none", u("tokens") * 28 / 1000000) : ' +
  'u("resolution") == "480p" && u("video_input") == "video" ? tier("480p·video", u("tokens") * 16 / 1000000) : ' +
  'u("resolution") == "720p" && u("video_input") == "none" ? tier("720p·none", u("tokens") * 28 / 1000000) : ' +
  'tier("720p·video", u("tokens") * 16 / 1000000)'

const secondSchema: BillingUsageSchema = {
  seconds: { type: 'number', unit: 'second' },
  resolution: { enum: ['480p', '720p'] },
  video_input: { enum: ['none', 'video'] },
}

const secondExpr =
  'u("resolution") == "480p" && u("video_input") == "video" ? tier("480p·video", u("seconds") * 0.13) : ' +
  'tier("480p", u("seconds") * 0.1)'

const imageSchema: BillingUsageSchema = {
  image_count: { type: 'number', unit: 'count' },
  resolution: { enum: ['1K', '2K'] },
}

const imageExpr =
  'u("resolution") == "1K" ? tier("1K", u("image_count") * 0.2 * 0.5) : ' +
  'tier("2K", u("image_count") * 0.6 * 0.5)'

const officialTable: PricingCategory[] = [
  {
    id: 'seedance',
    name: 'Seedance',
    models: ['video'],
    official_price: {
      kind: 'video',
      rows: [{ option: '480p', second: 0.5, reference_second: 0.3 }],
    },
  },
]

function pricingEntry(
  expression: string,
  extra?: Partial<ModelPricingEntry>
): ModelPricingEntry {
  return {
    model_name: 'video',
    version: 'v1',
    configured: {
      'billing_setting.billing_mode': 'tiered_expr',
      'billing_setting.billing_expr': expression,
    },
    effective: {},
    usage_schema: schema,
    ...extra,
  }
}

function renderTable(
  markup?: OnboardingMarkup,
  extra?: Partial<ModelPricingEntry>,
  context?: {
    groupRatios?: Record<string, number>
    categories?: PricingCategory[]
  }
) {
  const queryClient = new QueryClient()
  render(
    <QueryClientProvider client={queryClient}>
      <OnboardingMarkupTable
        entry={pricingEntry(markup?.base_expr ?? tokenExpr, extra)}
        markup={markup}
        priceFactor={1.2}
        groupRatios={context?.groupRatios ?? { default: 1.2 }}
        categories={context?.categories ?? []}
      />
    </QueryClientProvider>
  )
}

function markupInput(tier: string): HTMLInputElement {
  return screen.getByRole<HTMLInputElement>('textbox', {
    name: new RegExp(tier),
  })
}

async function pickOption(select: string, option: string): Promise<void> {
  await userEvent.click(screen.getByRole('combobox', { name: select }))
  await userEvent.click(await screen.findByRole('option', { name: option }))
}

function saveButton(): HTMLButtonElement | null {
  return screen.queryByRole<HTMLButtonElement>('button', {
    name: 'Save price adjustments',
  })
}

function batchValue(): HTMLInputElement {
  return screen.getByRole<HTMLInputElement>('textbox', {
    name: 'Batch adjustment value',
  })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('markupRows', () => {
  it('converts each token tier to a price per second of its resolution', () => {
    const rows = markupRows(tokenExpr, schema, undefined)

    expect(rows.map((row) => row.tier)).toEqual([
      '480p·none',
      '480p·video',
      '720p·none',
      '720p·video',
    ])
    expect(rows[0].tokensPerSecond).toBe(10044)
    expect(rows[0].supply).toBeCloseTo((28 * 10044) / 1_000_000)
    expect(rows[3].supply).toBeCloseTo((16 * 21600) / 1_000_000)
  })

  it('uses the plugin example rate when one is published', () => {
    const rows = markupRows(tokenExpr, schema, [
      {
        label: '480p · 5s',
        facts: { tokens: 50000, resolution: '480p', video_input: 'none' },
      },
    ])

    expect(rows[0].tokensPerSecond).toBe(10000)
  })

  it('marks only reference-video tiers as priced per output plus reference second', () => {
    const rows = markupRows(tokenExpr, schema, undefined)

    expect(rows.map((row) => row.reference)).toEqual([false, true, false, true])
  })

  it('prices each resolution tier of an image model per image', () => {
    const rows = markupRows(imageExpr, imageSchema, undefined)

    expect(rows.map((row) => [row.tier, row.unit, row.field])).toEqual([
      ['1K', 'image', 'image_count'],
      ['2K', 'image', 'image_count'],
    ])
    expect(rows[0].supply).toBeCloseTo(0.1)
    expect(rows[1].supply).toBeCloseTo(0.3)
  })

  it('returns no rows for an expression that mixes seconds with images', () => {
    expect(
      markupRows(
        'u("resolution") == "1K" ? tier("1K", u("image_count") * 0.1) : tier("2K", u("seconds") * 0.1)',
        { ...imageSchema, seconds: { type: 'number', unit: 'second' } },
        undefined
      )
    ).toEqual([])
  })

  it('prices the only tier of a per-video expression per video', () => {
    const rows = markupRows(
      'tier("1080p", u("videos") * 0.4)',
      { videos: { type: 'number', unit: 'count' } },
      undefined
    )

    expect(rows.map((row) => [row.tier, row.unit, row.field])).toEqual([
      ['1080p', 'video', 'videos'],
    ])
    expect(rows[0].supply).toBeCloseTo(0.4)
  })

  it('prices output and reference video seconds that share a price as one row', () => {
    const rows = markupRows(
      'u("resolution") == "480p" ? tier("480p", (u("seconds") + u("input_video_seconds")) * 0.3 / 2) : tier("720p", (u("seconds") + u("input_video_seconds")) * 0.6 / 2)',
      {
        seconds: { type: 'number', unit: 'second' },
        input_video_seconds: { type: 'number', unit: 'second' },
        resolution: { enum: ['480p', '720p'] },
      },
      undefined
    )

    expect(rows.map((row) => [row.tier, row.unit, row.field])).toEqual([
      ['480p', 'second', 'seconds+input_video_seconds'],
      ['720p', 'second', 'seconds+input_video_seconds'],
    ])
    expect(rows[0].supply).toBeCloseTo(0.15)
    expect(tierMarkups(rows, { '480p': 0.01 })).toEqual({
      '480p': { field: 'seconds+input_video_seconds', per_second: 0.01 },
    })
  })

  it('returns no rows when several seconds fields have different prices', () => {
    expect(
      markupRows(
        'tier("base", u("seconds") * 0.4 + u("input_video_seconds") * 0.2)',
        {
          seconds: { type: 'number', unit: 'second' },
          input_video_seconds: { type: 'number', unit: 'second' },
        },
        undefined
      )
    ).toEqual([])
  })

  it('returns no rows for a count that is not images', () => {
    expect(
      markupRows(
        'tier("base", u("calls") * 0.1)',
        { calls: { type: 'number', unit: 'count' } },
        undefined
      )
    ).toEqual([])
  })

  it('returns no rows for an expression a markup cannot raise', () => {
    expect(
      markupRows('tier("base", 0.1 + u("tokens") * 2 / 1000000)', schema, [])
    ).toEqual([])
  })

  it('sends only non-zero markups, discounts included, with the token rate of token tiers', () => {
    const rows = markupRows(tokenExpr, schema, undefined)

    expect(
      tierMarkups(rows, {
        '480p·none': 0.1,
        '480p·video': -0.05,
        '720p·none': 0,
      })
    ).toEqual({
      '480p·none': {
        field: 'tokens',
        per_second: 0.1,
        tokens_per_second: 10044,
      },
      '480p·video': {
        field: 'tokens',
        per_second: -0.05,
        tokens_per_second: 10044,
      },
    })
  })
})

describe('officialSecondPrice', () => {
  const official = onboardingOfficialPricing(
    'video',
    tokenExpr.replaceAll('* 28 /', '* 40 /').replaceAll('* 16 /', '* 20 /'),
    schema,
    undefined,
    []
  )

  it('prices plain and reference rows per second at the row token rate', () => {
    const rows = markupRows(tokenExpr, schema, undefined)

    expect(officialSecondPrice(rows[0], official)).toBeCloseTo(
      (40 * 10044) / 1_000_000
    )
    expect(officialSecondPrice(rows[3], official)).toBeCloseTo(
      (20 * 21600) / 1_000_000
    )
  })

  it('falls back to the category official table when the model has none', () => {
    const fromCategory = onboardingOfficialPricing(
      'video',
      '',
      schema,
      undefined,
      [
        {
          id: 'seedance',
          name: 'Seedance',
          models: ['video'],
          official_price: {
            kind: 'video',
            rows: [{ option: '480p', second: 0.5, reference_second: 0.3 }],
          },
        },
      ]
    )
    const rows = markupRows(tokenExpr, schema, undefined)

    expect(officialSecondPrice(rows[0], fromCategory)).toBe(0.5)
    expect(officialSecondPrice(rows[1], fromCategory)).toBe(0.3)
    expect(officialSecondPrice(rows[2], fromCategory)).toBeUndefined()
  })
})

describe('officialSecondPrice for per-second tiers', () => {
  const official = onboardingOfficialPricing(
    'video',
    '',
    secondSchema,
    undefined,
    officialTable
  )
  const rows = markupRows(secondExpr, secondSchema, undefined)

  it('compares a plain per-second tier with the official second price', () => {
    expect(officialSecondPrice(rows[1], official)).toBe(0.5)
  })

  it('leaves a per-second reference tier without an official price', () => {
    expect(officialSecondPrice(rows[0], official)).toBeUndefined()
  })

  it('leaves a per-video tier without an official per-second price', () => {
    const [videoRow] = markupRows(
      'u("resolution") == "480p" ? tier("480p", u("videos") * 2) : tier("720p", u("videos") * 3)',
      {
        videos: { type: 'number', unit: 'count' },
        resolution: { enum: ['480p', '720p'] },
      },
      undefined
    )

    expect(officialSecondPrice(videoRow, official)).toBeUndefined()
  })
})

describe('batchAdjustment', () => {
  it.each([
    ['add', 0.1, 0.1],
    ['subtract', 0.1, -0.1],
    ['add_percent', 20, 0.1251],
    ['subtract_percent', 20, -0.1251],
  ] as const)(
    'turns %s %s into an adjustment of %s on a 0.6256 ratio price',
    (operation, value, expected) => {
      expect(batchAdjustment(operation, value, 0.6256)).toBe(expected)
    }
  )
})

describe('marginAdjustment', () => {
  it.each([
    [40, 0.6, 0.78, 1, 0.22],
    [40, 0.6, 0.78, 2, -0.28],
    [40, 0.9051, 1.17663, 1, 0.3319],
  ] as const)(
    'reaches a %s percent margin over a cost of %s from a ratio price of %s at group scale %s',
    (margin, cost, ratioPrice, scale, expected) => {
      expect(marginAdjustment(margin, cost, ratioPrice, scale)).toBe(expected)
    }
  )
})

describe('comparePriceRows', () => {
  const latest = (expression: string) => ({
    'billing_setting.billing_mode': 'tiered_expr',
    'billing_setting.billing_expr': expression,
  })
  const markup: OnboardingMarkup = {
    base_expr: secondExpr,
    tiers: { '480p': { field: 'seconds', per_second: 0.05 } },
  }
  // The charged expression already holds the markup; the supply price is the
  // stored base.
  const entry = pricingEntry(secondExpr.replace('* 0.1)', '* 0.14)'), {
    usage_schema: secondSchema,
  })

  it('compares supply prices without the markup and keeps the markup in both final prices', () => {
    const rows = comparePriceRows(
      entry,
      markup,
      latest(secondExpr.replace('* 0.1)', '* 0.2)')),
      1.2
    )
    const row = rows.find((item) => item.row.tier === '480p')

    expect(row?.currentSupply).toBeCloseTo(0.1)
    expect(row?.latestSupply).toBeCloseTo(0.2)
    expect(row?.currentFinal).toBeCloseTo(0.17)
    expect(row?.latestFinal).toBeCloseTo(0.29)
  })

  it('leaves a side empty for a tier only one price has', () => {
    const rows = comparePriceRows(
      entry,
      markup,
      latest('tier("480p", u("seconds") * 0.1)'),
      1.2
    )

    const dropped = rows.find((item) => item.row.tier === '480p·video')
    expect(dropped?.currentSupply).toBeCloseTo(0.13)
    expect(dropped?.latestSupply).toBeUndefined()
  })

  it('returns nothing when the two prices share no tier name', () => {
    expect(
      comparePriceRows(
        entry,
        markup,
        latest('tier("base", u("seconds") * 0.1)'),
        1.2
      )
    ).toEqual([])
  })

  it('compares a fixed price with its per-request adjustment', () => {
    const [row] = comparePriceRows(
      pricingEntry('', { configured: { ModelPrice: 0.15 } }),
      { tiers: null, base_price: 0.1, per_request: 0.02 },
      { ModelPrice: 0.12 },
      1.2
    )

    expect(row.currentSupply).toBeCloseTo(0.1)
    expect(row.latestSupply).toBeCloseTo(0.12)
    expect(row.currentFinal).toBeCloseTo(0.14)
    expect(row.latestFinal).toBeCloseTo(0.164)
  })
})

describe('keepSalePriceMarkup', () => {
  const latest = (expression: string) => ({
    'billing_setting.billing_mode': 'tiered_expr',
    'billing_setting.billing_expr': expression,
  })
  const markup: OnboardingMarkup = {
    base_expr: secondExpr,
    tiers: { '480p': { field: 'seconds', per_second: 0.05 } },
  }
  const entry = pricingEntry(secondExpr.replace('* 0.1)', '* 0.14)'), {
    usage_schema: secondSchema,
  })

  it('sets each tier to its current final price minus the new ratio price', () => {
    // 480p: $0.1 × 1.2 + $0.05 = $0.17 today; $0.2 × 1.2 = $0.24 at the new
    // supply price, so $0.07 off keeps $0.17. 480p·video does not move.
    const rows = comparePriceRows(
      entry,
      markup,
      latest(secondExpr.replace('* 0.1)', '* 0.2)')),
      1.2
    )

    expect(keepSalePriceMarkup(rows, 1.2)).toEqual({
      tiers: { '480p': { field: 'seconds', per_second: -0.07 } },
    })
  })

  it('keeps the per-request final price of a fixed price', () => {
    const rows = comparePriceRows(
      pricingEntry('', { configured: { ModelPrice: 0.15 } }),
      { tiers: null, base_price: 0.1, per_request: 0.02 },
      { ModelPrice: 0.12 },
      1.2
    )

    expect(keepSalePriceMarkup(rows, 1.2)).toEqual({ per_request: -0.004 })
  })
})

describe('UpstreamPriceDialog', () => {
  function renderDialog(
    onApply: (markup?: unknown) => void,
    latestExpr = secondExpr.replace('* 0.1)', '* 0.2)'),
    tiers: Record<string, { field: string; per_second: number }> = {
      '480p': { field: 'seconds', per_second: 0.05 },
    },
    extra: {
      gone?: boolean
      onTakeDown?: () => void
      baseline?: Record<string, unknown>
      entry?: ReturnType<typeof pricingEntry>
      markup?: OnboardingMarkup
      priceRatio?: number
      onAcknowledge?: () => void
    } = {}
  ) {
    render(
      <UpstreamPriceDialog
        open
        onOpenChange={() => undefined}
        modelName='video'
        entry={pricingEntry(secondExpr.replace('* 0.1)', '* 0.14)'), {
          usage_schema: secondSchema,
        })}
        priced
        upstream={{
          channel_id: 1,
          channel_name: 'alpha',
          in_sync: false,
          pricing: {
            'billing_setting.billing_mode': 'tiered_expr',
            'billing_setting.billing_expr': latestExpr,
          },
        }}
        change={undefined}
        markup={{
          base_expr: secondExpr,
          tiers,
        }}
        priceFactor={1.2}
        busy={false}
        applying={false}
        onApply={onApply}
        channelName='alpha'
        {...extra}
      />
    )
  }

  it('keeps the saved adjustments when applied with the default choice', async () => {
    const user = userEvent.setup()
    const onApply = vi.fn()
    renderDialog(onApply)

    expect(
      screen.getByRole('radio', {
        name: /Final price follows the supply price/,
      })
    ).toBeChecked()
    await user.click(
      screen.getByRole('button', { name: 'Apply upstream price' })
    )

    expect(onApply).toHaveBeenCalledWith(undefined)
  })

  it('sends adjustments that keep the sale price when that choice is picked', async () => {
    const user = userEvent.setup()
    const onApply = vi.fn()
    renderDialog(onApply)

    await user.click(screen.getByRole('radio', { name: /Keep the sale price/ }))
    await user.click(
      screen.getByRole('button', { name: 'Apply upstream price' })
    )

    expect(onApply).toHaveBeenCalledWith({
      tiers: { '480p': { field: 'seconds', per_second: -0.07 } },
    })
  })

  const droppedTierArgs = [
    'tier("480p", u("seconds") * 0.2)',
    {
      '480p': { field: 'seconds', per_second: 0.05 },
      '480p·video': { field: 'seconds', per_second: 0.03 },
    },
  ] as const

  it('syncs a supplier price that dropped a tier, without that tier and its adjustment', async () => {
    const user = userEvent.setup()
    const onApply = vi.fn()
    renderDialog(onApply, ...droppedTierArgs)

    expect(screen.getByRole('status').textContent).toContain(
      'no longer has these tiers: 480p·video'
    )
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('note').textContent).toContain(
      'Syncing also stops selling these options: 720p.'
    )
    expect(screen.queryByRole('radio')).toBeNull()
    expect(
      screen.queryByRole('button', { name: 'Apply upstream price' })
    ).toBeNull()
    expect(screen.queryByRole('button', { name: 'Take down' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Sync' }))

    expect(onApply).toHaveBeenCalledWith({
      tiers: { '480p': { field: 'seconds', per_second: 0.05 } },
    })
  })

  it('answers taking a dropped tier down with the plugin instruction to copy', async () => {
    const user = userEvent.setup()
    const onTakeDown = vi.fn()
    renderDialog(vi.fn(), ...droppedTierArgs, { onTakeDown })

    await user.click(screen.getByRole('button', { name: 'Take down' }))

    const instruction = screen.getByRole('textbox', {
      name: 'Instruction for Claude',
    }) as HTMLTextAreaElement
    expect(instruction.value).toContain(
      'Supplier channel alpha no longer offers these tiers of model video: 480p·video.'
    )
    expect(
      screen.getByRole('button', { name: 'Copy instruction' })
    ).toBeTruthy()
    expect(onTakeDown).not.toHaveBeenCalled()
  })

  it('takes down a model the supplier dropped once confirmed', async () => {
    const user = userEvent.setup()
    const onTakeDown = vi.fn()
    renderDialog(vi.fn(), undefined, undefined, { gone: true, onTakeDown })

    expect(screen.getByText('Gone from price list')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Sync' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Take down' }))
    expect(onTakeDown).not.toHaveBeenCalled()
    const confirm = screen.getByRole('alertdialog')
    await user.click(within(confirm).getByRole('button', { name: 'Take down' }))

    expect(onTakeDown).toHaveBeenCalled()
  })

  const perVideo = (price: number) => ({
    'billing_setting.billing_mode': 'tiered_expr',
    'billing_setting.billing_expr': `tier("480p", u("videos") * ${price})`,
  })

  it('reviews a line whose plugin converts usage by its own cost per video, without syncing', () => {
    renderDialog(
      vi.fn(),
      perVideo(0.5)['billing_setting.billing_expr'],
      undefined,
      {
        baseline: perVideo(0.4),
        onTakeDown: vi.fn(),
      }
    )

    expect(screen.getByRole('note').textContent).toContain(
      'This supplier bills by videos.'
    )
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Sync' })).toBeNull()
    expect(
      screen.queryByRole('button', { name: 'Apply upstream price' })
    ).toBeNull()
    expect(screen.getByRole('button', { name: 'Take down' })).toBeTruthy()
    const row = screen.getByRole('row', { name: /\/video/ })
    expect(row.textContent).toContain('/video')
    // 0.5 per video against 0.1 × 1.2 + 0.05 = 0.17 per second.
    expect(row.textContent).toContain('Pays off from 3 s')
  })

  it('still asks for a plugin update when a supplier starts billing a field the model lacks', () => {
    renderDialog(
      vi.fn(),
      perVideo(0.5)['billing_setting.billing_expr'],
      undefined,
      {
        baseline: {
          'billing_setting.billing_mode': 'tiered_expr',
          'billing_setting.billing_expr': secondExpr,
        },
      }
    )

    expect(screen.getByRole('alert').textContent).toContain(
      'does not declare these usage fields yet: videos'
    )
    expect(screen.getByRole('button', { name: 'Sync' })).toBeTruthy()
  })

  // A flat price whose only tier the supplier calls "default", not "base".
  const flatExpr = 'tier("base", u("image_count") * 0.05)'
  const flatDialog = (onApply: (markup?: unknown) => void) =>
    renderDialog(
      onApply,
      'tier("default", u("image_count") * 0.1)',
      undefined,
      {
        entry: pricingEntry(flatExpr, {
          usage_schema: { image_count: { type: 'number', unit: 'count' } },
        }),
        markup: {
          base_expr: flatExpr,
          tiers: { base: { field: 'image_count', per_second: 0.09 } },
        },
      }
    )

  it('applies a flat supplier price whose only tier has another plain name', async () => {
    const user = userEvent.setup()
    const onApply = vi.fn()
    flatDialog(onApply)

    expect(screen.queryByRole('alert')).toBeNull()
    await user.click(
      screen.getByRole('button', { name: 'Apply upstream price' })
    )

    expect(onApply).toHaveBeenCalledWith(undefined)
  })

  it('keeps the sale price of a flat price under the new tier name', async () => {
    const user = userEvent.setup()
    const onApply = vi.fn()
    flatDialog(onApply)

    await user.click(screen.getByRole('radio', { name: /Keep the sale price/ }))
    await user.click(
      screen.getByRole('button', { name: 'Apply upstream price' })
    )

    // 0.05 × 1.2 + 0.09 = 0.15 today; 0.1 × 1.2 = 0.12 at the new price.
    expect(onApply).toHaveBeenCalledWith({
      tiers: { default: { field: 'image_count', per_second: 0.03 } },
    })
  })

  it('refuses a supplier price without the tiers of the saved adjustments', () => {
    renderDialog(vi.fn(), 'tier("default", u("seconds") * 0.2)')

    expect(screen.getByRole('alert').textContent).toContain(
      'tiers this supplier price does not have: 480p'
    )
    expect(
      screen.queryByRole('button', { name: 'Apply upstream price' })
    ).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Keep current price' })
    ).toBeTruthy()
  })

  describe('a model priced by hand as multiples of one supplier base price', () => {
    const handPriced = {
      entry: pricingEntry(imageExpr, { usage_schema: imageSchema }),
      markup: undefined,
      priceRatio: 0.9,
    }
    const baseExpr = 'tier("default", u("image_count") * 0.045)'

    it('moves every tier by the ratio when the final price follows', async () => {
      const user = userEvent.setup()
      const onApply = vi.fn()
      const onAcknowledge = vi.fn()
      renderDialog(onApply, baseExpr, {}, { ...handPriced, onAcknowledge })

      expect(screen.getByRole('note').textContent).toContain('-10%')
      const row = screen.getByRole('cell', { name: /0\.1200\/image/ })
        .parentElement as HTMLElement
      expect(within(row).getByText(/0\.1080\/image/)).toBeTruthy()
      expect(screen.queryByRole('button', { name: 'Sync' })).toBeNull()
      await user.click(
        screen.getByRole('button', { name: 'Apply upstream price' })
      )

      expect(onApply).toHaveBeenCalledWith(undefined)
      expect(onAcknowledge).not.toHaveBeenCalled()
    })

    it('only accepts the new base when the sale price is kept', async () => {
      const user = userEvent.setup()
      const onApply = vi.fn()
      const onAcknowledge = vi.fn()
      renderDialog(onApply, baseExpr, {}, { ...handPriced, onAcknowledge })

      await user.click(
        screen.getByRole('radio', { name: /Keep the sale price/ })
      )
      const row = screen.getAllByRole('cell', { name: /0\.1200\/image/ })[0]
        .parentElement as HTMLElement
      expect(within(row).queryByText(/0\.1080\/image/)).toBeNull()
      await user.click(
        screen.getByRole('button', { name: 'Apply upstream price' })
      )

      expect(onAcknowledge).toHaveBeenCalledOnce()
      expect(onApply).not.toHaveBeenCalled()
    })

    it('compares tiers as before without a ratio from the line', () => {
      renderDialog(
        vi.fn(),
        baseExpr,
        {},
        { ...handPriced, priceRatio: undefined }
      )

      expect(screen.queryByRole('note')).toBeNull()
      expect(
        screen.queryByRole('radio', { name: /Keep the sale price/ })
      ).toBeNull()
    })
  })
})

describe('tierLineCosts', () => {
  it('leaves a cost per video out of the per-second costs of the tiers', () => {
    const entry = pricingEntry(secondExpr, { usage_schema: secondSchema })
    const line = (id: number, expr: string): UpstreamModelLine => ({
      channel_id: id,
      channel_name: `line-${id}`,
      serving: true,
      changed: false,
      latest: {
        'billing_setting.billing_mode': 'tiered_expr',
        'billing_setting.billing_expr': expr,
      },
    })

    const costs = tierLineCosts(
      entry,
      undefined,
      [
        line(1, 'tier("480p", u("seconds") * 0.12)'),
        line(2, 'tier("480p", u("videos") * 2)'),
      ],
      1
    )

    expect(costs.get('480p')).toEqual([
      { channelId: 1, channelName: 'line-1', cost: 0.12 },
    ])
  })
})

describe('optionsWithdrawnBy', () => {
  const resolutions: BillingUsageSchema = {
    seconds: { type: 'number', unit: 'second' },
    resolution: { enum: ['480p', '720p', '1080p'] },
    video_input: { enum: ['none', 'video'] },
  }
  const priced = (expr: string) => ({ 'billing_setting.billing_expr': expr })

  it('names the values the latest price dropped, not ones it never named', () => {
    expect(
      optionsWithdrawnBy(
        resolutions,
        ['480p', '720p', '1080p', '480p·video'],
        priced(
          'u("resolution") == "720p" ? tier("720p", u("seconds") * 2) : tier("480p", u("seconds") * 1)'
        )
      )
    ).toEqual(['1080p'])
  })

  it('leaves a field alone when the latest price does not tell it apart', () => {
    expect(
      optionsWithdrawnBy(
        resolutions,
        ['480p', '1080p'],
        priced('tier("default", u("seconds") * 1)')
      )
    ).toEqual([])
  })
})

describe('WithdrawnDescriptionDialog', () => {
  it('saves the rewritten description once the admin confirms it', async () => {
    const user = userEvent.setup()
    const post = vi.spyOn(api, 'post').mockResolvedValue({
      data: {
        success: true,
        data: { description: '480p or 1080p', suggestion: '480p only' },
      },
    })
    const put = vi
      .spyOn(api, 'put')
      .mockResolvedValue({ data: { success: true } })
    const onClose = vi.fn()
    render(
      <QueryClientProvider client={new QueryClient()}>
        <WithdrawnDescriptionDialog
          modelName='video'
          withdrawn={['1080p']}
          onClose={onClose}
        />
      </QueryClientProvider>
    )

    const text = (await screen.findByRole('textbox', {
      name: 'Description',
    })) as HTMLTextAreaElement
    expect(text.value).toBe('480p only')
    expect(post).toHaveBeenCalledWith(
      '/api/models/onboarding/upstream_prices/withdrawn_description',
      { model_name: 'video' }
    )
    await user.type(text, '.')
    await user.click(screen.getByRole('button', { name: 'Save description' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(put).toHaveBeenCalledWith(
      '/api/models/onboarding/upstream_prices/withdrawn_description',
      { model_name: 'video', description: '480p only.' }
    )
  })
})

describe('OnboardingMarkupTable', () => {
  it('shows the final price as the group ratio price plus the typed markup', async () => {
    renderTable()
    const input = markupInput('480p·none')
    const row = input.closest('tr') as HTMLElement

    await userEvent.type(input, '0.1')

    const supply = (28 * 10044) / 1_000_000
    expect(within(row).getByText(`$${supply.toFixed(4)}`)).toBeTruthy()
    expect(within(row).getByText(`$${(supply * 1.2).toFixed(4)}`)).toBeTruthy()
    expect(
      within(row).getByText(`$${(supply * 1.2 + 0.1).toFixed(4)}`)
    ).toBeTruthy()
  })

  it('prices another group by its ratio, adjustment included, with its profit', async () => {
    renderTable(undefined, undefined, {
      groupRatios: { default: 1.2, vip: 2.4 },
    })
    await userEvent.type(markupInput('480p·none'), '0.1')

    await userEvent.click(screen.getByRole('combobox', { name: 'Group' }))
    await userEvent.click(await screen.findByRole('option', { name: /vip/ }))

    const row = markupInput('480p·none').closest('tr') as HTMLElement
    const supply = (28 * 10044) / 1_000_000
    const final = (supply * 1.2 + 0.1) * 2
    expect(within(row).getByText(`$${(supply * 2.4).toFixed(4)}`)).toBeTruthy()
    expect(within(row).getByText(`$${final.toFixed(4)}`)).toBeTruthy()
    expect(
      within(row).getByText(`$${(final - supply).toFixed(4)}`)
    ).toBeTruthy()
  })

  it('shows the gross margin as profit over the final price', async () => {
    renderTable()
    const input = markupInput('480p·none')
    const row = input.closest('tr') as HTMLElement

    await userEvent.type(input, '0.1')

    const supply = (28 * 10044) / 1_000_000
    const final = supply * 1.2 + 0.1
    const margin = Intl.NumberFormat(undefined, {
      style: 'percent',
      maximumFractionDigits: 2,
    }).format((final - supply) / final)
    expect(within(row).getByText(margin)).toBeTruthy()
  })

  it('shows the final price as a share of the category official price', () => {
    renderTable(undefined, undefined, {
      categories: [
        {
          id: 'seedance',
          name: 'Seedance',
          models: ['video'],
          official_price: {
            kind: 'video',
            rows: [{ option: '480p', second: 0.5 }],
          },
        },
      ],
    })
    const row = markupInput('480p·none').closest('tr') as HTMLElement
    const share = (((28 * 10044) / 1_000_000) * 1.2) / 0.5

    expect(
      within(row).getByText(`${Number((share * 100).toFixed(1))}% of official`)
    ).toBeTruthy()
    const missing = markupInput('720p·none').closest('tr') as HTMLElement
    expect(within(missing).getByText('—')).toBeTruthy()
  })

  it('uses the model plugin example rate when the entry has no plugin variants', () => {
    renderTable(undefined, {
      usage_examples: [
        {
          label: '480p · 5s',
          facts: { tokens: 48038, resolution: '480p', video_input: 'none' },
        },
      ],
    })
    const row = markupInput('480p·none').closest('tr') as HTMLElement

    const supply = (28 * 9607.6) / 1_000_000
    expect(within(row).getByText(`$${supply.toFixed(4)}`)).toBeTruthy()
  })

  it('labels reference-video rows as priced per output plus reference second', () => {
    renderTable()
    const plain = markupInput('480p·none').closest('tr') as HTMLElement
    const reference = markupInput('480p·video').closest('tr') as HTMLElement

    expect(
      within(reference).getByText('Per second of output plus reference video')
    ).toBeTruthy()
    expect(
      within(plain).queryByText('Per second of output plus reference video')
    ).toBeNull()
  })

  it('explains why a per-second reference row has no official share', () => {
    renderTable(
      undefined,
      {
        configured: {
          'billing_setting.billing_mode': 'tiered_expr',
          'billing_setting.billing_expr': secondExpr,
        },
        usage_schema: secondSchema,
      },
      { categories: officialTable }
    )
    const note =
      'Official pricing also bills reference video seconds, so it does not compare per output second'
    const reference = markupInput('480p·video').closest('tr') as HTMLElement
    const plain = markupInput('480p$').closest('tr') as HTMLElement

    expect(within(reference).getByText('—')).toBeTruthy()
    expect(within(reference).getByText(note)).toBeTruthy()
    expect(within(plain).queryByText(note)).toBeNull()
    expect(within(plain).getByText('24% of official')).toBeTruthy()
    expect(
      screen.getByText(/^Prices are per second of output video\./)
    ).toBeTruthy()
  })

  it('saves the typed markups for the model', async () => {
    const put = vi.spyOn(api, 'put').mockResolvedValue({
      data: { success: true, data: { channels: [], changes: [] } },
    })
    renderTable()

    await userEvent.type(markupInput('720p·video'), '0.2')
    await userEvent.click(
      screen.getByRole('button', { name: 'Save price adjustments' })
    )

    await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
    expect(put).toHaveBeenCalledWith(
      '/api/models/onboarding/upstream_prices/markup',
      {
        model_name: 'video',
        tiers: {
          '720p·video': {
            field: 'tokens',
            per_second: 0.2,
            tokens_per_second: 21600,
          },
        },
      }
    )
  })

  it('starts from the saved markup and offers no save until it changes', () => {
    renderTable({
      base_expr: tokenExpr,
      tiers: {
        '480p·none': {
          field: 'tokens',
          per_second: 0.1,
          tokens_per_second: 10044,
        },
      },
    })

    expect(markupInput('480p·none').value).toBe('0.1')
    expect(saveButton()).toBeNull()
  })

  it('blocks saving a discount that takes the final price to 0 or below', async () => {
    renderTable()

    await userEvent.type(markupInput('480p·none'), '-1')

    expect(screen.getByRole('alert')).toBeTruthy()
    expect(markupInput('480p·none').getAttribute('aria-invalid')).toBe('true')
    expect(saveButton()).toHaveProperty('disabled', true)
  })

  it('flags a discount below the supply price but still allows saving it', async () => {
    renderTable()
    const input = markupInput('480p·none')
    const row = input.closest('tr') as HTMLElement

    await userEvent.type(input, '-0.1')

    expect(within(row).getByText('Below supply price')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(saveButton()).toHaveProperty('disabled', false)
  })

  it('applies a percentage discount of the ratio price to every tier', async () => {
    renderTable()

    await pickOption('Batch adjustment type', '− Percent')
    await userEvent.type(batchValue(), '10')
    await userEvent.click(screen.getByRole('button', { name: 'Apply to all' }))

    const ratio480 = ((28 * 10044) / 1_000_000) * 1.2
    const ratio720 = ((16 * 21600) / 1_000_000) * 1.2
    expect(markupInput('480p·none').value).toBe(
      String(Number((-ratio480 * 0.1).toFixed(4)))
    )
    expect(markupInput('720p·video').value).toBe(
      String(Number((-ratio720 * 0.1).toFixed(4)))
    )
  })

  it('applies a fixed amount only to the selected tiers', async () => {
    renderTable()

    await userEvent.click(
      screen.getByRole('checkbox', { name: 'Select 720p·none' })
    )
    await pickOption('Batch adjustment type', '+ Amount')
    await userEvent.type(batchValue(), '0.2')
    await userEvent.click(
      screen.getByRole('button', { name: 'Apply to selected (1)' })
    )

    expect(markupInput('720p·none').value).toBe('0.2')
    expect(markupInput('480p·none').value).toBe('')
  })

  it('undoes the typed adjustments back to the saved ones', async () => {
    renderTable()
    await userEvent.type(markupInput('480p·none'), '0.2')
    expect(screen.getByRole('status').textContent).toBe('1 unsaved')

    await userEvent.click(screen.getByRole('button', { name: 'Undo changes' }))

    expect(markupInput('480p·none').value).toBe('')
    expect(saveButton()).toBeNull()
  })

  it('clears only the selected tiers once some are selected', async () => {
    renderTable({
      base_expr: tokenExpr,
      tiers: {
        '480p·none': {
          field: 'tokens',
          per_second: 0.1,
          tokens_per_second: 10044,
        },
        '720p·none': {
          field: 'tokens',
          per_second: 0.2,
          tokens_per_second: 21600,
        },
      },
    })

    await userEvent.click(
      screen.getByRole('checkbox', { name: 'Select 480p·none' })
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Clear selected' })
    )

    expect(markupInput('480p·none').value).toBe('')
    expect(markupInput('720p·none').value).toBe('0.2')
  })

  it('shows an image expression per image and saves its adjustment per tier', async () => {
    const put = vi.spyOn(api, 'put').mockResolvedValue({
      data: { success: true, data: { channels: [], changes: [] } },
    })
    renderTable(
      { base_expr: imageExpr, tiers: {} },
      { usage_schema: imageSchema }
    )
    const input = screen.getByRole<HTMLInputElement>('textbox', {
      name: 'Price adjustment per image for 2K',
    })
    const row = input.closest('tr') as HTMLElement

    await userEvent.type(input, '0.05')

    expect(within(row).getByText('$0.3000')).toBeTruthy()
    expect(within(row).getByText('$0.3600')).toBeTruthy()
    expect(within(row).getByText('$0.4100')).toBeTruthy()
    expect(within(row).getByText('$0.1100')).toBeTruthy()
    await userEvent.click(saveButton() as HTMLElement)
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
    expect(put).toHaveBeenCalledWith(
      '/api/models/onboarding/upstream_prices/markup',
      {
        model_name: 'video',
        tiers: { '2K': { field: 'image_count', per_second: 0.05 } },
      }
    )
  })

  it('names the only tier of an image expression Per image', () => {
    renderTable(
      { base_expr: 'tier("image", u("image_count") * 0.1)', tiers: {} },
      { usage_schema: { image_count: { type: 'number', unit: 'count' } } }
    )

    expect(screen.getByRole('cell', { name: 'Per image' })).toBeTruthy()
  })

  it('shows a per-video expression per video and saves its adjustment on the videos field', async () => {
    const put = vi.spyOn(api, 'put').mockResolvedValue({
      data: { success: true, data: { channels: [], changes: [] } },
    })
    renderTable(
      { base_expr: 'tier("1080p", u("videos") * 2)', tiers: {} },
      { usage_schema: { videos: { type: 'number', unit: 'count' } } }
    )
    const input = screen.getByRole<HTMLInputElement>('textbox', {
      name: 'Price adjustment per video for 1080p',
    })
    const row = input.closest('tr') as HTMLElement

    await userEvent.type(input, '0.6')

    expect(within(row).getByRole('cell', { name: 'Per video' })).toBeTruthy()
    expect(within(row).getByText('$3.0000')).toBeTruthy()
    await userEvent.click(saveButton() as HTMLElement)
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
    expect(put).toHaveBeenCalledWith(
      '/api/models/onboarding/upstream_prices/markup',
      {
        model_name: 'video',
        tiers: { '1080p': { field: 'videos', per_second: 0.6 } },
      }
    )
  })

  it('shows a fixed-price model per image and saves its adjustment per request', async () => {
    const put = vi.spyOn(api, 'put').mockResolvedValue({
      data: { success: true, data: { channels: [], changes: [] } },
    })
    const queryClient = new QueryClient()
    render(
      <QueryClientProvider client={queryClient}>
        <OnboardingMarkupTable
          entry={{
            model_name: 'image',
            version: 'v1',
            configured: { ModelPrice: 0.3 },
            effective: {},
          }}
          markup={undefined}
          priceFactor={1.25}
          groupRatios={{ default: 1.25 }}
          categories={[]}
        />
      </QueryClientProvider>
    )
    const input = screen.getByRole<HTMLInputElement>('textbox', {
      name: 'Price adjustment per image',
    })
    const row = input.closest('tr') as HTMLElement

    await userEvent.type(input, '-0.05')

    expect(within(row).getByText('$0.3000')).toBeTruthy()
    expect(within(row).getByText('$0.3750')).toBeTruthy()
    expect(within(row).getByText('$0.3250')).toBeTruthy()
    await userEvent.click(saveButton() as HTMLElement)
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
    expect(put).toHaveBeenCalledWith(
      '/api/models/onboarding/upstream_prices/markup',
      { model_name: 'image', per_request: -0.05 }
    )
  })

  it('reads a marked-up fixed price from the stored supplier price', () => {
    const queryClient = new QueryClient()
    render(
      <QueryClientProvider client={queryClient}>
        <OnboardingMarkupTable
          entry={{
            model_name: 'image',
            version: 'v1',
            configured: { ModelPrice: 0.34 },
            effective: {},
          }}
          markup={{ tiers: null, base_price: 0.3, per_request: 0.05 }}
          priceFactor={1.25}
          groupRatios={{ default: 1.25 }}
          categories={[]}
        />
      </QueryClientProvider>
    )
    const input = screen.getByRole<HTMLInputElement>('textbox', {
      name: 'Price adjustment per image',
    })

    expect(input.value).toBe('0.05')
    expect(
      within(input.closest('tr') as HTMLElement).getByText('$0.3000')
    ).toBeTruthy()
    expect(saveButton()).toBeNull()
  })
})

describe('OnboardingMarkupTable with several supplier lines', () => {
  const videoSchema: BillingUsageSchema = {
    videos: { type: 'number', unit: 'count' },
    resolution: { enum: ['720p', '1080p'] },
  }
  const videoExpr = (p720: number, p1080: number) =>
    `u("resolution") == "720p" ? tier("720p", u("videos") * ${p720}) : tier("1080p", u("videos") * ${p1080})`
  const line = (
    id: number,
    name: string,
    expression: string,
    extra?: Partial<UpstreamModelLine>
  ): UpstreamModelLine => ({
    channel_id: id,
    channel_name: name,
    serving: true,
    changed: false,
    latest: {
      'billing_setting.billing_mode': 'tiered_expr',
      'billing_setting.billing_expr': expression,
    },
    ...extra,
  })

  function renderLines(lines: UpstreamModelLine[]) {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <OnboardingMarkupTable
          entry={pricingEntry(videoExpr(0.9, 0.9), {
            usage_schema: videoSchema,
          })}
          markup={{ base_expr: videoExpr(0.9, 0.9), tiers: {} }}
          priceFactor={1.2}
          groupRatios={{ default: 1.2 }}
          categories={[]}
          lines={lines}
        />
      </QueryClientProvider>
    )
  }
  const lines = [
    line(13, 'AM', videoExpr(0.6, 1.2)),
    line(14, 'MF', videoExpr(0.9, 0.9)),
    // Lines no order goes to do not bound the margin.
    line(15, 'Listed', videoExpr(5, 5), { serving: false }),
    line(16, 'Gone', videoExpr(5, 5), { gone: true }),
  ]

  it('matches a supplier flat price to a model of one tier under another name', () => {
    const single = `tier("720p", u("videos") * 2)`
    render(
      <QueryClientProvider client={new QueryClient()}>
        <OnboardingMarkupTable
          entry={pricingEntry(single, {
            usage_schema: { videos: { type: 'number', unit: 'count' } },
          })}
          markup={{ base_expr: single, tiers: {} }}
          priceFactor={2}
          groupRatios={{ default: 2 }}
          categories={[]}
          lines={[
            line(13, 'AM', `tier("default", u("videos") * 1.3)`),
            line(14, 'MF', single),
          ]}
        />
      </QueryClientProvider>
    )

    // Sale 4: MF at 2 earns 50%, AM at 1.3 earns 67.5%.
    expect(screen.getByText('50% – 67.5%')).toBeTruthy()
    expect(screen.getByText('Lowest on MF')).toBeTruthy()
  })

  it('shows each tier margin range and the line that earns least', () => {
    renderLines(lines)
    const row720 = screen
      .getByRole('textbox', { name: 'Price adjustment per video for 720p' })
      .closest('tr') as HTMLElement

    // Sale 1.08: MF at 0.9 earns 16.67%, AM at 0.6 earns 44.44%.
    expect(within(row720).getByText('16.67% – 44.44%')).toBeTruthy()
    expect(within(row720).getByText('Lowest on MF')).toBeTruthy()
  })

  it('reaches a target margin on the dearest line by default, or on the price basis line', async () => {
    renderLines(lines)
    const input = (tier: string) =>
      screen.getByRole<HTMLInputElement>('textbox', {
        name: `Price adjustment per video for ${tier}`,
      })

    await userEvent.type(batchValue(), '40')
    await userEvent.click(screen.getByRole('button', { name: 'Apply to all' }))

    // 720p: MF 0.9 ÷ 0.6 = 1.5; 1080p: AM 1.2 ÷ 0.6 = 2.0; ratio price 1.08.
    expect(input('720p').value).toBe('0.42')
    expect(input('1080p').value).toBe('0.92')

    await pickOption('Margin basis', 'Price basis line')
    await userEvent.click(screen.getByRole('button', { name: 'Apply to all' }))

    expect(input('1080p').value).toBe('0.42')
  })
})
