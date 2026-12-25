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
import { describe, expect, test, vi } from 'vitest'

import type { VideoCardBatch } from '@/features/video-cards/api'
import { cardMargin, cardSales } from '@/features/video-cards/lib/card-pool'
import { api } from '@/lib/api'
import { usePricingPreferencesStore } from '@/stores/pricing-preferences-store'

import { VideoCardGrantForm } from '../video-card-grant-form'
import { VideoCardPacksEditor } from '../video-card-packs-editor'
import {
  draftFromVideoCardSettings,
  parseUserIds,
  planTakeBack,
  videoCardSettingsFromDraft,
  type VideoCardSettingsDraft,
} from '../video-card-settings'

const draft = (
  patch: Partial<VideoCardSettingsDraft> = {}
): VideoCardSettingsDraft => ({
  enabled: true,
  openToAll: false,
  testers: '7, 3',
  walletCustomers: '12, 9',
  stopAtLoss: true,
  packs: [
    {
      cards: '30',
      price: '100',
      newUserBonus: '3',
      usdtBonus: '0',
      recommended: true,
    },
  ],
  purchaseDays: '90',
  giftDays: '30',
  ...patch,
})

describe('video card settings form', () => {
  test('reads tester IDs once each, in order', () => {
    expect(parseUserIds('7, 3\n7；12')).toEqual([3, 7, 12])
    expect(parseUserIds('')).toEqual([])
    expect(parseUserIds('7, abc')).toBeNull()
    expect(parseUserIds('0')).toBeNull()
  })

  test('turns a valid form into the settings the server takes', () => {
    expect(videoCardSettingsFromDraft(draft(), 1).settings).toEqual({
      enabled: true,
      open_to_all: false,
      tester_user_ids: [3, 7],
      wallet_user_ids: [9, 12],
      stop_at_loss: true,
      packs: [
        { cards: 30, price_usd: 100, new_user_bonus: 3, recommended: true },
      ],
      purchase_valid_days: 90,
      gift_valid_days: 30,
    })
  })

  test.each<[string, Partial<VideoCardSettingsDraft>]>([
    ['a tester that is not an ID', { testers: 'someone' }],
    ['a customer that is not an ID', { walletCustomers: 'someone' }],
    ['opening while switched off', { openToAll: true, enabled: false }],
    ['opening without a pack', { openToAll: true, packs: [] }],
    [
      'a pack without cards',
      {
        packs: [
          {
            cards: '',
            price: '10',
            newUserBonus: '0',
            usdtBonus: '0',
            recommended: false,
          },
        ],
      },
    ],
    [
      'a pack without a price',
      {
        packs: [
          {
            cards: '10',
            price: '0',
            newUserBonus: '0',
            usdtBonus: '0',
            recommended: false,
          },
        ],
      },
    ],
    [
      'two packs of the same size',
      {
        packs: [
          {
            cards: '10',
            price: '30',
            newUserBonus: '0',
            usdtBonus: '0',
            recommended: false,
          },
          {
            cards: '10',
            price: '35',
            newUserBonus: '0',
            usdtBonus: '0',
            recommended: false,
          },
        ],
      },
    ],
    [
      'extra cards that are not a whole number',
      {
        packs: [
          {
            cards: '10',
            price: '30',
            newUserBonus: '1.5',
            usdtBonus: '',
            recommended: false,
          },
        ],
      },
    ],
    ['a validity of no days', { purchaseDays: '0' }],
  ])('refuses %s', (_name, patch) => {
    const result = videoCardSettingsFromDraft(draft(patch), 1)
    expect(result.settings).toBeUndefined()
    expect(result.error).toBeTruthy()
  })

  test('shows saved settings back as they were edited', () => {
    const saved = videoCardSettingsFromDraft(draft(), 1).settings
    expect(saved).toBeDefined()
    if (!saved) return
    expect(draftFromVideoCardSettings({ ...saved, pool: [] })).toEqual(
      draft({
        testers: '3, 7',
        walletCustomers: '9, 12',
      })
    )
  })

  test('refuses opening to everyone while no model is paid with cards', () => {
    expect(
      videoCardSettingsFromDraft(draft({ openToAll: true }), 0).error
    ).toBeTruthy()
    expect(
      videoCardSettingsFromDraft(draft({ openToAll: true }), 1).settings
    ).toBeDefined()
  })

  test('counts extra cards in what a card brings in', () => {
    const sales = cardSales([
      { cards: 8, price_usd: 100, new_user_bonus: 2, usdt_bonus: 12 },
      { cards: 10, price_usd: 0 },
    ])

    expect(sales.map((sale) => sale.usd)).toEqual([12.5, 10, 5, 100 / 22])
    expect(cardSales([])).toEqual([])
  })

  test('works out the margin range over supply lines and card sales', () => {
    const model = {
      model: 'model-a',
      resolutions: ['720p', '1080p'],
      costs: [{ resolution: '720p', low_cny: 10, high_cny: 15 }],
      min_margin_percent: 20,
    }
    const prices = {
      cnyPerUsd: 5,
      sales: [{ usd: 4 }, { usd: 5 }],
    }

    // Dearest line on the cheapest card: 1 - 15 / 5 / 4. Cheapest line on the
    // dearest card: 1 - 10 / 5 / 5. Nothing is taken off for the payment fee.
    expect(cardMargin(model, '720p', 1, prices)).toEqual({
      low: 25,
      high: 60,
      tooLow: false,
    })
    expect(
      cardMargin({ ...model, min_margin_percent: 26 }, '720p', 1, prices)
        ?.tooLow
    ).toBe(true)
    expect(cardMargin(model, '720p', 3, prices)?.low).toBe(75)
    expect(cardMargin(model, '720p', 1, { ...prices, sales: [] })).toBeNull()
    expect(cardMargin(model, '720p', 1, { ...prices, cnyPerUsd: 0 })).toBeNull()
    expect(cardMargin(model, '720p', 0, prices)).toBeNull()
    expect(cardMargin(model, '1080p', 1, prices)).toBeNull()
  })
})

