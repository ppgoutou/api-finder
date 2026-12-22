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
import type { ModelPricingEntry } from '@/features/model-pricing/api'
import type { PricingCategory } from '@/features/pricing/types'

import type { OnboardingMarkup, UpstreamModelLine } from '../types'
import {
  entryMarkupRows,
  officialSecondPrice,
  onboardingOfficialPricing,
  tierLineCosts,
  type MarkupRow,
} from './onboarding-markup'

/**
 * The columns of a price row on wide screens, shared with the list's header
 * so the two line up: arrow, model, supply price, final price, margin, share
 * of the official price and supplier lines.
 */
export const PRICE_ROW_GRID =
  'xl:grid xl:grid-cols-[1rem_minmax(10rem,2.2fr)_minmax(8.5rem,1.4fr)_minmax(11rem,1.7fr)_minmax(7.5rem,1.2fr)_minmax(5rem,1fr)_minmax(9rem,1.8fr)] gap-x-4 xl:gap-x-3 2xl:gap-x-5'

export type PriceRange = { min: number; max: number }

export type PriceRowSummary = {
  unit: MarkupRow['unit']
  /** Supply price of the price basis, in USD per unit. */
  supply: PriceRange
  /** What the shown group pays, in USD per unit. */
  final: PriceRange
  /** Gross margin in percent across tiers and serving supplier lines. */
  margin?: PriceRange
  /** Final price as a percentage of the official price, where one compares. */
  official?: PriceRange
}

function rangeOf(values: number[]): PriceRange | undefined {
  if (values.length === 0) return undefined
  return { min: Math.min(...values), max: Math.max(...values) }
}

/**
 * The saved prices of a model priced by supplier tiers, summed up over its
 * tiers for the closed row. Undefined for a model priced another way.
 */
export function priceRowSummary(
  entry: ModelPricingEntry,
  markup: OnboardingMarkup | undefined,
  lines: UpstreamModelLine[],
  priceFactor: number,
  groupRatio: number,
  categories: PricingCategory[]
): PriceRowSummary | undefined {
  const rows = entryMarkupRows(entry, markup)
  if (rows.length === 0) return undefined
  const costs = tierLineCosts(entry, markup, lines, priceFactor)
  const official = onboardingOfficialPricing(
    entry.model_name,
    entry.configured['billing_setting.official_price_expr'],
    entry.usage_schema,
    entry.usage_examples ?? entry.plugin_variants?.[0]?.usage_examples,
    categories
  )
  const finals: number[] = []
  const margins: number[] = []
  const shares: number[] = []
  for (const row of rows) {
    const adjustment = row.source
      ? markup?.tiers?.[row.tier]?.per_second
      : markup?.per_request
    const final =
      ((row.supply * priceFactor + (adjustment ?? 0)) * groupRatio) /
      priceFactor
    finals.push(final)
    if (final <= 0) continue
    const tierCosts = costs.get(row.tier)?.map((line) => line.cost) ?? [
      row.supply,
    ]
    for (const cost of tierCosts) margins.push(((final - cost) / final) * 100)
    const officialPrice = officialSecondPrice(row, official)
    if (officialPrice) shares.push((final / officialPrice) * 100)
  }
  const supplies = rows.map((row) => row.supply)
  return {
    unit: rows[0].unit,
    supply: { min: Math.min(...supplies), max: Math.max(...supplies) },
    final: { min: Math.min(...finals), max: Math.max(...finals) },
    margin: rangeOf(margins),
    official: rangeOf(shares),
  }
}
