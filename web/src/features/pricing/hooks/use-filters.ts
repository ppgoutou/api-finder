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
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useMemo, useCallback, useState } from 'react'

import { useDebounce } from '@/hooks/use-debounce'

import {
  FILTER_ALL,
  SORT_OPTIONS,
  QUOTA_TYPES,
  MODEL_TYPES,
  DEFAULT_TOKEN_UNIT,
  VIEW_MODES,
  type ModelKind,
  type ViewMode,
} from '../constants'
import {
  filterAndSortModels,
  filterByModelType,
  filterBySearch,
  getModelType,
} from '../lib/filters'
import type { PricingCategory, PricingModel, TokenUnit } from '../types'

type FilterState = {
  search?: string
  sort?: string
  vendor?: string
  group?: string
  quotaType?: string
  modelType?: string
  tag?: string
  tokenUnit?: TokenUnit
  view?: ViewMode
  rechargePrice?: boolean
}

/** The page shows one kind at a time, video unless the link asks otherwise. */
function normalizeModelType(value: unknown): ModelKind {
  if (value === MODEL_TYPES.IMAGE) return MODEL_TYPES.IMAGE
  if (value === MODEL_TYPES.CHAT) return MODEL_TYPES.CHAT
  return MODEL_TYPES.VIDEO
}

function normalizeViewMode(value: unknown): ViewMode {
  if (value === VIEW_MODES.TABLE) {
    return VIEW_MODES.TABLE
  }
  return VIEW_MODES.CARD
}

