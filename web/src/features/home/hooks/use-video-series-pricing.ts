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
import { useVipUpsellRate } from '@/features/membership/hooks/use-vip-upsell-rate'
import { QUOTA_TYPE_VALUES } from '@/features/pricing/constants'
import { usePricingData } from '@/features/pricing/hooks/use-pricing-data'
import { formatTaskUsageUnitPrice } from '@/features/pricing/lib/dynamic-price'
import {
  getDisplayGroupRatio,
  isImagePricingModel,
  modelDisplayName,
} from '@/features/pricing/lib/model-helpers'
import {
  getModelDurationRange,
  getImageStartingPricing,
  getOfficialImagePricing,
  getOfficialVideoPricing,
  getPerVideoPricing,
  getTokenVideoPricing,
  getVideoPricing,
  imagePriceFractionDigits,
  VIDEO_PRICE_FRACTION_DIGITS,
} from '@/features/pricing/lib/video-pricing'
import type { PricingCategory } from '@/features/pricing/types'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { getPriceDiscount, type PriceDiscount } from '../lib/video-home'

export type SeriesPriceRow = {
  /** Resolution of a per-second row; the model name of a per-image row. */
  option: string
  /**
   * Formatted lowest price per second, per video for the per-video row, or
   * per image for an image series.
   */
  price: string
  /** Model that offers the price. */
  modelName: string
  /** The name visitors see for that model. */
  displayName: string
  /** Icon of that model, when it has one. */
  icon?: string
  /**
   * Price of ten seconds of video; null for a per-video or per-image price
   * and for a model that cannot make a 10-second clip.
   */
  tenSecondPrice: string | null
  /** Resolutions of a per-image model, in the order its schema lists them. */
  resolutions: string[]
  /** The price is converted from video tokens, so it is an estimate. */
  approximate: boolean
  /**
   * Admin-configured official price per second for this resolution, from
   * any model of the category; null when none is configured.
   */
  officialPrice: string | null
  /** Discount of the price against the official price, if any. */
  discount: PriceDiscount | null
  /**
   * The same price at the VIP rate, for a viewer who is not VIP yet; null for
   * VIP members, whose price already is the VIP one, or while VIP is off.
   */
  vipPrice: string | null
}

export type VideoSeriesPricing = {
  /** Name of the model square category the prices come from. */
  name: string
  /**
   * What the rows price: generated seconds for a video series, or generated
   * images for an image series, whose rows are its models in category order.
   */
  unit: 'second' | 'image'
  /**
   * Sibling categories named after this one (for example "Mini" and "fast"
   * for Seedance 2.0 Mini and Seedance 2.0 fast); listed, never priced.
   */
  variants: string[]
  isNew: boolean
  /** Icon of the first model in the series that has one. */
  icon?: string
  /** The models the viewer can buy, in category order. */
  modelNames: string[]
  /**
   * Lowest price for each resolution, in resolution order: per second, or
   * per video for a series billed only per video.
   */
  rows: SeriesPriceRow[]
  /** Cheapest of the rows, for the card headline. */
  lowest: SeriesPriceRow | null
  /** Cheapest option among models billed per video. */
  perVideo: SeriesPriceRow | null
  /** The models billed per video, in category order. */
  perVideoModels: Pick<SeriesPriceRow, 'displayName' | 'icon'>[]
  /**
   * No model of the series is billed per second, so the per-video price is
   * the headline and the rows list per-video prices.
   */
  billedPerVideo: boolean
  durationRange?: readonly [number, number]
  aspectRatioCount: number
}

type PriceCandidate = Pick<
  SeriesPriceRow,
  'option' | 'price' | 'modelName' | 'approximate'
> & {
  value: number
  /** The model makes 10-second clips. */
  tenSeconds?: boolean
  /** Official price of the quoted option of a per-image model. */
  official?: number
  resolutions?: string[]
  /** Decimals of an image price, as the model square shows it. */
  fractionDigits?: number
  /**
   * Longest video of a per-video price, which turns the per-second official
   * price into a per-video one.
   */
  seconds?: number
}

