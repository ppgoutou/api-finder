import type { TFunction } from 'i18next'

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
import type {
  PricingCategory,
  PricingModelBadge,
} from '@/features/pricing/types'

import type {
  MetadataSyncValues,
  OnboardingChannel,
  OnboardingModel,
  UpstreamPriceChange,
  Vendor,
} from '../types'
import { parseModelTags } from './model-utils'

/** What still blocks a model from being sold; undefined means unknown. */
export type OnboardingStatus = {
  pending: boolean
  removed: boolean
  priceChanged: boolean
  /** The supplier's price list dropped the model, so it has no new price. */
  priceRemoved: boolean
  /** A serving line's supplier reports the model down. */
  unavailable: boolean
  onChannel: boolean
  hasMetadata: boolean
  hasPrice: boolean | undefined
  category: string | undefined
  ignored: boolean
}

export type OnboardingFilter =
  | 'todo'
  | 'pending'
  | 'removed'
  | 'ignored'
  | 'all'

/** The options that charge a request; the others only adjust one of them. */
const PRICE_OPTIONS = [
  'ModelPrice',
  'ModelRatio',
  'billing_setting.billing_expr',
  'billing_setting.plugin_billing_expr',
] as const

/**
 * A model counts as priced when a price is in effect for it. The display-only
 * official price is none, nor are the default ratios every model reports.
 */
export function hasEffectivePricing(entry: ModelPricingEntry): boolean {
  return PRICE_OPTIONS.some((key) => {
    const value = entry.effective[key]
    if (value === undefined || value === null || value === '') return false
    if (typeof value === 'object') return Object.keys(value).length > 0
    return true
  })
}

/**
 * Usage fields a price expression reads that the task plugin's schema lacks.
 * Saving such a price is refused, so the plugin must be updated first. Models
 * without a schema have nothing to check against.
 */
export function undeclaredUsageKeys(
  expression: unknown,
  schema: Record<string, unknown> | undefined
): string[] {
  if (typeof expression !== 'string' || !schema) return []
  return expressionUsageKeys(expression).filter((key) => !(key in schema))
}

/**
 * The usage fields a price reads, in order of first use. Plugin prices come
 * as objects holding expressions; their text is searched as a whole.
 */
export function expressionUsageKeys(value: unknown): string[] {
  if (value === undefined || value === null || value === '') return []
  const text =
    typeof value === 'string'
      ? value
      : JSON.stringify(value).replaceAll('\\"', '"')
  const keys = [...text.matchAll(/\bu\(\s*"([^"]+)"\s*\)/g)].map(
    (match) => match[1]
  )
  return [...new Set(keys)]
}

/** One expression field of a supplier change, read for what it charges. */
export type UpstreamExpressionChange = {
  field: string
  previous: string
  current: string
  /** Usage fields the supplier now charges, and whether the local price does too. */
  added: { key: string; charged: boolean }[]
  /** Usage fields the supplier no longer charges. */
  removed: string[]
}

/**
 * The expression fields of a supplier change. The comparison table lists one
 * price per tier, so a newly charged usage field, such as reference video
 * seconds, only shows here.
 */
export function upstreamExpressionChanges(
  change: UpstreamPriceChange | undefined,
  localPricing: unknown
): UpstreamExpressionChange[] {
  if (!change) return []
  const local = new Set(expressionUsageKeys(localPricing))
  return change.fields
    .filter((field) => UPSTREAM_EXPRESSION_FIELDS.has(field.field))
    .map((field) => {
      const before = expressionUsageKeys(field.previous)
      const after = expressionUsageKeys(field.current)
      return {
        field: field.field,
        previous: formatUpstreamPriceValue(field.previous),
        current: formatUpstreamPriceValue(field.current),
        added: after
          .filter((key) => !before.includes(key))
          .map((key) => ({ key, charged: local.has(key) })),
        removed: before.filter((key) => !after.includes(key)),
      }
    })
}

/** Supplier price fields that hold expressions rather than plain numbers. */
export const UPSTREAM_EXPRESSION_FIELDS = new Set([
  'billing_expr',
  'billing_plugin_variants',
])

export function onboardingStatus(
  item: OnboardingModel,
  priced: Set<string> | undefined,
  categoryOwners: Map<string, string>,
  repriced: Set<string> = new Set(),
  delistedPrices: Set<string> = new Set(),
  unavailable: Set<string> = new Set()
): OnboardingStatus {
  return {
    unavailable: unavailable.has(item.model_name),
    priceRemoved: delistedPrices.has(item.model_name),
    priceChanged: repriced.has(item.model_name),
    pending: item.pending_channels.length > 0,
    removed: item.removed_channels.length > 0,
    onChannel: item.channels.length > 0,
    hasMetadata: item.metadata_id > 0 || Boolean(item.metadata_rule),
    hasPrice: priced ? priced.has(item.model_name) : undefined,
    category: categoryOwners.get(item.model_name),
    ignored: Boolean(item.ignored),
  }
}

