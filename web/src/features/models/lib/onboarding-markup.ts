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
import type { ParsedTaskTier } from '@/features/pricing/lib/billing-expr'
import { getTaskPricingDisplayTiers } from '@/features/pricing/lib/task-matrix-display'
import { taskTierConditions } from '@/features/pricing/lib/task-price-display'
import {
  getOfficialVideoPricing,
  IMAGE_COUNT_FIELD,
  VIDEO_TOKENS_PER_SECOND,
  videoTokensPerSecond,
  type VideoPricing,
} from '@/features/pricing/lib/video-pricing'
import type {
  BillingUsageExample,
  BillingUsageSchema,
  PricingCategory,
  PricingModel,
} from '@/features/pricing/types'

import type {
  OnboardingMarkup,
  PartnerPrice,
  TierMarkup,
  UpstreamApplyMarkup,
  UpstreamModelLine,
} from '../types'
import { undeclaredUsageKeys } from './onboarding'

/**
 * Joins the usage fields of a row whose fields share one unit price; the
 * server raises each of them by the markup.
 */
const SHARED_FIELD_SEPARATOR = '+'

/** The usage field of a task plugin that prices each generated video. */
const VIDEO_COUNT_FIELD = 'videos'

/**
 * One price tier of a model, in USD per second of video, per generated image
 * or per generated video, or the fixed price of a model, in USD per request
 * (per image).
 */
export type MarkupRow = {
  /** The tier name in the expression, which keys its markup. */
  tier: string
  /** Absent for a fixed price. */
  source?: ParsedTaskTier
  /** What the prices of the row are per. */
  unit: 'second' | 'image' | 'video'
  /** The usage field, or several joined by "+" when they share the price. */
  field: string
  /** Set for a token-priced tier; its per-second prices assume this rate. */
  tokensPerSecond?: number
  /** Supplier price per unit, before the group ratio. */
  supply: number
  /**
   * A reference-video token tier: its tokens cover the reference video as
   * well as the output, so its per-second price applies to both.
   */
  reference: boolean
}

/**
 * The rows of an expression that a markup can raise: each tier prices exactly
 * one usage field, in seconds, in tokens at a known resolution, in generated
 * images, or in generated videos (a flat price per video). Other expressions,
 * and expressions that mix these units, return no rows.
 */
export function markupRows(
  expression: string | undefined,
  schema: BillingUsageSchema | undefined,
  examples: BillingUsageExample[] | undefined
): MarkupRow[] {
  if (!expression || !schema) return []
  const rows: MarkupRow[] = []
  const seen = new Set<string>()
  for (const tier of getTaskPricingDisplayTiers(expression, schema)) {
    const fields = Object.keys(tier.unitPrices)
    const price = tier.unitPrices[fields[0]]
    // Several kinds of seconds may share one price, such as output and
    // reference video seconds in (u("seconds") + u("input_video_seconds")) *
    // price; their markup then raises them all, so the row names every one.
    const sharedSeconds = fields.every(
      (name) =>
        schema[name]?.unit === 'second' && tier.unitPrices[name] === price
    )
    if (
      tier.constant !== 0 ||
      fields.length === 0 ||
      (fields.length > 1 && !sharedSeconds) ||
      seen.has(tier.label)
    ) {
      return []
    }
    seen.add(tier.label)
    const field = fields[0]
    const unit = schema[field]?.unit
    if (unit === 'second') {
      rows.push({
        tier: tier.label,
        source: tier,
        unit: 'second',
        field: fields.join(SHARED_FIELD_SEPARATOR),
        supply: price,
        reference: false,
      })
      continue
    }
    if (unit === 'count' && field === VIDEO_COUNT_FIELD) {
      rows.push({
        tier: tier.label,
        source: tier,
        unit: 'video',
        field,
        supply: price,
        reference: false,
      })
      continue
    }
    if (unit === 'count' && field === IMAGE_COUNT_FIELD) {
      rows.push({
        tier: tier.label,
        source: tier,
        unit: 'image',
        field,
        supply: price,
        reference: false,
      })
      continue
    }
    const resolution = tier.conditions.find(
      (condition) => VIDEO_TOKENS_PER_SECOND[condition.value]
    )
    if (unit !== 'token' || !resolution) return []
    const tokensPerSecond = videoTokensPerSecond(
      { billing_usage_examples: examples },
      resolution.field,
      resolution.value
    )
    if (!tokensPerSecond) return []
    rows.push({
      tier: tier.label,
      source: tier,
      unit: 'second',
      field,
      tokensPerSecond,
      supply: (price * tokensPerSecond) / 1_000_000,
      reference: referenceTier(tier),
    })
  }
  return rows.every((row) => row.unit === rows[0].unit) ? rows : []
}