/** Sort key of a lowercase resolution option: 480p < 768p < 1080p < 2k < 4k. */
export function resolutionRank(option: string): number {
  const kilo = /^(\d+(?:\.\d+)?)k$/.exec(option)
  if (kilo) return Number(kilo[1]) * 1000
  const lines = /^(\d+)p$/.exec(option)
  if (lines) return Number(lines[1])
  return Number.POSITIVE_INFINITY
}

/**
 * The category a variant category is named after: "Seedance 2.0 fast" and
 * "Seedance 2.0 Mini" both belong to "Seedance 2.0". An empty category is
 * nobody's parent, so its variants still get cards of their own.
 */
function findParentCategory(
  category: PricingCategory,
  categories: PricingCategory[]
): PricingCategory | undefined {
  const name = category.name.toLowerCase()
  let parent: PricingCategory | undefined
  for (const other of categories) {
    const prefix = other.name.toLowerCase()
    const isNamedAfter =
      other.models.length > 0 &&
      name.length > prefix.length &&
      name.startsWith(prefix) &&
      /[\s-]/.test(name[prefix.length])
    // The longest matching name is the closest parent.
    if (isNamedAfter && (!parent || prefix.length > parent.name.length)) {
      parent = other
    }
  }
  return parent
}

/**
 * A lower price wins, except that an exact price keeps its place against an
 * estimate that displays the same, so token-billed models only show when
 * they are visibly cheaper.
 */
function isBetterPrice(
  candidate: PriceCandidate,
  best: PriceCandidate | undefined
): boolean {
  if (!best) return true
  if (candidate.price === best.price) {
    return best.approximate && !candidate.approximate
  }
  return candidate.value < best.value
}

/**
 * Live lowest prices of every video and image model category in the model
 * square, in
 * the category order the admin set. Each card prices only the models of its
 * own category; variant categories named after it (Seedance 2.0 fast, Seedance
 * 2.0 Mini) are listed by name but never set its price.
 * An image category lists each per-image model with its price. Categories
 * with no priced model the viewer can buy are left out.
 */
