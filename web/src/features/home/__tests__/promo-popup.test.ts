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
import { describe, expect, it } from 'vitest'

import {
  EMPTY_PROMO_ANNOUNCEMENT,
  EMPTY_PROMO_POPUP,
  emptyPromoCard,
  getPromoCardCover,
  getPromoDescriptionSize,
  getPromoModelGroups,
  getPromoPriceRatio,
  getPromoSingleModel,
  isPromoPopupPage,
  parsePromoPopup,
  type PromoCard,
  selectPromoAnnouncements,
  selectPromoCards,
  serializePromoPopup,
} from '../lib/promo-popup'
import {
  getLowestCardQuota,
  getPromoCardSeries,
} from '../lib/promo-video-cards'

function modelCard(overrides: Partial<PromoCard> = {}): PromoCard {
  return {
    ...emptyPromoCard('model'),
    modelName: 'Seedance 2.5',
    salePrice: '¥0.10',
    ...overrides,
  }
}

describe('promo popup settings', () => {
  it.each(['', '   ', '{not json', '42', 'null'])(
    'reads %j as a disabled popup',
    (raw) => {
      expect(parsePromoPopup(raw)).toEqual(EMPTY_PROMO_POPUP)
    }
  )

  it('drops stored cards of an unknown kind', () => {
    const stored = JSON.stringify({
      enabled: true,
      cards: [{ kind: 'banner' }, { kind: 'list', deals: [] }],
    })
    expect(parsePromoPopup(stored).cards.map((card) => card.kind)).toEqual([
      'list',
    ])
  })

  it('keeps a VIP card, which needs no content of its own', () => {
    const stored = JSON.stringify({
      enabled: true,
      cards: [{ kind: 'vip' }],
    })
    const settings = parsePromoPopup(stored)

    expect(settings.cards.map((card) => card.kind)).toEqual(['vip'])
    expect(
      selectPromoCards(settings, 'en', '2026-11-18').map((card) => card.kind)
    ).toEqual(['vip'])
  })

  it('keeps a referral card, which takes its content from the referral program', () => {
    const stored = JSON.stringify({
      enabled: true,
      cards: [{ kind: 'affiliate' }, { kind: 'vip' }],
    })
    const settings = parsePromoPopup(stored)

    expect(
      selectPromoCards(settings, 'en', '2026-12-02').map((card) => card.kind)
    ).toEqual(['affiliate', 'vip'])
  })

  it('keeps a video cards card, which takes its content from the card pool', () => {
    const stored = JSON.stringify({
      enabled: true,
      cards: [{ kind: 'video_cards' }, { kind: 'vip' }],
    })
    const settings = parsePromoPopup(stored)

    expect(
      selectPromoCards(settings, 'en', '2026-12-25').map((card) => card.kind)
    ).toEqual(['video_cards', 'vip'])
    expect(parsePromoPopup(serializePromoPopup(settings)).cards[0].kind).toBe(
      'video_cards'
    )
  })

  it('stores only the fields of the card kind and reads them back', () => {
    const card: PromoCard = {
      ...emptyPromoCard('recharge'),
      modelName: 'left over from another kind',
      tiers: [{ pay: '¥100', bonus: '¥10' }],
    }
    const raw = serializePromoPopup({
      ...EMPTY_PROMO_POPUP,
      enabled: true,
      cards: [card],
    })

    expect(JSON.parse(raw).cards[0]).not.toHaveProperty('model_name')
    expect(parsePromoPopup(raw).cards[0].tiers).toEqual(card.tiers)
  })
})

describe('promo popup daily limit', () => {
  it.each([
    [undefined, 1],
    [3, 3],
    [20, 20],
    [0, 1],
    [21, 1],
    [1.5, 1],
    ['3', 1],
  ])('reads a stored limit of %j as %i', (stored, expected) => {
    const raw = JSON.stringify({ enabled: true, daily_limit: stored })
    expect(parsePromoPopup(raw).dailyLimit).toBe(expected)
  })

  it('keeps a changed limit even without cards', () => {
    const raw = serializePromoPopup({ ...EMPTY_PROMO_POPUP, dailyLimit: 3 })
    expect(parsePromoPopup(raw).dailyLimit).toBe(3)
  })

  it('stores nothing for untouched settings', () => {
    expect(serializePromoPopup(EMPTY_PROMO_POPUP)).toBe('')
  })
})