/**
 * What a row applies to: its tier's conditions, else its tier name. The only
 * row of a price per image or per video applies to every image or video.
 */
export function markupRowCondition(
  row: MarkupRow,
  onlyRow: boolean,
  schema: BillingUsageSchema | undefined,
  language: string,
  t: (key: string) => string
): string {
  const conditions = row.source
    ? taskTierConditions(row.source, schema, language, t)
    : ''
  if (conditions) return conditions
  if (onlyRow && row.unit === 'image') return t('Per image')
  if (onlyRow && row.unit === 'video') return t('Per video')
  return row.tier
}

/** The row key of a fixed price. */
export const FIXED_PRICE_ROW = 'fixed'

/**
 * The single row of a model charged a fixed price per request (per image):
 * the stored supplier price of a marked-up model, else its configured
 * ModelPrice. Expression prices return no row.
 */
export function fixedPriceRows(
  configured: Record<string, unknown>,
  basePrice: number | undefined
): MarkupRow[] {
  let supply = basePrice
  if (!supply && configured['billing_setting.billing_mode'] !== 'tiered_expr') {
    const price = configured.ModelPrice
    supply = typeof price === 'number' ? price : undefined
  }
  if (!supply || !Number.isFinite(supply) || supply <= 0) return []
  return [
    {
      tier: FIXED_PRICE_ROW,
      unit: 'image',
      field: '',
      supply,
      reference: false,
    },
  ]
}

/**
 * The rows a markup can raise on a priced model: the tiers of its supplier
 * expression (the stored base of a marked-up model, else its configured
 * expression), else its fixed price. Empty when neither applies.
 */
export function entryMarkupRows(
  entry: ModelPricingEntry,
  markup: OnboardingMarkup | undefined
): MarkupRow[] {
  const configured = entry.configured['billing_setting.billing_expr']
  const baseExpr =
    markup?.base_expr ??
    (typeof configured === 'string' ? configured : undefined)
  const examples =
    entry.usage_examples ?? entry.plugin_variants?.[0]?.usage_examples
  const tiers = markupRows(baseExpr, entry.usage_schema, examples)
  if (tiers.length > 0) return tiers
  return fixedPriceRows(entry.configured, markup?.base_price)
}

/** The numeric group ratios of the GroupRatio option, keyed by group. */
export function parseGroupRatios(
  value: string | undefined
): Record<string, number> {
  try {
    const parsed: unknown = JSON.parse(value || '{}')
    if (!parsed || typeof parsed !== 'object') return {}
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, number] =>
          typeof entry[1] === 'number' && Number.isFinite(entry[1])
      )
    )
  } catch {
    return {}
  }
}

/**
 * The markups to send for the rows with a non-zero amount, in USD. A negative
 * amount is a discount.
 */
export function tierMarkups(
  rows: MarkupRow[],
  amounts: Record<string, number>
): Record<string, TierMarkup> {
  const markups: Record<string, TierMarkup> = {}
  for (const row of rows) {
    const perSecond = amounts[row.tier]
    if (!perSecond || !Number.isFinite(perSecond)) continue
    markups[row.tier] = {
      field: row.field,
      per_second: perSecond,
      ...(row.tokensPerSecond
        ? { tokens_per_second: row.tokensPerSecond }
        : {}),
    }
  }
  return markups
}

/** A batch price adjustment: a fixed amount or a percentage, up or down. */
export type BatchOperation =
  | 'add'
  | 'subtract'
  | 'add_percent'
  | 'subtract_percent'

