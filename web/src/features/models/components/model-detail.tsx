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
import { useQuery } from '@tanstack/react-query'
import { getRouteApi, useNavigate } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { SectionPageLayout } from '@/components/layout'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { TitledCard } from '@/components/ui/titled-card'
import { ModelDetailsPerformance } from '@/features/pricing/components/model-details-performance'
import { getLobeIcon } from '@/lib/lobe-icon'
import { requireServerSuccess } from '@/lib/server-error-message'

import { getModels, getVendors } from '../api'
import { SERVED_MODELS_PARAMS } from '../constants'
import { modelsQueryKeys, vendorsQueryKeys } from '../lib'
import {
  type ModelDetailTab,
  MODEL_DETAIL_TABS,
} from '../lib/model-detail-tabs'
import type { Model } from '../types'
import { ModelIssueStrip } from './diagnosis/model-issue-strip'
import { ModelMutateDrawer } from './drawers/model-mutate-drawer'
import { ModelAvailabilityToggle } from './model-availability-toggle'
import { ModelConnections } from './model-connections'
import { ModelMergeCard } from './model-merge-card'
import { ModelRoutesSection } from './model-routes-section'
import { ModelSquareStatus } from './model-square-status'
import { PricesSection } from './prices-section'

const route = getRouteApi('/_authenticated/models/detail/$modelName')

const TAB_LABELS: Record<ModelDetailTab, string> = {
  overview: 'Overview',
  pricing: 'Price and supplier lines',
  routes: 'Routes',
  monitor: 'Monitoring',
}

/**
 * One model on one page: its metadata and channels, its price with every
 * supplier line behind it, how it routes among those lines, and how it has
 * been doing. Each part reuses the section that lists all models.
 */
export function ModelDetail() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const params = route.useParams()
  const search = route.useSearch()
  const modelName = params.modelName
  const tab: ModelDetailTab = search.tab ?? 'overview'
  const [editing, setEditing] = useState(false)

  const served = useQuery({
    queryKey: modelsQueryKeys.list(SERVED_MODELS_PARAMS),
    queryFn: async () =>
      requireServerSuccess(await getModels(SERVED_MODELS_PARAMS)).data,
  })
  const vendors = useQuery({
    queryKey: vendorsQueryKeys.list(),
    queryFn: async () =>
      requireServerSuccess(await getVendors({ page_size: 1000 })),
  })
  const model = served.data?.items.find((item) => item.model_name === modelName)

  let content: React.ReactNode
  if (served.isError) {
    content = (
      <ErrorState
        description={served.error?.message}
        onRetry={() => void served.refetch()}
      />
    )
  } else if (!served.data) {
    content = <LoadingState />
  } else if (!model) {
    content = <EmptyState title={t('No models found')} bordered />
  } else if (tab === 'pricing') {
    content = <PricesSection modelName={modelName} />
  } else if (tab === 'routes') {
    content = <ModelRoutesSection modelName={modelName} />
  } else if (tab === 'monitor') {
    content = (
      <div className='min-h-0 flex-1 overflow-y-auto pb-4'>
        <ModelDetailsPerformance model={{ model_name: modelName }} />
      </div>
    )
  } else {
    const vendor = vendors.data?.data?.items.find(
      (item) => item.id === model.vendor_id
    )
    content = (
      <ModelOverview
        model={model}
        vendorName={vendor?.name}
        onEdit={() => setEditing(true)}
      />
    )
  }

  const vendorIcon = vendors.data?.data?.items.find(
    (item) => item.id === model?.vendor_id
  )?.icon

  return (
    <>
      <SectionPageLayout fixedContent>
        <SectionPageLayout.Title>
          <span className='flex min-w-0 items-center gap-2'>
            <span className='flex size-6 shrink-0 items-center justify-center'>
              {getLobeIcon(model?.icon || vendorIcon || modelName[0], 24)}
            </span>
            <span className='truncate font-mono'>{modelName}</span>
            <CopyButton value={modelName} className='size-7 shrink-0' />
          </span>
        </SectionPageLayout.Title>
        <SectionPageLayout.Actions>
          <Button
            variant='outline'
            size='sm'
            onClick={() =>
              void navigate({
                to: '/models/$section',
                params: { section: 'metadata' },
              })
            }
          >
            <ArrowLeft aria-hidden className='size-4' />
            {t('All models')}
          </Button>
        </SectionPageLayout.Actions>
        <SectionPageLayout.Content>
          <div className='flex h-full min-h-0 flex-col gap-4'>
            <Tabs
              value={tab}
              onValueChange={(value) =>
                void navigate({
                  to: '/models/detail/$modelName',
                  params: { modelName },
                  search: { tab: value as ModelDetailTab },
                })
              }
            >
              <TabsList className='max-w-full flex-wrap justify-start group-data-horizontal/tabs:h-auto'>
                {MODEL_DETAIL_TABS.map((item) => (
                  <TabsTrigger key={item} value={item}>
                    {t(TAB_LABELS[item])}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <ModelIssueStrip modelName={modelName} />
            <div className='flex min-h-0 flex-1 flex-col'>{content}</div>
          </div>
        </SectionPageLayout.Content>
      </SectionPageLayout>
      {model && (
        <ModelMutateDrawer
          open={editing}
          onOpenChange={setEditing}
          currentRow={model}
        />
      )}
    </>
  )
}

/** The metadata customers see, where the model sells, and its channels. */
function ModelOverview(props: {
  model: Model
  vendorName: string | undefined
  onEdit: () => void
}) {
  const { t } = useTranslation()
  const model = props.model
  const tags = (model.tags ?? '')
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean)
  const endpoints = model.supported_endpoints ?? []
  const fields: { label: string; value: React.ReactNode }[] = [
    { label: t('Display name'), value: model.display_name || '—' },
    {
      label: t('Vendor'),
      value: props.vendorName ?? (model.id > 0 ? t('No vendor') : '—'),
    },
    { label: t('Tags'), value: tags.length > 0 ? tags.join(', ') : '—' },
    {
      label: t('Endpoints'),
      value: endpoints.length > 0 ? endpoints.join(', ') : '—',
    },
    {
      label: t('Model square visibility'),
      value: <ModelSquareStatus model={model} detail />,
    },
    {
      label: t('Availability'),
      value: <ModelAvailabilityToggle model={model} />,
    },
  ]

  return (
    <div className='min-h-0 flex-1 space-y-4 overflow-y-auto pb-4'>
      <TitledCard
        title={t('Metadata')}
        action={
          <Button size='sm' onClick={props.onEdit}>
            {model.id > 0 ? t('Edit') : t('Add metadata')}
          </Button>
        }
      >
        <dl className='grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2'>
          {fields.map((field) => (
            <div key={field.label} className='min-w-0'>
              <dt className='text-muted-foreground text-xs'>{field.label}</dt>
              <dd className='mt-1 break-words'>{field.value}</dd>
            </div>
          ))}
          <div className='sm:col-span-2'>
            <dt className='text-muted-foreground text-xs'>
              {t('Description')}
            </dt>
            <dd className='mt-1 line-clamp-6 whitespace-pre-line'>
              {model.description || '—'}
            </dd>
          </div>
        </dl>
      </TitledCard>
      <ModelMergeCard modelName={model.model_name} />
      <TitledCard title={t('Channels and groups')}>
        <ModelConnections model={model} />
      </TitledCard>
    </div>
  )
}
