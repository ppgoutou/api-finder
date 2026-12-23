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
import { describe, expect, test } from 'vitest'

import {
  cardMargin,
  cardSales,
  draftFromVideoCardSettings,
  parseUserIds,
  poolRowForModel,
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
  pool: [
    {
      model: 'model-a',
      cards: 0,
      resolutions: [
        { resolution: '1080p', cards: 2 },
        { resolution: '4k', cards: 0 },
      ],
    },
  ],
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
    expect(videoCardSettingsFromDraft(draft()).settings).toEqual({
      enabled: true,
      open_to_all: false,
      tester_user_ids: [3, 7],
      wallet_user_ids: [9, 12],
      stop_at_loss: true,
      pool: [
        {
          model: 'model-a',
          cards: 0,
          resolution_cards: { '1080p': 2, '4k': 0 },
        },
      ],
      packs: [
        { cards: 30, price_cny: 100, new_user_bonus: 3, recommended: true },
      ],
      purchase_valid_days: 90,
      gift_valid_days: 30,
    })
  })

  test.each<[string, Partial<VideoCardSettingsDraft>]>([
    ['a tester that is not an ID', { testers: 'someone' }],
    ['a customer that is not an ID', { walletCustomers: 'someone' }],
    ['opening while switched off', { openToAll: true, enabled: false }],
    ['opening without a model', { openToAll: true, pool: [] }],
    ['opening without a pack', { openToAll: true, packs: [] }],
    [
      'a model listed twice',
      {
        pool: [
          { model: 'model-a', cards: 1, resolutions: [] },
          { model: 'model-a', cards: 2, resolutions: [] },
        ],
      },
    ],
    [
      'a model with no resolution on offer',
      {
        pool: [
          {
            model: 'model-a',
            cards: 1,
            resolutions: [{ resolution: '720p', cards: 0 }],
          },
        ],
      },
    ],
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
    const result = videoCardSettingsFromDraft(draft(patch))
    expect(result.settings).toBeUndefined()
    expect(result.error).toBeTruthy()
  })

  test('gives a picked model one card a video at every resolution', () => {
    expect(
      poolRowForModel({ model: 'model-a', resolutions: ['720p', '1080p'] })
        .resolutions
    ).toEqual([
      { resolution: '720p', cards: 1 },
      { resolution: '1080p', cards: 1 },
    ])
  })

  test('lists the resolutions a model offers now, new ones not offered', () => {
    const saved = videoCardSettingsFromDraft(draft()).settings
    if (!saved) throw new Error('the draft is valid')
    const shown = draftFromVideoCardSettings({
      ...saved,
      models: [{ model: 'model-a', resolutions: ['720p', '1080p'] }],
    })
    expect(shown.pool[0]?.resolutions).toEqual([
      { resolution: '720p', cards: 0 },
      { resolution: '1080p', cards: 2 },
    ])
  })

  test('shows saved settings back as they were edited', () => {
    const saved = videoCardSettingsFromDraft(draft()).settings
    expect(saved).toBeDefined()
    if (!saved) return
    expect(draftFromVideoCardSettings(saved)).toEqual(
      draft({
        testers: '3, 7',
        walletCustomers: '9, 12',
      })
    )
  })

  test('counts extra cards and the Stripe fee in what a card brings in', () => {
    const sales = cardSales([
      { ...draft().packs[0], cards: '8', newUserBonus: '2', usdtBonus: '' },
      { ...draft().packs[0], cards: '', price: '1' },
    ])

    expect(sales.map((sale) => sale.cny)).toEqual([12.5, 10, 12.5, 10])
    expect(sales.map((sale) => sale.fee)).toEqual([0.05, 0.05, 0, 0])
    expect(cardSales([])).toEqual([])
  })

  test('works out the margin range over supply lines and card sales', () => {
    const model = {
      model: 'model-a',
      resolutions: ['720p', '1080p'],
      costs: [{ resolution: '720p', low_cny: 2, high_cny: 3 }],
      min_margin_percent: 20,
    }
    const sales = [
      { cny: 4, fee: 0.05 },
      { cny: 5, fee: 0 },
    ]

    expect(cardMargin(model, '720p', 1, sales)).toEqual({
      low: 20,
      high: 60,
      tooLow: false,
    })
    expect(
      cardMargin({ ...model, min_margin_percent: 21 }, '720p', 1, sales)?.tooLow
    ).toBe(true)
    expect(cardMargin(model, '720p', 3, sales)?.low).toBe(70)
    expect(cardMargin(model, '720p', 1, [])).toBeNull()
    expect(cardMargin(model, '720p', 0, sales)).toBeNull()
    expect(cardMargin(model, '1080p', 1, sales)).toBeNull()
  })
})