describe('promo card selection', () => {
  const today = '2026-11-04'

  it('shows nothing while the popup is disabled', () => {
    expect(
      selectPromoCards(
        { ...EMPTY_PROMO_POPUP, enabled: false, cards: [modelCard()] },
        'en',
        today
      )
    ).toEqual([])
  })

  it.each([
    ['', 1],
    ['2026-11-04', 1],
    ['2026-11-03', 0],
  ])('with last day %j keeps %i cards on the day', (endsAt, expected) => {
    expect(
      selectPromoCards(
        { ...EMPTY_PROMO_POPUP, enabled: true, cards: [modelCard({ endsAt })] },
        'en',
        today
      )
    ).toHaveLength(expected)
  })

  it('hides a card without its required content', () => {
    expect(
      selectPromoCards(
        {
          ...EMPTY_PROMO_POPUP,
          enabled: true,
          cards: [modelCard({ salePrice: '' })],
        },
        'en',
        today
      )
    ).toEqual([])
  })

  it.each([
    ['zh-CN', '特价'],
    ['zh-TW', '特价'],
    ['fr', 'Sale'],
  ])('in %s uses the title %s', (language, title) => {
    const [card] = selectPromoCards(
      {
        ...EMPTY_PROMO_POPUP,
        enabled: true,
        cards: [modelCard({ title: 'Sale', titleZh: '特价' })],
      },
      language,
      today
    )
    expect(card.title).toBe(title)
  })
})

describe('promo announcement bar', () => {
  const announcement = {
    enabled: true,
    text: 'Seedance 2.5 is live',
    textZh: 'Seedance 2.5 已上线',
    href: '/pricing',
    more: [],
  }
  const magi = {
    text: 'MAGI-2 is live',
    textZh: 'MAGI-2 重磅上线',
    href: '/video-studio',
  }

  it('stores the announcement alone and reads it back', () => {
    const stored = serializePromoPopup({ ...EMPTY_PROMO_POPUP, announcement })
    expect(parsePromoPopup(stored).announcement).toEqual(announcement)
  })

  it('stores more messages and reads them back in order', () => {
    const withMore = { ...announcement, more: [magi] }
    const stored = serializePromoPopup({
      ...EMPTY_PROMO_POPUP,
      announcement: withMore,
    })
    expect(parsePromoPopup(stored).announcement).toEqual(withMore)
  })

  it('reads a bar saved before more messages existed', () => {
    const stored = JSON.stringify({
      announcement: { enabled: true, text: 'a', text_zh: '', href: '' },
    })
    expect(parsePromoPopup(stored).announcement.more).toEqual([])
  })

  it('stores nothing when neither the popup nor the bar is set', () => {
    expect(
      serializePromoPopup({
        ...EMPTY_PROMO_POPUP,
        announcement: EMPTY_PROMO_ANNOUNCEMENT,
      })
    ).toBe('')
  })

  it.each([
    ['zh-CN', 'Seedance 2.5 已上线'],
    ['zh-TW', 'Seedance 2.5 已上线'],
    ['ja', 'Seedance 2.5 is live'],
  ])('in %s shows %s with its link', (language, text) => {
    expect(selectPromoAnnouncements(announcement, language)).toEqual([
      { text, href: '/pricing' },
    ])
  })

  it('lists the first message, then the others in turn', () => {
    expect(
      selectPromoAnnouncements({ ...announcement, more: [magi] }, 'zh-CN')
    ).toEqual([
      { text: 'Seedance 2.5 已上线', href: '/pricing' },
      { text: 'MAGI-2 重磅上线', href: '/video-studio' },
    ])
  })

  it('falls back to the default text when the Chinese text is empty', () => {
    expect(
      selectPromoAnnouncements({ ...announcement, textZh: ' ' }, 'zh-CN')[0]
        ?.text
    ).toBe('Seedance 2.5 is live')
  })

  it('shows nothing while the bar is off', () => {
    expect(
      selectPromoAnnouncements(
        { ...announcement, more: [magi], enabled: false },
        'en'
      )
    ).toEqual([])
  })

  it('leaves out messages with no text for the language', () => {
    expect(
      selectPromoAnnouncements(
        { ...announcement, text: '', textZh: '', more: [magi] },
        'en'
      )
    ).toEqual([{ text: 'MAGI-2 is live', href: '/video-studio' }])
  })
})