export function useVideoSeriesPricing(): VideoSeriesPricing[] {
  const pricing = usePricingData()
  const vipRate = useVipUpsellRate()
  // Prices are formatted in the site currency; re-render when it changes.
  useSystemConfigStore((state) => state.config.currency)

  const formatPrice = (
    value: number,
    fractionDigits = VIDEO_PRICE_FRACTION_DIGITS
  ) =>
    formatTaskUsageUnitPrice(value, {
      tokenUnit: 'M',
      showRechargePrice: false,
      priceRate: pricing.priceRate,
      usdExchangeRate: pricing.usdExchangeRate,
      fractionDigits,
    })

  const categories = pricing.categories
  return categories.flatMap((series): VideoSeriesPricing[] => {
    if (findParentCategory(series, categories)) return []
    const modelNames = new Set(series.models)
    // An unavailable model can't be bought, so it never sets a series price.
    const models = pricing.models.filter(
      (model) => modelNames.has(model.model_name) && !model.unavailable
    )
    const variants = categories.flatMap((category) =>
      category.models.length > 0 &&
      findParentCategory(category, categories) === series
        ? [category.name.slice(series.name.length).replace(/^[\s-]+/, '')]
        : []
    )
    const isNew = Object.values(series.badges ?? {}).some((badges) =>
      badges.includes('new')
    )
    const ordered = [...models].sort(
      (a, b) =>
        series.models.indexOf(a.model_name) -
        series.models.indexOf(b.model_name)
    )
    const common = {
      name: series.name,
      variants,
      isNew,
      icon: ordered.find((model) => model.icon)?.icon,
      modelNames: ordered.map((model) => model.model_name),
    }

    const modelsByName = new Map(
      ordered.map((model) => [model.model_name, model])
    )
    const modelInfo = (name: string) => {
      const model = modelsByName.get(name)
      return {
        displayName: model ? modelDisplayName(model) : name,
        icon: model?.icon,
      }
    }

    const imageRows: PriceCandidate[] = []
    for (const model of models) {
      if (!isImagePricingModel(model)) continue
      // A fixed price per request, or the cheapest option of a model priced
      // per image by its billing expression.
      let base: number | undefined
      let official: number | undefined
      let resolutions: string[] = []
      if (model.quota_type === QUOTA_TYPE_VALUES.REQUEST) {
        base = model.model_price
      } else {
        const starting = getImageStartingPricing(model)
        const rows = starting?.rows ?? []
        if (rows.length > 0) {
          const cheapest = rows.reduce((low, row) =>
            row.price < low.price ? row : low
          )
          base = cheapest.price
          official = getOfficialImagePricing(model)?.rows.find(
            (row) => row.option === cheapest.option
          )?.price
        }
        if (starting?.optionField === 'resolution') {
          // An option that is not a size, such as GPT Image's "web", is left out.
          resolutions = rows.flatMap((row) =>
            row.option && /^\d/.test(row.option) ? [row.option] : []
          )
        }
      }
      if (!(base && base > 0)) continue
      const value = base * getDisplayGroupRatio(model)
      const digits = imagePriceFractionDigits(model)
      imageRows.push({
        option: model.model_name,
        price: formatPrice(value, digits),
        modelName: model.model_name,
        approximate: false,
        value,
        fractionDigits: digits,
        official,
        resolutions,
      })
    }
    // Image rows list models in the order the admin set for the category.
    imageRows.sort(
      (a, b) =>
        series.models.indexOf(a.modelName) - series.models.indexOf(b.modelName)
    )

    const bestByOption = new Map<string, PriceCandidate>()
    // Official per-second price of each option, by model.
    const officialsByOption = new Map<string, Map<string, number>>()
    let perVideo: PriceCandidate | undefined
    // Cheapest per-video price of each option, used for the rows only when no
    // model of the series is billed per second.
    const perVideoByOption = new Map<string, PriceCandidate>()
    let minDuration = Infinity
    let maxDuration = 0
    const aspectRatios = new Set<string>()
    const perVideoModels = ordered
      .filter((model) => getPerVideoPricing(model)?.rows.length)
      .map((model) => modelInfo(model.model_name))
    for (const model of models) {
      const ratio = getDisplayGroupRatio(model)
      const exact = getVideoPricing(model)
      const secondPricing = exact ?? getTokenVideoPricing(model)
      const range = getModelDurationRange(model)
      for (const row of secondPricing?.rows ?? []) {
        // Plugins spell options differently (768p, 768P); one row per option.
        const option = row.option.toLowerCase()
        const value = row.secondPrice * ratio
        const candidate: PriceCandidate = {
          option,
          price: formatPrice(value),
          modelName: model.model_name,
          approximate: !exact,
          value,
          tenSeconds: !range || (range[0] <= 10 && range[1] >= 10),
        }
        if (isBetterPrice(candidate, bestByOption.get(option))) {
          bestByOption.set(option, candidate)
        }
      }
      for (const row of getPerVideoPricing(model)?.rows ?? []) {
        const value = (row.videoPrice ?? 0) * ratio
        const candidate: PriceCandidate = {
          option: row.option.toLowerCase(),
          price: formatPrice(value),
          modelName: model.model_name,
          approximate: false,
          value,
        }
        if (isBetterPrice(candidate, perVideo)) perVideo = candidate
        const optionCandidate = {
          ...candidate,
          seconds: range?.[1],
        }
        if (
          isBetterPrice(optionCandidate, perVideoByOption.get(candidate.option))
        ) {
          perVideoByOption.set(candidate.option, optionCandidate)
        }
      }
      // The official price is display-only, so group ratios never apply.
      for (const row of getOfficialVideoPricing(model)?.rows ?? []) {
        if (!(row.secondPrice > 0)) continue
        const option = row.option.toLowerCase()
        const officials = officialsByOption.get(option) ?? new Map()
        officials.set(model.model_name, row.secondPrice)
        officialsByOption.set(option, officials)
      }
      if (range) {
        minDuration = Math.min(minDuration, range[0])
        maxDuration = Math.max(maxDuration, range[1])
      }
      for (const aspectRatio of model.model_limits?.ratios ?? []) {
        aspectRatios.add(aspectRatio)
      }
    }
    if (bestByOption.size === 0 && !perVideo) {
      if (imageRows.length === 0) return []
      const cheapest = imageRows.reduce((low, row) =>
        row.value < low.value ? row : low
      )
      const toImageRow = (candidate: PriceCandidate): SeriesPriceRow => ({
        option: candidate.option,
        price: candidate.price,
        modelName: candidate.modelName,
        approximate: false,
        ...modelInfo(candidate.modelName),
        tenSecondPrice: null,
        resolutions: candidate.resolutions ?? [],
        officialPrice: candidate.official
          ? formatPrice(candidate.official, candidate.fractionDigits)
          : null,
        discount: candidate.official
          ? getPriceDiscount(candidate.value / candidate.official)
          : null,
        vipPrice: vipRate
          ? formatPrice(candidate.value * vipRate, candidate.fractionDigits)
          : null,
      })
      return [
        {
          ...common,
          unit: 'image',
          rows: imageRows.map(toImageRow),
          lowest: toImageRow(cheapest),
          perVideo: null,
          perVideoModels: [],
          billedPerVideo: false,
          aspectRatioCount: 0,
        },
      ]
    }

    const billedPerVideo = bestByOption.size === 0
    const toRow = (candidate: PriceCandidate): SeriesPriceRow => {
      // The price's own model sets the official price, so the discount never
      // depends on the order models arrive in; another model's price is used
      // only when it has none, and then the lowest, to never overstate it.
      const officials = officialsByOption.get(candidate.option)
      let official =
        officials?.get(candidate.modelName) ??
        (officials ? Math.min(...officials.values()) : undefined)
      if (official && billedPerVideo) {
        official = candidate.seconds ? official * candidate.seconds : undefined
      }
      return {
        option: candidate.option,
        price: candidate.price,
        modelName: candidate.modelName,
        approximate: candidate.approximate,
        ...modelInfo(candidate.modelName),
        tenSecondPrice: candidate.tenSeconds
          ? formatPrice(candidate.value * 10)
          : null,
        resolutions: [],
        officialPrice: official ? formatPrice(official) : null,
        discount: official
          ? getPriceDiscount(candidate.value / official)
          : null,
        vipPrice: vipRate ? formatPrice(candidate.value * vipRate) : null,
      }
    }

    const optionRows = billedPerVideo ? perVideoByOption : bestByOption
    const ranked = [...optionRows.values()].sort(
      (a, b) => resolutionRank(a.option) - resolutionRank(b.option)
    )
    const lowest = ranked.reduce<PriceCandidate | undefined>(
      (low, row) => (!low || row.value < low.value ? row : low),
      undefined
    )
    return [
      {
        ...common,
        unit: 'second',
        rows: ranked.map(toRow),
        lowest: lowest ? toRow(lowest) : null,
        perVideo: perVideo
          ? { ...toRow(perVideo), officialPrice: null, discount: null }
          : null,
        perVideoModels,
        billedPerVideo,
        durationRange:
          maxDuration > 0 ? ([minDuration, maxDuration] as const) : undefined,
        aspectRatioCount: aspectRatios.size,
      },
    ]
  })
}
