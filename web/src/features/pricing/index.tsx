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
import { useNavigate } from '@tanstack/react-router'
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'

import { PublicLayout } from '@/components/layout'
import { PageTransition } from '@/components/page-transition'
import { MembershipPriceCard, useMembership } from '@/features/membership'
import { ProductSwitch } from '@/features/video-cards/components/product-switch'
import { useVideoCards } from '@/features/video-cards/hooks/use-video-cards'
import type { StudioTab } from '@/features/video-studio/types'
import { useAuthStore } from '@/stores/auth-store'

import {
  LoadingSkeleton,
  EmptyState,
  SearchBar,
  PricingTable,
  PricingSidebar,
  PricingToolbar,
  ModelCardGrid,
  ModelDistribution,
  PricingLiveStats,
} from './components'
import { CardModelsStrip } from './components/card-models-strip'
import { PricingCategoryNav } from './components/pricing-category-nav'
import { PricingCategorySectionView } from './components/pricing-category-section'
import { PricingKindTabs } from './components/pricing-kind-tabs'
import { FILTER_ALL, MODEL_TYPES, VIEW_MODES } from './constants'
import { useActiveSection } from './hooks/use-active-section'
import { useCardPerformance } from './hooks/use-card-performance'
import { useFilters } from './hooks/use-filters'
import { usePricingData } from './hooks/use-pricing-data'
import { useVipPriceContext } from './hooks/use-vip-price-context'
import { modelCoversByName } from './lib/card-covers'
import { seriesLatencyByModel } from './lib/card-performance'
import {
  categoryNavItems,
  categorySectionId,
  groupModelsByCategory,
  kindLogoIcons,
  modelBadgesByName,
  type PricingCategorySection,
} from './lib/categories'
import { getModelType } from './lib/filters'
import { showsTokenPrice } from './lib/video-pricing'
import type { PricingModel } from './types'

// The drawer pulls in the VChart performance charts, so load it on first open.
const LazyModelDetailsDrawer = lazy(() =>
  import('./components/model-details').then((m) => ({
    default: m.ModelDetailsDrawer,
  }))
)

