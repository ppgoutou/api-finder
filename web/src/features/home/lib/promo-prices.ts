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
import type { TFunction } from 'i18next'

import {
  formatTaskUsageUnitPrice,
  getDynamicPricingTiers,
} from '@/features/pricing/lib/dynamic-price'
import { getDisplayGroupRatio } from '@/features/pricing/lib/model-helpers'
import { formatPrice, formatRequestPrice } from '@/features/pricing/lib/price'
import {
  getOfficialVideoPricing,
  getPerVideoPricing,
  getTokenVideoPricing,
  getVideoPricing,
} from '@/features/pricing/lib/video-pricing'
import {
  getCardVipRatios,
  VIP_VIDEO_PRICE_FRACTION_DIGITS,
  type VipPriceContext,
} from '@/features/pricing/lib/vip-price'
import type { PricingModel } from '@/features/pricing/types'

import {
  type PromoCard,
  type PromoPriceLine,
  readPromoAmount,
  readPromoCurrencyMark,
} from './promo-popup'

export type PromoModelPrice = {
  /** Shown in the price picker, such as `720p`. */
  option: string
  salePrice: string
  originalPrice: string
  unit: string
}

type PriceContext = {
  priceRate: number
  usdExchangeRate: number
  t: TFunction
  /** VIP pricing; with it, models that have a VIP price show that price. */
  vip?: VipPriceContext
}

/**
 * What the model sells for, one row per price option. Sale prices always
 * include the group ratio, so the base price never reaches a card; with VIP
 * pricing given, a model sold to VIP shows its VIP price to every visitor.
 * The original price is the published official price and is empty without
 * one. Prices keep as many decimals as the VIP prices on the model cards, so
 * the popup and the cards never quote different amounts.
 */
export function getPromoModelPrices(
  model: PricingModel,
  context: PriceContext
): PromoModelPrice[] {
  const t = context.t
  const ratio =
    getCardVipRatios(model, undefined, context.vip)?.vipRatio ??
    getDisplayGroupRatio(model)
  const format = (value: number) =>
    formatTaskUsageUnitPrice(value, {
      tokenUnit: 'M',
      showRechargePrice: false,
      priceRate: context.priceRate,
      usdExchangeRate: context.usdExchangeRate,
      fractionDigits: VIP_VIDEO_PRICE_FRACTION_DIGITS,
    })

  const perSecond = getVideoPricing(model) ?? getTokenVideoPricing(model)
  if (perSecond) {
    const official = getOfficialVideoPricing(model)?.rows ?? []
    return perSecond.rows.map((row) => {
      const officialPrice = official.find(
        (item) => item.option === row.option
      )?.secondPrice
      return {
        option: row.option,
        salePrice: format(row.secondPrice * ratio),
        originalPrice: officialPrice ? format(officialPrice) : '',
        unit: `${t('/second')} · ${row.option}`,
      }
    })
  }

  const perVideo = getPerVideoPricing(model)
  if (perVideo) {
    return perVideo.rows.map((row) => ({
      option: row.option,
      salePrice: format((row.videoPrice ?? 0) * ratio),
      originalPrice: '',
      unit: `${t('/video')} · ${row.option}`,
    }))
  }

  const fixedTiers = getDynamicPricingTiers(model).flatMap((tier) =>
    'fixedPrice' in tier && typeof tier.fixedPrice === 'number' ? [tier] : []
  )
  if (fixedTiers.length > 0) {
    return fixedTiers.map((tier) => ({
      option: tier.label,
      salePrice: format((tier.fixedPrice ?? 0) * ratio),
      originalPrice: '',
      unit: tier.imageCount ? t('/image') : t('/request'),
    }))
  }
  if (model.billing_mode === 'tiered_expr') return []

  if (model.quota_type === 1) {
    const price = formatRequestPrice(
      model,
      false,
      context.priceRate,
      context.usdExchangeRate
    )
    return [
      { option: '', salePrice: price, originalPrice: '', unit: t('/request') },
    ]
  }
  const price = formatPrice(
    model,
    'input',
    'M',
    false,
    context.priceRate,
    context.usdExchangeRate
  )
  return [
    { option: '', salePrice: price, originalPrice: '', unit: t('/1M tokens') },
  ]
}

const CNY_MARKS = new Set(['¥', '￥'])

/**
 * An original price the admin typed in yuan or dollars, restated in the
 * currency the sale price is shown in so the two can be compared. Text in
 * any other form is kept as typed.
 */
function restateOriginalPrice(text: string, context: PriceContext): string {
  const amount = readPromoAmount(text)
  if (amount === null) return text
  const mark = readPromoCurrencyMark(text)
  let amountUSD: number
  if (CNY_MARKS.has(mark)) {
    if (!(context.usdExchangeRate > 0)) return text
    amountUSD = amount / context.usdExchangeRate
  } else if (mark === '$') {
    amountUSD = amount
  } else {
    return text
  }
  return formatTaskUsageUnitPrice(amountUSD, {
    tokenUnit: 'M',
    showRechargePrice: false,
    priceRate: context.priceRate,
    usdExchangeRate: context.usdExchangeRate,
    fractionDigits: VIP_VIDEO_PRICE_FRACTION_DIGITS,
  })
}

/** A followed line at the model's current price; stored text when it can't be read. */
function withLivePrice<T extends PromoPriceLine>(
  line: T,
  models: PricingModel[],
  context: PriceContext
): T {
  if (!line.autoPrice) return line
  const model = models.find((item) => item.model_name === line.modelName)
  if (!model) return line
  const price = getPromoModelPrices(model, context).find(
    (item) => item.option === line.priceOption
  )
  if (!price) return line
  return {
    ...line,
    salePrice: price.salePrice,
    originalPrice:
      price.originalPrice || restateOriginalPrice(line.originalPrice, context),
    unit: price.unit,
  }
}

export function promoCardsFollowPrices(cards: PromoCard[]): boolean {
  return cards.some(
    (card) => card.autoPrice || card.deals.some((deal) => deal.autoPrice)
  )
}

/** The cards as visitors see them, with followed lines at current prices. */
export function applyLivePromoPrices(
  cards: PromoCard[],
  models: PricingModel[],
  context: PriceContext
): PromoCard[] {
  return cards.map((card) => ({
    ...withLivePrice(card, models, context),
    deals: card.deals.map((deal) => withLivePrice(deal, models, context)),
  }))
}