/** Models that every recorded supplier change drops from its price list. */
export function delistedPriceModels(
  changes: UpstreamPriceChange[]
): Set<string> {
  const names = new Set<string>()
  for (const change of changes) {
    if (change.kind === 'removed') names.add(change.model_name)
  }
  for (const change of changes) {
    if (change.kind !== 'removed') names.delete(change.model_name)
  }
  return names
}

/**
 * Unfinished means it still waits on a channel, metadata, or a price, or its
 * upstream dropped it or reports it down. Supplier repricing is handled on
 * the prices page.
 */
export function isOnboardingUnfinished(status: OnboardingStatus): boolean {
  return (
    status.pending ||
    status.removed ||
    status.priceRemoved ||
    status.unavailable ||
    !status.onChannel ||
    !status.hasMetadata ||
    status.hasPrice === false
  )
}

export function matchesOnboardingFilter(
  status: OnboardingStatus,
  filter: OnboardingFilter
): boolean {
  if (filter === 'all') return true
  if (status.ignored || filter === 'ignored') {
    return status.ignored && filter === 'ignored'
  }
  if (filter === 'pending') return status.pending
  if (filter === 'removed') return status.removed
  return isOnboardingUnfinished(status)
}

/** Distinct groups served by the given channels, in first-seen order. */
export function channelGroups(channels: OnboardingChannel[]): string[] {
  const groups = new Set<string>()
  for (const channel of channels) {
    for (const group of channel.group.split(',')) {
      if (group.trim()) groups.add(group.trim())
    }
  }
  return [...groups]
}

/**
 * Moves a model into one category (or out of every category when categoryId
 * is null) and sets its badges there. A model belongs to at most one category.
 */
export function assignModelCategory(
  categories: PricingCategory[],
  modelName: string,
  categoryId: string | null,
  badges: PricingModelBadge[]
): PricingCategory[] {
  return categories.map((category) => {
    const restBadges = { ...category.badges }
    delete restBadges[modelName]
    const rest = {
      ...category,
      models: category.models.filter((name) => name !== modelName),
      badges: Object.keys(restBadges).length > 0 ? restBadges : undefined,
    }
    if (category.id !== categoryId) return rest
    return {
      ...rest,
      models: category.models.includes(modelName)
        ? category.models
        : [...category.models, modelName],
      badges:
        badges.length > 0
          ? { ...restBadges, [modelName]: badges }
          : rest.badges,
    }
  })
}

/**
 * Joins per-language descriptions into language blocks; one distinct text is
 * stored as-is so single-language sites keep plain descriptions.
 */
export function joinDescriptions(
  descriptions: Array<{ locale: string; text: string }>
): string {
  const present = descriptions.filter((item) => item.text.trim())
  const distinct = new Set(present.map((item) => item.text.trim()))
  if (distinct.size <= 1) return present[0]?.text.trim() ?? ''
  return present
    .map((item) => `<!-- lang:${item.locale} -->\n${item.text.trim()}`)
    .join('\n')
}

/** Form values suggested by the official catalog, keeping vendor only when it already exists here. */
export function officialMetadataValues(
  upstream: MetadataSyncValues,
  description: string,
  vendors: Vendor[]
): { description: string; icon: string; tags: string[]; vendorId?: number } {
  const vendorName = upstream.vendor.trim().toLowerCase()
  const vendor = vendorName
    ? vendors.find((item) => item.name.trim().toLowerCase() === vendorName)
    : undefined
  return {
    description,
    icon: upstream.icon,
    tags: parseModelTags(upstream.tags),
    vendorId: vendor?.id,
  }
}

/** Shows an upstream pricing value; objects (plugin prices) as compact JSON. */
export function formatUpstreamPriceValue(value: unknown): string {
  if (value === undefined || value === null || value === '') return '—'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

/** The name of a supplier price field. */
export function upstreamFieldLabel(field: string, t: TFunction): string {
  const labels: Record<string, string> = {
    quota_type: t('Billing type'),
    model_ratio: t('Input ratio'),
    completion_ratio: t('Completion ratio'),
    model_price: t('Price per request'),
    cache_ratio: t('Cache ratio'),
    create_cache_ratio: t('Cache write ratio'),
    image_ratio: t('Image ratio'),
    audio_ratio: t('Audio ratio'),
    audio_completion_ratio: t('Audio completion ratio'),
    billing_mode: t('Billing mode'),
    billing_expr: t('Billing expression'),
    billing_plugin_variants: t('Plugin billing'),
    key_group_ratio: t('Key group ratio'),
  }
  return labels[field] ?? field
}