export function Pricing() {
  const { t } = useTranslation()
  const partner = useAuthStore((state) => Boolean(state.auth.user?.partner))
  const { data: membership } = useMembership()
  // An account in the card pool sees this page as one product of two.
  const videoCards = useVideoCards()
  const vipPrice = useVipPriceContext()
  const [selectedModelName, setSelectedModelName] = useState<string | null>(
    null
  )

  const {
    models,
    cardModels,
    categories,
    groupRatio,
    usableGroup,
    endpointMap,
    autoGroups,
    isLoading,
    priceRate,
    usdExchangeRate,
  } = usePricingData()

  const {
    searchInput,
    sortBy,
    initialCategory,
    groupFilter,
    quotaTypeFilter,
    modelTypeFilter,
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
  } = useFilters(models || [], categories)

  const handleModelClick = useCallback((modelName: string) => {
    setSelectedModelName(modelName)
  }, [])

  const navigate = useNavigate()
  const handleModelTry = useCallback(
    (modelName: string, kind: StudioTab) =>
      navigate({ to: '/video-studio', search: { model: modelName, kind } }),
    [navigate]
  )

  const selectedModel = useMemo(
    () =>
      selectedModelName
        ? (models || []).find(
            (model) => model.model_name === selectedModelName
          ) || null
        : null,
    [models, selectedModelName]
  )

  const handleClearAll = useCallback(() => {
    clearFilters()
    clearSearch()
  }, [clearFilters, clearSearch])

  const categorySections = useMemo(
    () => groupModelsByCategory(filteredModels, categories),
    [filteredModels, categories]
  )
  const cardModelNames = useMemo(
    () =>
      viewMode === VIEW_MODES.CARD
        ? filteredModels.map((model) => model.model_name || '')
        : [],
    [viewMode, filteredModels]
  )
  const cardPerformance = useCardPerformance(cardModelNames)
  const seriesLatency = useMemo(
    () =>
      seriesLatencyByModel(
        categorySections.map((section) =>
          section.models.map((model) => model.model_name || '')
        ),
        new Map(
          [...cardPerformance].map(([name, item]) => [name, item.avgLatencyMs])
        )
      ),
    [categorySections, cardPerformance]
  )
  const navItems = useMemo(
    () => categoryNavItems(kindModels, categories, t),
    [kindModels, categories, t]
  )
  const { active: activeCategory, jumpTo } = useActiveSection(
    categorySections.map((section) => section.id)
  )
  const listRef = useRef<HTMLDivElement>(null)
  const scrollToCategory = useCallback(
    (categoryId: string) => {
      jumpTo(categoryId)
      if (categoryId === FILTER_ALL) {
        listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    },
    [jumpTo]
  )

  // A link naming a category opens the kind that category belongs to and
  // scrolls to it once its section is on the page.
  const pendingCategory = useRef(initialCategory)
  useEffect(() => {
    const categoryId = pendingCategory.current
    if (!categoryId || !models || models.length === 0) return
    const category = categories.find((item) => item.id === categoryId)
    const member = models.find((model) =>
      category?.models.includes(model.model_name)
    )
    const kind = member ? getModelType(member) : null
    if (kind && kind !== modelTypeFilter) {
      setModelTypeFilter(kind)
      return
    }
    pendingCategory.current = undefined
    document
      .getElementById(categorySectionId(categoryId))
      ?.scrollIntoView({ block: 'start' })
  }, [models, categories, modelTypeFilter, setModelTypeFilter])

  const modelBadges = useMemo(() => modelBadgesByName(categories), [categories])
  const modelCovers = useMemo(() => modelCoversByName(categories), [categories])
  const kindLogos = useMemo(
    () => kindLogoIcons(models || [], categories),
    [models, categories]
  )
  const distributionSections = useMemo(
    () => groupModelsByCategory(models || [], categories),
    [models, categories]
  )

  // A series chip puts its name in the search, opening the kind its models
  // belong to; clicking the chip that is already searched clears the search.
  const handleSeriesSelect = useCallback(
    (section: PricingCategorySection) => {
      if (searchInput.trim().toLowerCase() === section.name.toLowerCase()) {
        clearSearch()
        return
      }
      setSearchInput(section.name)
      const kind = section.models[0] ? getModelType(section.models[0]) : null
      if (kind && kind !== modelTypeFilter) setModelTypeFilter(kind)
    },
    [
      searchInput,
      clearSearch,
      setSearchInput,
      modelTypeFilter,
      setModelTypeFilter,
    ]
  )

  const renderModels = (sectionModels: PricingModel[]) => {
    if (viewMode === VIEW_MODES.CARD) {
      return (
        <ModelCardGrid
          models={sectionModels}
          onModelClick={handleModelClick}
          onModelTry={handleModelTry}
          priceRate={priceRate}
          usdExchangeRate={usdExchangeRate}
          tokenUnit={tokenUnit}
          showRechargePrice={showRechargePrice}
          selectedGroup={groupFilter}
          vip={vipPrice}
          badges={modelBadges}
          covers={modelCovers}
          performance={cardPerformance}
          seriesLatency={seriesLatency}
        />
      )
    }

    return (
      <PricingTable
        models={sectionModels}
        priceRate={priceRate}
        usdExchangeRate={usdExchangeRate}
        tokenUnit={tokenUnit}
        showRechargePrice={showRechargePrice}
        selectedGroup={groupFilter}
        onModelClick={handleModelClick}
      />
    )
  }

  let intro = t(
    'Multi-channel groups billed per second, per token or per request, pick what fits.'
  )
  if (partner) {
    intro = t('The prices shown are your negotiated partner prices.')
  } else if (videoCards.open) {
    intro = t(
      'Top up your balance and pay for what you use. Every model shows its price, on the site and through the API.'
    )
  }

  const renderPricingContent = () => {
    if (filteredModels.length === 0) {
      return (
        <EmptyState
          searchQuery={searchInput}
          hasActiveFilters={hasActiveFilters}
          onClearFilters={handleClearAll}
        />
      )
    }

    if (categorySections.length === 0) {
      return renderModels(filteredModels)
    }

    return (
      <div className='space-y-8'>
        {categorySections.map((section) => (
          <PricingCategorySectionView
            key={section.id}
            section={section}
            renderModels={renderModels}
          />
        ))}
      </div>
    )
  }

  if (isLoading) {
    return (
      <PublicLayout showMainContainer={false}>
        <div className='mx-auto w-full max-w-[1800px] px-3 pt-16 pb-8 sm:px-6 sm:pt-20 sm:pb-10 xl:px-8'>
          <LoadingSkeleton viewMode={viewMode} />
        </div>
      </PublicLayout>
    )
  }

  return (
    <PublicLayout showMainContainer={false}>
      <div className='relative'>
        <div
          aria-hidden
          className='pointer-events-none absolute inset-x-0 top-0 h-[600px] opacity-20 dark:opacity-[0.10]'
          style={{
            background: [
              'radial-gradient(ellipse 60% 50% at 20% 20%, oklch(0.72 0.18 250 / 80%) 0%, transparent 70%)',
              'radial-gradient(ellipse 50% 40% at 80% 15%, oklch(0.65 0.15 200 / 60%) 0%, transparent 70%)',
              'radial-gradient(ellipse 40% 35% at 50% 70%, oklch(0.70 0.12 280 / 40%) 0%, transparent 70%)',
            ].join(', '),
            maskImage:
              'linear-gradient(to bottom, black 40%, transparent 100%)',
            WebkitMaskImage:
              'linear-gradient(to bottom, black 40%, transparent 100%)',
          }}
        />
        <PageTransition className='relative mx-auto w-full max-w-[1800px] px-3 pt-16 pb-8 sm:px-6 sm:pt-20 sm:pb-10 xl:px-8'>
          {/* Option A of the plaza redesign: the title and note with the live
           * figures on their right, the search at full width, then the VIP band. Each row
           * rises in after the one above it. */}
          <header className='mb-6 flex flex-col gap-6 pt-5 sm:mb-10 sm:gap-8 sm:pt-10'>
            <ProductSwitch value='standard' />
            <div className='grid gap-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:gap-10'>
              <div className='flex min-w-0 flex-col gap-4'>
                <h1 className='plaza-rise font-display text-heading-1'>
                  {videoCards.open ? t('Standard models') : t('Model Square')}
                </h1>
                <p className='plaza-rise text-muted-foreground text-body sm:text-body-lg [animation-delay:0.08s]'>
                  {intro}
                </p>
              </div>
              <PricingLiveStats
                modelCount={models?.length || 0}
                className='plaza-rise [animation-delay:0.12s]'
              />
            </div>
            <div className='plaza-rise flex flex-col gap-3.5 [animation-delay:0.16s]'>
              <SearchBar
                size='lg'
                value={searchInput}
                onChange={setSearchInput}
                onClear={clearSearch}
                placeholder={t(
                  'Search model name, provider, endpoint, or tag...'
                )}
              />
              <ModelDistribution
                sections={distributionSections}
                search={searchInput}
                onSelect={handleSeriesSelect}
              />
            </div>
            <MembershipPriceCard
              info={membership}
              className='plaza-rise [animation-delay:0.24s]'
            />
          </header>

          <PricingKindTabs
            value={modelTypeFilter}
            counts={kindCounts}
            logos={kindLogos}
            onChange={setModelTypeFilter}
            className='mb-4'
          />

          <div
            ref={listRef}
            className='grid scroll-mt-24 gap-4 xl:grid-cols-[280px_minmax(0,1fr)]'
          >
            <PricingSidebar
              quotaTypeFilter={quotaTypeFilter}
              modelType={modelTypeFilter}
              activeCategory={activeCategory}
              onQuotaTypeChange={setQuotaTypeFilter}
              onCategorySelect={scrollToCategory}
              categories={categories}
              models={kindModels}
              hasActiveFilters={hasActiveFilters}
              onClearFilters={clearFilters}
              className='hover-scrollbar sticky top-20 hidden max-h-[calc(100dvh-6rem)] self-start overflow-y-auto xl:block'
            />

            <main className='min-w-0 space-y-4'>
              <PricingToolbar
                filteredCount={filteredModels.length}
                totalCount={kindModels.length}
                sortBy={sortBy}
                onSortChange={setSortBy}
                tokenUnit={tokenUnit}
                onTokenUnitChange={setTokenUnit}
                showRechargePrice={showRechargePrice}
                onRechargePriceChange={setShowRechargePrice}
                showRechargeToggle={
                  showRechargePrice || priceRate !== usdExchangeRate
                }
                showTokenUnitToggle={(models || []).some(showsTokenPrice)}
                viewMode={viewMode}
                onViewModeChange={setViewMode}
                quotaTypeFilter={quotaTypeFilter}
                modelType={modelTypeFilter}
                activeCategory={activeCategory}
                onQuotaTypeChange={setQuotaTypeFilter}
                onCategorySelect={scrollToCategory}
                categories={categories}
                models={kindModels}
                hasActiveFilters={hasActiveFilters}
                activeFilterCount={activeFilterCount}
                onClearFilters={clearFilters}
              />

              <PricingCategoryNav
                items={navItems}
                activeCategory={activeCategory}
                onSelect={scrollToCategory}
                className='xl:hidden'
              />

              {/* The switch above already leads there for the pool's accounts. */}
              {modelTypeFilter === MODEL_TYPES.VIDEO && !videoCards.open && (
                <CardModelsStrip models={cardModels} />
              )}

              {renderPricingContent()}
            </main>
          </div>

          {selectedModel && (
            <Suspense fallback={null}>
              <LazyModelDetailsDrawer
                open={Boolean(selectedModel)}
                onOpenChange={(open) => {
                  if (!open) setSelectedModelName(null)
                }}
                model={selectedModel}
                groupRatio={groupRatio || {}}
                usableGroup={usableGroup || {}}
                endpointMap={
                  (endpointMap as Record<
                    string,
                    { path?: string; method?: string }
                  >) || {}
                }
                autoGroups={autoGroups || []}
                priceRate={priceRate ?? 1}
                usdExchangeRate={usdExchangeRate ?? 1}
                tokenUnit={tokenUnit}
                showRechargePrice={showRechargePrice}
                selectedGroup={groupFilter}
                vip={vipPrice}
              />
            </Suspense>
          )}
        </PageTransition>
      </div>
    </PublicLayout>
  )
}