const batch = (
  id: number,
  source: VideoCardBatch['source'],
  remaining: number,
  expiresAt: number
): VideoCardBatch => ({
  id,
  source,
  remaining,
  total: remaining,
  expires_at: expiresAt,
  created_at: 1,
  web_only: source === 'admin',
})
const HELD = [
  batch(1, 'purchase', 5, 100),
  batch(2, 'admin', 3, 300),
  batch(3, 'gift', 2, 200),
]

describe('taking cards back', () => {
  test('takes given cards before bought ones, the first to expire first', () => {
    const taken = (cards: number) =>
      planTakeBack(HELD, cards)?.map(({ batch, take }) => [batch.id, take])

    expect(taken(4)).toEqual([
      [3, 2],
      [2, 2],
      [1, 0],
    ])
    expect(taken(10)).toEqual([
      [3, 2],
      [2, 3],
      [1, 5],
    ])
    expect(planTakeBack(HELD, 11)).toBeNull()
  })

  test('shows which cards go and takes exactly those once confirmed', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'get').mockResolvedValue({
      data: { success: true, data: { username: 'sam', batches: HELD } },
    })
    const post = vi
      .spyOn(api, 'post')
      .mockResolvedValue({ data: { success: true } })
    render(
      <QueryClientProvider client={new QueryClient()}>
        <VideoCardGrantForm siteOnlyDays={30} apiDays={90} onDone={vi.fn()} />
      </QueryClientProvider>
    )

    expect(screen.getByText(/^Valid for 30 days/)).toBeInTheDocument()
    await user.click(
      screen.getByRole('switch', { name: 'Only for the site, not for the API' })
    )
    expect(screen.getByText(/^Valid for 90 days/)).toBeInTheDocument()

    await user.type(screen.getByLabelText('User ID'), '7')
    await user.type(screen.getByLabelText('Number of cards'), '6')
    await user.click(screen.getByRole('button', { name: 'Take cards back' }))

    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('Take 6 cards back from sam (#7)?')
    expect(dialog).toHaveTextContent(
      '1 of these cards were bought or redeemed by the customer.'
    )
    expect(post).not.toHaveBeenCalled()
    await user.click(
      within(dialog).getByRole('button', { name: 'Take cards back' })
    )
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/api/video-card/deduct', {
        user_id: 7,
        takes: [
          { batch_id: 3, cards: 2 },
          { batch_id: 2, cards: 3 },
          { batch_id: 1, cards: 1 },
        ],
      })
    )
  })
})

test('switching to yuan changes what is read, not the dollar price typed', async () => {
  const user = userEvent.setup()
  usePricingPreferencesStore.setState({ cardCurrency: 'USD' })
  const onChange = vi.fn()
  render(
    <VideoCardPacksEditor
      packs={[
        {
          price: '10',
          cards: '20',
          newUserBonus: '5',
          usdtBonus: '0',
          recommended: false,
        },
      ]}
      cnyPerUsd={6.8}
      onChange={onChange}
    />
  )
  expect(screen.getByRole('cell', { name: '$0.50' })).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Yuan (¥)' }))

  expect(screen.getByRole('cell', { name: '¥3.40' })).toBeVisible()
  expect(screen.getByRole('cell', { name: '¥2.72' })).toBeVisible()
  expect(screen.getByText('¥68.00')).toBeVisible()
  expect(
    screen.getByRole('textbox', { name: 'Price (dollars), pack 1' })
  ).toHaveValue('10')
  expect(onChange).not.toHaveBeenCalled()
})