describe('promo price ratio', () => {
  it('reads amounts out of display text', () => {
    expect(getPromoPriceRatio('¥0.10', '¥0.20')).toBe(0.5)
    expect(getPromoPriceRatio('$1,000', '$2,000')).toBe(0.5)
  })

  it.each([
    ['¥0.20', '¥0.10'],
    ['¥0.20', '¥0.20'],
    ['¥0.10', ''],
    ['free', '¥0.20'],
  ])('reports no saving for %s against %s', (sale, original) => {
    expect(getPromoPriceRatio(sale, original)).toBeNull()
  })

  it('reports no saving when the prices are written in different currencies', () => {
    expect(getPromoPriceRatio('$0.06', '¥0.99')).toBeNull()
  })

  it('compares an unmarked original price with a marked sale price', () => {
    expect(getPromoPriceRatio('$0.10', '0.20')).toBe(0.5)
  })
})

describe('promo single-model deals', () => {
  function dealsCard(deals: Partial<PromoCard['deals'][number]>[]): PromoCard {
    return {
      ...emptyPromoCard('list'),
      deals: deals.map((deal) => ({
        modelName: 'PixVerse V7',
        salePrice: '',
        originalPrice: '',
        unit: '',
        autoPrice: false,
        priceOption: '',
        icon: '',
        ...deal,
      })),
    }
  }

  it('names the model once and moves each option from the unit into its tile', () => {
    const single = getPromoSingleModel(
      dealsCard([
        { salePrice: '¥0.21', unit: '/second · 720p', priceOption: '720p' },
        { salePrice: '¥0.16', unit: '/second · 480p', icon: 'PixVerse' },
      ])
    )

    expect(single).toEqual({
      modelName: 'PixVerse V7',
      icon: 'PixVerse',
      tiles: [
        {
          label: '720p',
          salePrice: '¥0.21',
          originalPrice: '',
          unit: '/second',
          lowest: false,
        },
        {
          label: '480p',
          salePrice: '¥0.16',
          originalPrice: '',
          unit: '/second',
          lowest: true,
        },
      ],
    })
  })

  it('marks no tile as lowest when the options cost the same', () => {
    const single = getPromoSingleModel(
      dealsCard([{ salePrice: '¥0.20' }, { salePrice: '¥0.20' }])
    )

    expect(single?.tiles.map((tile) => tile.lowest)).toEqual([false, false])
  })

  it('keeps the list layout for a single deal or deals of different models', () => {
    expect(getPromoSingleModel(dealsCard([{}]))).toBeNull()
    expect(
      getPromoSingleModel(dealsCard([{}, { modelName: 'Wan 3.0' }]))
    ).toBeNull()
  })

  it('names each of several models once with its options beside it', () => {
    const groups = getPromoModelGroups(
      dealsCard([
        { modelName: 'seedance-2.6', salePrice: '¥0.55', priceOption: '720p' },
        { modelName: 'seedance-2.6', salePrice: '¥1.35', priceOption: '1080p' },
        { modelName: 'flash', salePrice: '¥0.10', priceOption: '720p' },
        { modelName: 'flash', salePrice: '¥0.39', priceOption: '1080p' },
      ])
    )

    expect(
      groups?.map((group) => ({
        model: group.modelName,
        options: group.tiles.map((tile) => tile.label),
        lowest: group.tiles.map((tile) => tile.lowest),
      }))
    ).toEqual([
      {
        model: 'seedance-2.6',
        options: ['720p', '1080p'],
        lowest: [true, false],
      },
      { model: 'flash', options: ['720p', '1080p'], lowest: [true, false] },
    ])
  })

  it('leaves deals of all-different models ungrouped', () => {
    expect(
      getPromoModelGroups(dealsCard([{}, { modelName: 'Wan 3.0' }]))
    ).toBeNull()
  })
})