/**
 * The per-unit adjustment a batch operation sets on a tier, rounded to 4
 * decimals. A percentage is of the tier's group-ratio price; the value and the
 * price are in the same currency.
 */
export function batchAdjustment(
  operation: BatchOperation,
  value: number,
  ratioPrice: number
): number {
  const amount = operation.endsWith('_percent')
    ? (ratioPrice * value) / 100
    : value
  const signed = operation.startsWith('subtract') ? -amount : amount
  return Number(signed.toFixed(4)) || 0
}

/**
 * The vendor's official video price of a model, in USD per second by option:
 * the model's own official expression, else its category's official table or
 * expression, as the pricing page inherits it. Null when none applies.
 */
export function onboardingOfficialPricing(
  modelName: string,
  officialExpr: unknown,
  schema: BillingUsageSchema | undefined,
  examples: BillingUsageExample[] | undefined,
  categories: PricingCategory[]
): VideoPricing | null {
  const own = typeof officialExpr === 'string' ? officialExpr.trim() : ''
  const category = own
    ? undefined
    : categories.find((item) => item.models.includes(modelName))
  // The model's table in its category wins over the category table, which
  // wins over the category expression.
  const table =
    category?.model_official_prices?.[modelName] ?? category?.official_price
  const categoryExpr = table ? undefined : category?.official_price_expr
  const model = {
    model_name: modelName,
    billing_usage_schema: schema,
    billing_usage_examples: examples,
    official_price_expr: own || categoryExpr,
    official_price: table,
  } as PricingModel
  return getOfficialVideoPricing(model)
}

/** Whether a tier prices requests that carry a reference video. */
export function referenceTier(tier: ParsedTaskTier): boolean {
  return tier.conditions.some(
    (condition) =>
      condition.field === 'video_input' &&
      condition.value !== 'none' &&
      condition.value !== 'false'
  )
}

/**
 * The official price of one row, in USD per second: the plain or
 * reference-order price of the row's option. Undefined when the official price
 * does not cover the row, or when a reference row is priced per output second
 * (see referenceTier).
 */
export function officialSecondPrice(
  row: MarkupRow,
  official: VideoPricing | null
): number | undefined {
  if (!official || !row.source) return undefined
  // Official video prices are per second; a flat price per video does not
  // compare with them.
  if (row.unit === 'video') return undefined
  const option =
    row.source.conditions.find(
      (condition) => condition.field === official.optionField
    )?.value ??
    (official.rows.length === 1 ? official.rows[0].option : undefined)
  const match = official.rows.find((item) => item.option === option)
  if (!match) return undefined
  if (!referenceTier(row.source)) {
    return match.secondPrice > 0 ? match.secondPrice : undefined
  }
  // A tier priced per second bills output seconds only, while the official
  // reference price also bills the reference video's seconds: the two do not
  // compare per second.
  if (!row.tokensPerSecond) return undefined
  if (match.referenceSecondPrice) return match.referenceSecondPrice
  if (!match.referencePricePerMillion) return undefined
  return (match.referencePricePerMillion * row.tokensPerSecond) / 1_000_000
}

/**
 * One tier before and after taking the supplier's latest price, in USD per
 * second, image or request. A side is absent when that price lacks the tier.
 */
/** Tier names that say nothing about what the tier covers. */
const PLAIN_TIER_NAMES = new Set(['base', 'default'])

/**
 * Whether two differently named tiers, each the only one of its price, are
 * the same flat price. One of the names has to be a plain one: "480p" and
 * "720p" price different things.
 */
function sameOnlyTier(before: string[], after: string[]): boolean {
  return (
    before.length === 1 &&
    after.length === 1 &&
    (PLAIN_TIER_NAMES.has(before[0]) || PLAIN_TIER_NAMES.has(after[0]))
  )
}

