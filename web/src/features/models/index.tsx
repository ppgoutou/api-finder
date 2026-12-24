import { useQuery } from '@tanstack/react-query'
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
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { type ReactNode, useCallback, useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@/components/empty-state'
import { SectionPageLayout } from '@/components/layout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useCanEditModelPricing } from '@/features/model-pricing/api'
import { requireServerSuccess } from '@/lib/server-error-message'

import { getModelOnboarding } from './api'
import { CardModelsSection } from './components/card-models-section'
import { DiagnosisActions } from './components/diagnosis/diagnosis-actions'
import { DiagnosisSection } from './components/diagnosis/diagnosis-section'
import { ModelKindNav } from './components/model-kind-nav'
import { ModelRoutesSection } from './components/model-routes-section'
import { ModelsDialogs } from './components/models-dialogs'
import { ModelsPrimaryButtons } from './components/models-primary-buttons'
import { ModelsProvider, useModels } from './components/models-provider'
import { ModelsTable } from './components/models-table'
import { OnboardingSection } from './components/onboarding/onboarding-section'
import { PartnerPricingSection } from './components/partner-pricing-section'
import { PricesSection } from './components/prices-section'
import { PricingCategoriesSection } from './components/pricing-categories-section'
import { VendorsTable } from './components/vendors-table'
import { useModelDiagnosis } from './hooks/use-model-diagnosis'
import { useUpstreamCostRises } from './hooks/use-upstream-cost-rises'
import { modelsQueryKeys } from './lib'
import { urgentIssueCount } from './lib/diagnosis'
import {
  type ModelsSectionId,
  MODELS_DEFAULT_SECTION,
  MODELS_SECTION_IDS,
} from './section-registry'

const route = getRouteApi('/_authenticated/models/$section')

const SECTION_META: Record<
  ModelsSectionId,
  { titleKey: string; tabKey: string }
> = {
  metadata: {
    titleKey: 'Model management',
    tabKey: 'Models',
  },
  diagnosis: { titleKey: 'Model diagnosis', tabKey: 'Diagnosis' },
  prices: { titleKey: 'Model prices', tabKey: 'Price' },
  partners: { titleKey: 'Partner prices', tabKey: 'Partner prices' },
  routes: { titleKey: 'Model routes', tabKey: 'Routes' },
  vendors: { titleKey: 'Vendor management', tabKey: 'Vendors' },
  categories: { titleKey: 'Pricing categories', tabKey: 'Categories' },
}

function CardModelsActions() {
  const { t } = useTranslation()
  const { setCurrentRow, setOpen } = useModels()
  return (
    <div className='flex flex-wrap items-center gap-2'>
      <Button
        variant='outline'
        size='sm'
        render={
          <Link
            to='/system-settings/billing/$section'
            params={{ section: 'video-cards' }}
          />
        }
      >
        {t('Video card settings')}
      </Button>
      <Button
        size='sm'
        onClick={() => {
          setCurrentRow(null)
          setOpen('add-card-model')
        }}
      >
        <Plus className='size-4' />
        {t('Add a model')}
      </Button>
    </div>
  )
}

function ModelsContent() {
  const { t } = useTranslation()
  const navigate = useNavigate({ from: '/models/$section' })
  const { tabCategory, setTabCategory, setOpen, setCurrentVendor } = useModels()
  const params = route.useParams()
  const issueModel = route.useSearch({ select: (search) => search.issue_model })
  const view = route.useSearch({ select: (search) => search.view })
  const activeSection = (params.section ??
    MODELS_DEFAULT_SECTION) as ModelsSectionId

  // keep context state in sync (for components that rely on it)
  useEffect(() => {
    if (tabCategory !== activeSection) {
      setTabCategory(activeSection)
    }
  }, [activeSection, setTabCategory, tabCategory])

  const handleSectionChange = useCallback(
    (section: string) => {
      void navigate({
        to: '/models/$section',
        params: { section: section as ModelsSectionId },
        // The onboarding view belongs to the models section only.
        search: (previous) => ({
          ...previous,
          view: undefined,
          issue_model: undefined,
        }),
      })
    },
    [navigate]
  )
  // New models a supplier declares that no channel serves yet.
  const onboarding = useQuery({
    queryKey: modelsQueryKeys.onboarding(),
    queryFn: async () => requireServerSuccess(await getModelOnboarding()).data,
    enabled: activeSection === 'metadata',
  })
  const newModels = (onboarding.data?.items ?? []).filter(
    (item) => !item.ignored && item.pending_channels.length > 0
  ).length

  const costRises = useUpstreamCostRises()
  // Issues show supply prices, which only super administrators see.
  const canDiagnose = useCanEditModelPricing()
  const diagnosis = useModelDiagnosis()
  const urgentIssues = urgentIssueCount(diagnosis.data?.issues)
  const sections = MODELS_SECTION_IDS.filter(
    (section) => section !== 'diagnosis' || canDiagnose
  )

  const meta = SECTION_META[activeSection] ?? SECTION_META.metadata

  let actions: ReactNode = <ModelsPrimaryButtons />
  let content = <ModelsTable />
  if (activeSection === 'metadata' && view === 'onboarding') {
    actions = null
    content = <OnboardingSection />
  } else if (activeSection === 'metadata' && view === 'cards') {
    actions = canDiagnose ? <CardModelsActions /> : null
    content = canDiagnose ? (
      <CardModelsSection />
    ) : (
      <EmptyState
        title={t('Only super administrators can see this')}
        bordered
      />
    )
  } else if (activeSection === 'diagnosis') {
    actions = canDiagnose ? <DiagnosisActions /> : null
    content = canDiagnose ? (
      <DiagnosisSection modelName={issueModel} />
    ) : (
      <EmptyState
        title={t('Only super administrators can see this')}
        bordered
      />
    )
  } else if (activeSection === 'vendors') {
    actions = (
      <Button
        size='sm'
        onClick={() => {
          setCurrentVendor(null)
          setOpen('create-vendor')
        }}
      >
        <Plus className='size-4' />
        {t('Add Vendor')}
      </Button>
    )
    content = <VendorsTable />
  } else if (activeSection === 'prices') {
    actions = null
    content = <PricesSection needsAction={costRises.length > 0} />
  } else if (activeSection === 'partners') {
    actions = null
    content = <PartnerPricingSection />
  } else if (activeSection === 'routes') {
    actions = null
    content = <ModelRoutesSection />
  } else if (activeSection === 'categories') {
    actions = null
    content = <PricingCategoriesSection />
  }

  return (
    <>
      <SectionPageLayout
        fixedContent
        stackActionsOnMobile={
          activeSection === 'metadata' || activeSection === 'diagnosis'
        }
      >
        <SectionPageLayout.Title>{t(meta.titleKey)}</SectionPageLayout.Title>
        <SectionPageLayout.Actions>{actions}</SectionPageLayout.Actions>
        <SectionPageLayout.Content>
          <div className='flex h-full min-h-0 flex-col gap-4'>
            <Tabs value={activeSection} onValueChange={handleSectionChange}>
              <TabsList className='max-w-full flex-wrap justify-start group-data-horizontal/tabs:h-auto'>
                {sections.map((section) => (
                  <TabsTrigger key={section} value={section} className='h-6'>
                    {t(SECTION_META[section].tabKey)}
                    {section === 'diagnosis' && urgentIssues > 0 && (
                      <Badge
                        variant='destructive'
                        className='px-1.5 py-0 text-xs'
                        aria-label={t('{{count}} issues to handle', {
                          count: urgentIssues,
                        })}
                      >
                        {urgentIssues}
                      </Badge>
                    )}
                    {section === 'prices' && costRises.length > 0 && (
                      <Badge
                        variant='destructive'
                        className='px-1.5 py-0 text-xs'
                        aria-label={t(
                          '{{count}} models need a supplier review',
                          {
                            count: costRises.length,
                          }
                        )}
                      >
                        {costRises.length}
                      </Badge>
                    )}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            {activeSection === 'metadata' && (
              <ModelKindNav view={view} newModels={newModels} />
            )}
            <div className='min-h-0 flex-1'>{content}</div>
          </div>
        </SectionPageLayout.Content>
      </SectionPageLayout>

      <ModelsDialogs />
    </>
  )
}

export function Models() {
  return (
    <ModelsProvider>
      <ModelsContent />
    </ModelsProvider>
  )
}