describe('promo description size', () => {
  it('uses large type for a few short lines', () => {
    expect(
      getPromoDescriptionSize(
        '✅ 储值到帐后立即生效，不用申请\n✅ 优惠适用于全部模型和分组\n✅ 储值金额全额到账，可随时使用'
      )
    ).toBe('large')
  })

  it('steps down to medium for a paragraph', () => {
    expect(getPromoDescriptionSize('赠送额度'.repeat(25))).toBe('medium')
  })

  it('keeps long copy small so it fits the card', () => {
    expect(getPromoDescriptionSize('赠送额度'.repeat(40))).toBe('small')
  })

  it('counts Latin letters narrower than CJK characters', () => {
    expect(getPromoDescriptionSize('a'.repeat(120))).toBe('large')
    expect(getPromoDescriptionSize('赠'.repeat(120))).toBe('medium')
  })
})

describe('promo card cover', () => {
  const covers = new Map([['seedance-2.6', '/pricing-covers/seedance-2-6.svg']])

  it('uses the cover of the first deal model that has one', () => {
    const card: PromoCard = {
      ...emptyPromoCard('list'),
      deals: [
        { ...emptyPromoCard('list').deals[0], modelName: 'no-cover-model' },
        { ...emptyPromoCard('list').deals[0], modelName: 'seedance-2.6' },
      ],
    }
    expect(getPromoCardCover(card, covers)).toBe(
      '/pricing-covers/seedance-2-6.svg'
    )
  })

  it('gives a model card without a cover and a VIP card none', () => {
    expect(getPromoCardCover(modelCard(), covers)).toBeUndefined()
    expect(getPromoCardCover(emptyPromoCard('vip'), covers)).toBeUndefined()
  })
})

describe('promo popup pages', () => {
  it.each(['/', '/pricing', '/video-api/seedance', '/dashboard'])(
    'may open on %s',
    (pathname) => {
      expect(isPromoPopupPage(pathname)).toBe(true)
    }
  )

  it.each(['/sign-in', '/sign-up', '/oauth/github', '/system-settings/site'])(
    'waits on %s',
    (pathname) => {
      expect(isPromoPopupPage(pathname)).toBe(false)
    }
  )
})

describe('video cards promotion card', () => {
  it('names each model series once, the one with the most models first', () => {
    expect(
      getPromoCardSeries([
        { label: 'Kling 4.5', icon: 'Kling.Color' },
        { label: 'Seedance 2.6', icon: 'Doubao.Color' },
        { label: 'HappyWan Prime' },
        { label: 'Seedance 2.6 Flash', icon: 'Doubao.Color' },
      ])
    ).toEqual([
      { name: 'Seedance', icon: 'Doubao.Color', count: 2 },
      { name: 'Kling', icon: 'Kling.Color', count: 1 },
      { name: 'HappyWan', icon: undefined, count: 1 },
    ])
  })

  it('takes the price of a card from the pack where it is cheapest', () => {
    const pack = (cards: number, quota: number) => ({
      cards,
      quota,
      price_cny: 0,
      price_usd: 0,
    })
    expect(getLowestCardQuota([pack(19, 1900), pack(200, 10000)])).toBe(50)
    expect(getLowestCardQuota([pack(19, 0)])).toBeNull()
    expect(getLowestCardQuota([])).toBeNull()
  })
})