export function useFilters(
  models: PricingModel[],
  categories: PricingCategory[] = []
) {
  const search = useSearch({ from: '/pricing/' })
  const navigate = useNavigate({ from: '/pricing/' })
  const [filterState, setFilterState] = useState<FilterState>(() => ({
    search: search.search,
    sort: search.sort,
    vendor: search.vendor,
    group: search.group,
    quotaType: search.quotaType,
    modelType: search.modelType,
    tag: search.tag,
    tokenUnit: search.tokenUnit,
    view: search.view,
    rechargePrice: search.rechargePrice,
  }))

  const searchInput = filterState.search || ''
  const debouncedSearchInput = useDebounce(searchInput, 200)
  const sortBy = filterState.sort || SORT_OPTIONS.NAME
  const vendorFilter = filterState.vendor || FILTER_ALL
  // A deep-linked category is where the list scrolls to, not a filter.
  const initialCategory = search.category
  const groupFilter = filterState.group || FILTER_ALL
  const quotaTypeFilter = filterState.quotaType || QUOTA_TYPES.ALL
  const modelTypeFilter = normalizeModelType(filterState.modelType)
  const tagFilter = filterState.tag || FILTER_ALL
  const tokenUnit: TokenUnit =
    filterState.tokenUnit === 'K' ? 'K' : DEFAULT_TOKEN_UNIT
  const viewMode = normalizeViewMode(filterState.view)
  const showRechargePrice = filterState.rechargePrice === true

  const updateFilters = useCallback((updates: Record<string, unknown>) => {
    setFilterState((prev) => {
      const next: Record<string, unknown> = { ...prev, ...updates }
      for (const key of Object.keys(next)) {
        if (next[key] === undefined || next[key] === null) {
          delete next[key]
        }
      }
      return next as FilterState
    })
  }, [])

  const setSearchInput = useCallback(
    (v: string) => updateFilters({ search: v || undefined }),
    [updateFilters]
  )
  const setSortBy = useCallback(
    (v: string) =>
      updateFilters({ sort: v === SORT_OPTIONS.NAME ? undefined : v }),
    [updateFilters]
  )
  const setQuotaTypeFilter = useCallback(
    (v: string) =>
      updateFilters({ quotaType: v === QUOTA_TYPES.ALL ? undefined : v }),
    [updateFilters]
  )
  // Switching kind starts its list over: the other kind's pricing types do
  // not apply. The kind goes in the link so it can be shared.
  const setModelTypeFilter = useCallback(
    (v: string) => {
      const kind = normalizeModelType(v)
      const modelType = kind === MODEL_TYPES.VIDEO ? undefined : kind
      updateFilters({ modelType, quotaType: undefined })
      void navigate({
        search: (prev) => ({ ...prev, modelType, quotaType: undefined }),
        replace: true,
      })
    },
    [updateFilters, navigate]
  )
  const setTokenUnit = useCallback(
    (v: TokenUnit) =>
      updateFilters({ tokenUnit: v === DEFAULT_TOKEN_UNIT ? undefined : v }),
    [updateFilters]
  )
  const setViewMode = useCallback(
    (v: ViewMode) =>
      updateFilters({ view: v === VIEW_MODES.CARD ? undefined : v }),
    [updateFilters]
  )
  const setShowRechargePrice = useCallback(
    (v: boolean) => updateFilters({ rechargePrice: v || undefined }),
    [updateFilters]
  )

  const filteredModels = useMemo(() => {
    if (!models || models.length === 0) return []

    return filterAndSortModels(models, {
      search: debouncedSearchInput,
      vendor: vendorFilter,
      group: groupFilter,
      quotaType: quotaTypeFilter,
      modelType: modelTypeFilter,
      tag: tagFilter,
      sortBy,
      categories,
    })
  }, [
    models,
    categories,
    debouncedSearchInput,
    vendorFilter,
    groupFilter,
    quotaTypeFilter,
    modelTypeFilter,
    tagFilter,
    sortBy,
  ])

  const hasActiveFilters = useMemo(
    () =>
      vendorFilter !== FILTER_ALL ||
      groupFilter !== FILTER_ALL ||
      quotaTypeFilter !== QUOTA_TYPES.ALL ||
      tagFilter !== FILTER_ALL,
    [vendorFilter, groupFilter, quotaTypeFilter, tagFilter]
  )

  const activeFilterCount = useMemo(
    () =>
      (vendorFilter !== FILTER_ALL ? 1 : 0) +
      (groupFilter !== FILTER_ALL ? 1 : 0) +
      (quotaTypeFilter !== QUOTA_TYPES.ALL ? 1 : 0) +
      (tagFilter !== FILTER_ALL ? 1 : 0),
    [vendorFilter, groupFilter, quotaTypeFilter, tagFilter]
  )

  const clearFilters = useCallback(() => {
    updateFilters({
      vendor: undefined,
      group: undefined,
      quotaType: undefined,
      tag: undefined,
    })
  }, [updateFilters])

  // The models of the shown kind, for the filter counts.
  const kindModels = useMemo(
    () => filterByModelType(models || [], modelTypeFilter),
    [models, modelTypeFilter]
  )

  // How many models of each kind the search finds, shown on the kind tabs so
  // a search that only matches the other kind still leads somewhere.
  const kindCounts = useMemo(() => {
    const counts = { video: 0, image: 0, chat: 0 }
    for (const model of filterBySearch(
      models || [],
      debouncedSearchInput,
      categories
    )) {
      counts[getModelType(model)]++
    }
    return counts
  }, [models, debouncedSearchInput, categories])

  const clearSearch = useCallback(() => {
    updateFilters({ search: undefined })
  }, [updateFilters])

  return {
    searchInput,
    sortBy,
    vendorFilter,
    initialCategory,
    groupFilter,
    quotaTypeFilter,
    modelTypeFilter,
    tagFilter,
    tokenUnit,
    viewMode,
    showRechargePrice,
    setSearchInput,
    setSortBy,
    setQuotaTypeFilter,
    setModelTypeFilter,
    setTokenUnit,
    setViewMode,
    setShowRechargePrice,
    filteredModels,
    kindModels,
    kindCounts,
    hasActiveFilters,
    activeFilterCount,
    clearFilters,
    clearSearch,
  }
}
