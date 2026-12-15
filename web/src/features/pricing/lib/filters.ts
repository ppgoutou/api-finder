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
import {
  SORT_OPTIONS,
  FILTER_ALL,
  QUOTA_TYPES,
  QUOTA_TYPE_VALUES,
  MODEL_TYPES,
  type ModelKind,
  type QuotaTypeOption,
} from '../constants'
import type { PricingCategory, PricingModel } from '../types'
import { hasTaskUsageSchema, isPerCountTaskModel } from './dynamic-price'

// ----------------------------------------------------------------------------
// Filter Utilities
// ----------------------------------------------------------------------------

/**
 * Filter models by search query. A model also matches when the name of a
 * category it belongs to holds the query, so a series name such as
 * "Nano Banana" finds models named "nanobanana-3".
 */
export function filterBySearch(
  models: PricingModel[],
  query: string,
  categories: PricingCategory[] = []
): PricingModel[] {
  if (!query) return models

  const lowerQuery = query.toLowerCase()
  const inMatchedCategory = new Set(
    categories
      .filter((category) => category.name.toLowerCase().includes(lowerQuery))
      .flatMap((category) => category.models)
  )
  return models.filter(
    (m) =>
      inMatchedCategory.has(m.model_name) ||
      m.model_name?.toLowerCase().includes(lowerQuery) ||
      m.display_name?.toLowerCase().includes(lowerQuery) ||
      m.description?.toLowerCase().includes(lowerQuery) ||
      m.tags?.toLowerCase().includes(lowerQuery) ||
      m.vendor_name?.toLowerCase().includes(lowerQuery)
  )
}

/**
 * Filter models by vendor
 */
export function filterByVendor(
  models: PricingModel[],
  vendor: string
): PricingModel[] {
  if (vendor === FILTER_ALL) return models
  return models.filter((m) => m.vendor_name === vendor)
}

/**
 * Filter models by group
 */
export function filterByGroup(
  models: PricingModel[],
  group: string
): PricingModel[] {
  if (group === FILTER_ALL) return models
  return models.filter((m) => m.enable_groups?.includes(group))
}

/**
 * The pricing type bucket of a model. Items billed per count, such as per
 * video, are per-request; other task-usage models are metered by duration.
 */
export function getModelQuotaType(model: PricingModel): QuotaTypeOption | null {
  if (isPerCountTaskModel(model)) return QUOTA_TYPES.REQUEST
  if (hasTaskUsageSchema(model)) return QUOTA_TYPES.TASK
  if (model.quota_type === QUOTA_TYPE_VALUES.TOKEN) return QUOTA_TYPES.TOKEN
  if (model.quota_type === QUOTA_TYPE_VALUES.REQUEST) return QUOTA_TYPES.REQUEST
  return null
}

/**
 * Filter models by quota type
 */
export function filterByQuotaType(
  models: PricingModel[],
  quotaType: string
): PricingModel[] {
  if (quotaType === QUOTA_TYPES.ALL) return models
  return models.filter((m) => getModelQuotaType(m) === quotaType)
}

const IMAGE_ENDPOINT_TYPES = new Set(['image-generation', 'image-edit'])
const CHAT_ENDPOINT_TYPES = new Set([
  'openai',
  'openai-response',
  'anthropic',
  'gemini',
])

/**
 * A model is an image model when it serves an image endpoint, and a chat model
 * when it is billed per token on a chat endpoint; every other model is a
 * video model.
 */
export function getModelType(model: PricingModel): ModelKind {
  const endpoints = model.supported_endpoint_types ?? []
  if (endpoints.some((endpoint) => IMAGE_ENDPOINT_TYPES.has(endpoint))) {
    return MODEL_TYPES.IMAGE
  }
  const isChat =
    getModelQuotaType(model) === QUOTA_TYPES.TOKEN &&
    endpoints.some((endpoint) => CHAT_ENDPOINT_TYPES.has(endpoint))
  return isChat ? MODEL_TYPES.CHAT : MODEL_TYPES.VIDEO
}

/**
 * Filter models by model type
 */
export function filterByModelType(
  models: PricingModel[],
  modelType: string
): PricingModel[] {
  if (modelType === MODEL_TYPES.ALL) return models
  return models.filter((m) => getModelType(m) === modelType)
}

/**
 * Get model price for sorting
 */
function getModelPrice(model: PricingModel): number {
  return model.quota_type === 0 ? model.model_ratio : model.model_price || 0
}

/**
 * Sort models by specified option
 */
export function sortModels(
  models: PricingModel[],
  sortBy: string
): PricingModel[] {
  const sorted = [...models]

  switch (sortBy) {
    case SORT_OPTIONS.NAME:
      sorted.sort((a, b) =>
        (a.model_name || '').localeCompare(b.model_name || '')
      )
      break
    case SORT_OPTIONS.PRICE_LOW:
      sorted.sort((a, b) => getModelPrice(a) - getModelPrice(b))
      break
    case SORT_OPTIONS.PRICE_HIGH:
      sorted.sort((a, b) => getModelPrice(b) - getModelPrice(a))
      break
  }

  return sorted
}

/**
 * Apply all filters and sorting to models
 */
export function filterAndSortModels(
  models: PricingModel[],
  filters: {
    search: string
    vendor: string
    group: string
    quotaType: string
    modelType: string
    tag: string
    sortBy: string
    categories?: PricingCategory[]
  }
): PricingModel[] {
  let result = filterBySearch(models, filters.search, filters.categories)
  result = filterByVendor(result, filters.vendor)
  result = filterByGroup(result, filters.group)
  result = filterByQuotaType(result, filters.quotaType)
  result = filterByModelType(result, filters.modelType)
  result = filterByTag(result, filters.tag)
  result = sortModels(result, filters.sortBy)

  return result
}

/**
 * Parse tags from comma-separated string
 */
export function parseTags(tagsString?: string): string[] {
  if (!tagsString) return []
  return tagsString
    .split(/[,;|\s]+/)
    .map((t) => t.trim())
    .filter(Boolean)
}

/**
 * Filter models by tag
 */
export function filterByTag(
  models: PricingModel[],
  tag: string
): PricingModel[] {
  if (tag === FILTER_ALL) return models

  const tagLower = tag.toLowerCase()
  return models.filter((m) => {
    if (!m.tags) return false
    const modelTags = parseTags(m.tags).map((t) => t.toLowerCase())
    return modelTags.includes(tagLower)
  })
}