/** The distinct tier names of an expression, in order. */
function tierNames(expression: unknown): string[] {
  if (typeof expression !== 'string') return []
  return [
    ...new Set(
      [...expression.matchAll(/\btier\(\s*"([^"]*)"/g)].map((match) => match[1])
    ),
  ]
}

/**
 * Tiers of the saved price adjustments that the supplier's latest price does
 * not have. Applying that price with those adjustments fails, such as when a
 * model's price was set from another supplier serving it. The only tier of a
 * flat price is not missing when the latest price just names it differently.
 */
export function markupTiersMissing(
  markup: OnboardingMarkup | undefined,
  latest: Record<string, unknown>
): string[] {
  const tiers = Object.keys(markup?.tiers ?? {})
  if (tiers.length === 0) return []
  const present = tierNames(latest['billing_setting.billing_expr'])
  if (sameOnlyTier(tierNames(markup?.base_expr), present)) return []
  return tiers.filter((tier) => !present.includes(tier))
}

/**
 * The option values that stop being sold when the supplier price becomes
 * latest: values the current tiers name and the latest ones do not, in a
 * field the latest price still names another value of. A latest price with a
 * single tier leaves out every value its label does not name. The server
 * decides; this is what the admin is told before syncing.
 */
export function optionsWithdrawnBy(
  schema: BillingUsageSchema | undefined,
  currentTiers: string[],
  latest: Record<string, unknown>
): string[] {
  const expression = latest['billing_setting.billing_expr']
  if (typeof expression !== 'string') return []
  const labels = [...expression.matchAll(/\btier\(\s*"([^"]*)"/g)].map(
    (match) => match[1]
  )
  const partsOf = (tiers: string[]) =>
    new Set(tiers.flatMap((tier) => tier.split('·').map((part) => part.trim())))
  const after = partsOf(labels)
  const before = partsOf(currentTiers)
  const singlePrice = new Set(labels).size === 1
  return Object.values(schema ?? {}).flatMap((field) => {
    const values = field.enum ?? []
    if (!values.some((value) => after.has(value))) return []
    return values.filter(
      (value) => !after.has(value) && (singlePrice || before.has(value))
    )
  })
}

export type PriceComparisonRow = {
  row: MarkupRow
  currentSupply?: number
  currentFinal?: number
  latestSupply?: number
  latestFinal?: number
}

/**
 * The default-group final price of every tier of a model priced by hand as
 * multiples of its supplier's one base price, now and after every tier moves
 * by what the base moved. Such a price holds no supply price per tier.
 */
export function ratioPriceRows(
  entry: ModelPricingEntry,
  ratio: number,
  priceFactor: number
): PriceComparisonRow[] {
  const configured = entry.configured['billing_setting.billing_expr']
  const examples =
    entry.usage_examples ?? entry.plugin_variants?.[0]?.usage_examples
  return markupRows(
    typeof configured === 'string' ? configured : undefined,
    entry.usage_schema,
    examples
  ).map((row) => ({
    row,
    currentFinal: row.supply * priceFactor,
    latestFinal: row.supply * ratio * priceFactor,
  }))
}

/**
 * The supply price and the default-group final price of every tier, now and
 * with the supplier's latest price. The saved adjustments stay as they are.
 * Prices without per-second, per-image or fixed rows, or without a tier in
 * common, return none. Two flat prices compare whatever their tier is called.
 */
export function comparePriceRows(
  entry: ModelPricingEntry,
  markup: OnboardingMarkup | undefined,
  latest: Record<string, unknown>,
  priceFactor: number
): PriceComparisonRow[] {
  const examples =
    entry.usage_examples ?? entry.plugin_variants?.[0]?.usage_examples
  const rowsOf = (
    pricing: Record<string, unknown>,
    base: OnboardingMarkup | undefined
  ): MarkupRow[] => {
    const configured = pricing['billing_setting.billing_expr']
    const expression =
      base?.base_expr ??
      (typeof configured === 'string' ? configured : undefined)
    const tiers = markupRows(expression, entry.usage_schema, examples)
    return tiers.length > 0 ? tiers : fixedPriceRows(pricing, base?.base_price)
  }
  const latestRows = rowsOf(latest, undefined)
  if (latestRows.length === 0) return []
  const current = rowsOf(entry.configured, markup)
  const renamed =
    sameOnlyTier(
      current.map((row) => row.tier),
      latestRows.map((row) => row.tier)
    ) &&
    current[0].source !== undefined &&
    latestRows[0].source !== undefined &&
    current[0].unit === latestRows[0].unit
  const currentRows = new Map(
    current.map((row) => [renamed ? latestRows[0].tier : row.tier, row])
  )
  // A rewritten local price can name every tier differently: nothing lines up.
  if (
    currentRows.size > 0 &&
    !latestRows.some((row) => currentRows.has(row.tier))
  ) {
    return []
  }
  const final = (row: MarkupRow): number =>
    row.supply * priceFactor +
    ((row.source
      ? markup?.tiers?.[renamed ? current[0].tier : row.tier]?.per_second
      : markup?.per_request) ?? 0)
  const rows: PriceComparisonRow[] = latestRows.map((row) => {
    const known = currentRows.get(row.tier)
    currentRows.delete(row.tier)
    return {
      row,
      currentSupply: known?.supply,
      currentFinal: known ? final(known) : undefined,
      latestSupply: row.supply,
      latestFinal: final(row),
    }
  })
  for (const row of currentRows.values()) {
    rows.push({ row, currentSupply: row.supply, currentFinal: final(row) })
  }
  return rows
}

/**
 * The default-group final price of a row once the latest supply price is
 * applied: it moves with the supply price, or stays at the current final price
 * when the sale price is kept. A tier new to the latest price has no current
 * final price, so it keeps its saved adjustment either way.
 */
export function appliedFinalPrice(
  row: PriceComparisonRow,
  keepSalePrice: boolean
): number | undefined {
  if (row.latestSupply === undefined) return undefined
  if (keepSalePrice && row.currentFinal !== undefined) return row.currentFinal
  return row.latestFinal
}

/**
 * The adjustments that keep what customers pay while the supply price moves
 * to the latest one: each tier's current final price minus its new
 * group-ratio price. Tiers the latest price dropped are left out.
 */
export function keepSalePriceMarkup(
  rows: PriceComparisonRow[],
  priceFactor: number
): UpstreamApplyMarkup {
  const amounts: Record<string, number> = {}
  const latestRows: MarkupRow[] = []
  for (const row of rows) {
    const final = appliedFinalPrice(row, true)
    if (row.latestSupply === undefined || final === undefined) continue
    latestRows.push(row.row)
    // Drop float noise so an unchanged price sends no adjustment.
    amounts[row.row.tier] = Number(
      (final - row.latestSupply * priceFactor).toFixed(10)
    )
  }
  if (latestRows.some((row) => row.tier === FIXED_PRICE_ROW)) {
    return { per_request: amounts[FIXED_PRICE_ROW] ?? 0 }
  }
  return { tiers: tierMarkups(latestRows, amounts) }
}

/** One tier of a supplier line: its cost then and now, and the sale price. */
export type LineCostRow = {
  row: MarkupRow
  /** Cost when the line was last handled. */
  baseline?: number
  /** Cost from the latest check. */
  latest?: number
  /** What the default group pays for this tier now. */
  sale?: number
  /**
   * What the sale price is per. It differs from the cost's unit on a line
   * whose plugin converts usage, such as a supplier pricing per video under a
   * model priced per second.
   */
  saleUnit?: MarkupRow['unit']
}

/**
 * The usage fields a supplier line bills by that the model does not, when
 * the line already billed by them when last handled: its task plugin turns
 * that usage into the model's own fields, so the line has a cost of its own
 * and is not compared with the model price. Empty for other lines, including
 * a supplier that has just started billing new fields.
 */
export function convertedLineFields(
  baseline: Record<string, unknown> | undefined,
  latest: Record<string, unknown> | undefined,
  schema: BillingUsageSchema | undefined
): string[] {
  const fields = undeclaredUsageKeys(
    latest?.['billing_setting.billing_expr'],
    schema
  )
  if (fields.length === 0) return []
  const handled = undeclaredUsageKeys(
    baseline?.['billing_setting.billing_expr'],
    schema
  )
  return fields.every((field) => handled.includes(field)) ? fields : []
}

/**
 * A model's usage schema with the count fields a converted line's supplier
 * bills by, so that line's tiers read per video or per image. Undefined when
 * the line bills by anything else the schema lacks.
 */
function convertedLineSchema(
  expression: string,
  schema: BillingUsageSchema
): BillingUsageSchema | undefined {
  const fields = undeclaredUsageKeys(expression, schema)
  const counted = [VIDEO_COUNT_FIELD, IMAGE_COUNT_FIELD]
  if (
    fields.length === 0 ||
    !fields.every((field) => counted.includes(field))
  ) {
    return undefined
  }
  return {
    ...schema,
    ...Object.fromEntries(
      fields.map((field) => [field, { type: 'number', unit: 'count' } as const])
    ),
  }
}

/**
 * The shortest request, in seconds, a line priced per video earns back on a
 * model priced per second at the same tier; undefined for other rows.
 */
export function lineBreakEvenSeconds(row: LineCostRow): number | undefined {
  const cost = row.latest ?? row.baseline
  if (
    cost === undefined ||
    !row.sale ||
    row.row.unit !== 'video' ||
    row.saleUnit !== 'second'
  ) {
    return undefined
  }
  return Math.ceil(cost / row.sale)
}

/**
 * Each tier of one supplier line next to the model's sale price, so every
 * line's margin shows even when the price was built on another line. A tier
 * one side lacks stays blank there; a line with no comparable tiers returns
 * none.
 */
export function lineCostRows(
  entry: ModelPricingEntry,
  markup: OnboardingMarkup | undefined,
  line: UpstreamModelLine,
  priceFactor: number
): LineCostRow[] {
  const examples =
    entry.usage_examples ?? entry.plugin_variants?.[0]?.usage_examples
  const rowsOf = (pricing: Record<string, unknown> | undefined) => {
    if (!pricing) return []
    const value = pricing['billing_setting.billing_expr']
    const expression = typeof value === 'string' ? value : undefined
    let tiers = markupRows(expression, entry.usage_schema, examples)
    if (tiers.length === 0 && expression && entry.usage_schema) {
      const schema = convertedLineSchema(expression, entry.usage_schema)
      if (schema) tiers = markupRows(expression, schema, examples)
    }
    return tiers.length > 0 ? tiers : fixedPriceRows(pricing, undefined)
  }
  const saleRows = entryMarkupRows(entry, markup)
  const sale = new Map(
    saleRows.map((row) => [
      row.tier,
      {
        amount:
          row.supply * priceFactor +
          ((row.source
            ? markup?.tiers?.[row.tier]?.per_second
            : markup?.per_request) ?? 0),
        unit: row.unit,
      },
    ])
  )
  // A model and a line of one tier each price the same thing whatever the
  // tier is called: a supplier's flat price is named "default", while the
  // model's tier may carry its only resolution.
  const only = saleRows.length === 1 ? saleRows[0] : undefined
  const keyed = (tiers: MarkupRow[]) =>
    only && tiers.length === 1 && tiers[0].unit === only.unit
      ? [{ ...tiers[0], tier: only.tier }]
      : tiers
  const rows = new Map<string, LineCostRow>()
  for (const row of keyed(rowsOf(line.latest))) {
    rows.set(row.tier, { row, latest: row.supply })
  }
  for (const row of keyed(rowsOf(line.baseline))) {
    const known = rows.get(row.tier)
    if (known) known.baseline = row.supply
    else rows.set(row.tier, { row, baseline: row.supply })
  }
  for (const [tier, item] of rows) {
    item.sale = sale.get(tier)?.amount
    item.saleUnit = sale.get(tier)?.unit
  }
  return [...rows.values()]
}

/** What one supplier line costs for a tier. */
export type TierLineCost = {
  channelId: number
  channelName: string
  cost: number
}

/**
 * What each serving supplier line costs per tier: its latest price, else the
 * price it was last handled at. Lines that only list the model upstream or
 * left the supplier's list are skipped, since no order goes to them.
 */
export function tierLineCosts(
  entry: ModelPricingEntry,
  markup: OnboardingMarkup | undefined,
  lines: UpstreamModelLine[],
  priceFactor: number
): Map<string, TierLineCost[]> {
  const costs = new Map<string, TierLineCost[]>()
  for (const line of lines) {
    if (!line.serving || line.gone) continue
    for (const item of lineCostRows(entry, markup, line, priceFactor)) {
      const cost = item.latest ?? item.baseline
      // A cost per video does not bound a price per second.
      if (
        cost === undefined ||
        (item.saleUnit !== undefined && item.row.unit !== item.saleUnit)
      ) {
        continue
      }
      const list = costs.get(item.row.tier) ?? []
      list.push({
        channelId: line.channel_id,
        channelName: line.channel_name,
        cost,
      })
      costs.set(item.row.tier, list)
    }
  }
  return costs
}

/**
 * Which cost a target margin is reached on: the dearest line of the tier, so
 * every line earns at least that margin, or the line the price is built on.
 */
export type MarginBasis = 'floor' | 'price_basis'

/**
 * The adjustment that makes a tier's final price in the shown group earn the
 * given gross margin over the cost, rounded up to 4 decimals so the margin is
 * never short of the target. The cost and the group-ratio price are in the
 * display currency; the group scale is the shown group's ratio over the base
 * group's, as adjustments are entered for the base group.
 */
export function marginAdjustment(
  marginPercent: number,
  cost: number,
  ratioPrice: number,
  groupScale: number
): number {
  const target = cost / (1 - marginPercent / 100) / groupScale
  const steps = Number(((target - ratioPrice) * 10000).toFixed(6))
  return Math.ceil(steps) / 10000 || 0
}

export type PartnerPriceRow = {
  /** The tier of the partner's price; its supply is the price's own base. */
  row: MarkupRow
  /** What the tier costs: its supply price; absent when none is known. */
  cost?: number
  /** The site's standard price of the tier; absent when none is known. */
  standard?: number
  /** What the partner pays for the tier. */
  partner: number
  /** Whether the price is set; a model not priced yet shows its future price. */
  set: boolean
}

/**
 * The tiers of a partner's price for a model, each with its cost and the
 * site's standard price. A set price shows as set, with the admin's changes
 * added; a model not priced yet shows the price it will be set at, its supply
 * price / (1 − margin). No rows for a model with neither.
 */
export function partnerPriceRows(
  entry: ModelPricingEntry,
  supply: OnboardingMarkup | undefined,
  margin: number,
  priceFactor: number,
  price?: PartnerPrice
): PartnerPriceRow[] {
  const supplyRows = supply ? entryMarkupRows(entry, supply) : []
  const standardOf = (tier: string) => {
    const found = supplyRows.find((row) => row.tier === tier)
    if (!found || !supply) return undefined
    const added = found.source
      ? supply.tiers?.[found.tier]?.per_second
      : supply.per_request
    return found.supply * priceFactor + (added ?? 0)
  }
  if (price) {
    return entryMarkupRows(entry, { ...price, tiers: price.tiers ?? null }).map(
      (row) => ({
        row,
        cost: supplyRows.find((item) => item.tier === row.tier)?.supply,
        standard: standardOf(row.tier),
        partner:
          row.supply +
          ((row.source
            ? price.tiers?.[row.tier]?.per_second
            : price.per_request) ?? 0),
        set: true,
      })
    )
  }
  if (margin < 0 || margin >= 1) return []
  return supplyRows.map((row) => ({
    row,
    cost: row.supply,
    standard: standardOf(row.tier),
    partner: row.supply / (1 - margin),
    set: false,
  }))
}

/**
 * The price with one tier's partner price changed to `partner`, in USD per
 * unit; the change is kept as an amount on top of the price's base.
 */
export function withPartnerTierPrice(
  price: PartnerPrice,
  row: MarkupRow,
  partner: number
): PartnerPrice {
  const change = Number((partner - row.supply).toFixed(10))
  if (!row.source) {
    const next = { ...price }
    if (change === 0) delete next.per_request
    else next.per_request = change
    return next
  }
  const tiers = { ...price.tiers }
  if (change === 0) {
    delete tiers[row.tier]
  } else {
    tiers[row.tier] = {
      field: row.field,
      per_second: change,
      ...(row.tokensPerSecond ? { tokens_per_second: row.tokensPerSecond } : {}),
    }
  }
  const next = { ...price }
  if (Object.keys(tiers).length > 0) next.tiers = tiers
  else delete next.tiers
  return next
}
