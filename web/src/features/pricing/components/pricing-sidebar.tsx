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
import { ChevronDown, LayoutGrid, RotateCcw } from 'lucide-react'
import { memo, useMemo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { getLobeIcon } from '@/lib/lobe-icon'
import { cn } from '@/lib/utils'

import {
  FILTER_ALL,
  MODEL_TYPES,
  QUOTA_TYPES,
  getQuotaTypeLabels,
} from '../constants'
import { categoryNavItems } from '../lib/categories'
import { getModelQuotaType } from '../lib/filters'
import type { PricingCategory, PricingModel } from '../types'

type FilterOption = {
  value: string
  label: string
  count?: number
  suffix?: string
  icon?: ReactNode
}

type FilterSectionProps = {
  title: string
  value: string
  options: FilterOption[]
  onChange: (value: string) => void
}

export interface PricingSidebarProps {
  quotaTypeFilter: string
  /** The kind the page lists: video or image. */
  modelType: string
  /** The series the list is scrolled to. */
  activeCategory: string
  onQuotaTypeChange: (value: string) => void
  /** Scrolls the list to a series. */
  onCategorySelect: (value: string) => void
  categories: PricingCategory[]
  /** Models of the listed kind. */
  models: PricingModel[]
  hasActiveFilters: boolean
  onClearFilters: () => void
  className?: string
}

function FilterChip(props: {
  option: FilterOption
  active: boolean
  onClick: () => void
}) {
  return (
    <Button
      type='button'
      variant={props.active ? 'secondary' : 'outline'}
      size='sm'
      onClick={props.onClick}
      aria-pressed={props.active}
      className='h-auto max-w-full gap-1.5 px-2 py-1 text-xs'
      title={props.option.label}
    >
      {props.option.icon && (
        <span className='shrink-0'>{props.option.icon}</span>
      )}
      <span className='truncate'>{props.option.label}</span>
      {(props.option.suffix || props.option.count != null) && (
        <span
          className={cn(
            'rounded-md px-1.5 py-0.5 text-caption',
            props.active
              ? 'bg-background text-foreground'
              : 'bg-muted text-muted-foreground'
          )}
        >
          {props.option.suffix ?? props.option.count}
        </span>
      )}
    </Button>
  )
}

function FilterSection(props: FilterSectionProps) {
  return (
    <Collapsible
      defaultOpen
      className='border-border/70 border-b pb-3 last:border-b-0'
    >
      <CollapsibleTrigger className='group flex w-full items-center justify-between py-2.5 text-left'>
        <span className='text-foreground text-sm font-semibold'>
          {props.title}
        </span>
        <ChevronDown className='text-muted-foreground size-4 transition-transform group-data-[panel-open]:rotate-180' />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className='flex flex-wrap gap-1.5'>
          {props.options.map((option) => (
            <FilterChip
              key={option.value}
              option={option}
              active={props.value === option.value}
              onClick={() => props.onChange(option.value)}
            />
          ))}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

export const PricingSidebar = memo(function PricingSidebar(
  props: PricingSidebarProps
) {
  const { t } = useTranslation()
  const quotaCounts = useMemo(() => {
    const quotas = { token: 0, request: 0, task: 0 }
    for (const model of props.models) {
      const quotaType = getModelQuotaType(model)
      if (quotaType === QUOTA_TYPES.TASK) quotas.task++
      if (quotaType === QUOTA_TYPES.TOKEN) quotas.token++
      if (quotaType === QUOTA_TYPES.REQUEST) quotas.request++
    }
    return quotas
  }, [props.models])
  const seriesItems = useMemo(
    () => categoryNavItems(props.models, props.categories, t),
    [props.categories, props.models, t]
  )
  const quotaTypeLabels = getQuotaTypeLabels(t)
  // Video models are billed per video or per second, so name them that way.
  const isVideo = props.modelType === MODEL_TYPES.VIDEO
  const requestLabel = isVideo
    ? t('Per video')
    : quotaTypeLabels[QUOTA_TYPES.REQUEST]
  const taskLabel = isVideo
    ? t('Per second billing')
    : quotaTypeLabels[QUOTA_TYPES.TASK]

  // A type no listed model has is no choice at all: leave it out unless it is
  // the active filter.
  const quotaChoices: FilterOption[] = [
    {
      value: QUOTA_TYPES.TOKEN,
      label: quotaTypeLabels[QUOTA_TYPES.TOKEN],
      count: quotaCounts.token,
    },
    {
      value: QUOTA_TYPES.REQUEST,
      label: requestLabel,
      count: quotaCounts.request,
    },
    { value: QUOTA_TYPES.TASK, label: taskLabel, count: quotaCounts.task },
  ].filter(
    (option) => option.count > 0 || option.value === props.quotaTypeFilter
  )
  // With one pricing type there is nothing to pick between.
  const showQuotaSection =
    quotaChoices.length > 1 || props.quotaTypeFilter !== QUOTA_TYPES.ALL
  const quotaOptions: FilterOption[] = [
    {
      value: QUOTA_TYPES.ALL,
      label: quotaTypeLabels[QUOTA_TYPES.ALL],
      count: props.models.length,
    },
    ...quotaChoices,
  ]

  return (
    <aside className={cn('bg-card rounded-xl border p-3', props.className)}>
      <div className='mb-2.5 flex items-center justify-between gap-2'>
        <div>
          <h2 className='text-card-title text-foreground'>{t('Filter')}</h2>
          <p className='text-muted-foreground mt-1 text-xs'>
            {t('Find models by series.')}
          </p>
        </div>
        <Button
          type='button'
          variant='ghost'
          size='sm'
          onClick={props.onClearFilters}
          disabled={!props.hasActiveFilters}
          className='h-7 gap-1.5 px-2 text-xs'
        >
          <RotateCcw className='size-3.5' />
          {t('Reset')}
        </Button>
      </div>

      {props.hasActiveFilters && (
        <Badge variant='secondary' className='mb-3'>
          {t('Filters active')}
        </Badge>
      )}

      <div className='space-y-1'>
        {seriesItems.length > 0 && (
          <nav
            aria-label={t('Series')}
            className='border-border/70 border-b pb-3 last:border-b-0'
          >
            <h3 className='text-foreground py-2.5 text-sm font-semibold'>
              {t('Series')}
            </h3>
            <ul className='flex flex-col gap-0.5'>
              {seriesItems.map((item) => {
                const active = props.activeCategory === item.id
                return (
                  <li key={item.id}>
                    <Button
                      type='button'
                      variant={active ? 'secondary' : 'ghost'}
                      size='sm'
                      onClick={() => props.onCategorySelect(item.id)}
                      aria-current={active ? 'location' : undefined}
                      className={cn(
                        'h-9 w-full justify-between gap-2 px-2.5 font-normal',
                        active && 'font-semibold'
                      )}
                    >
                      <span className='flex min-w-0 items-center gap-2'>
                        <span
                          aria-hidden='true'
                          className='flex size-4 shrink-0 items-center justify-center'
                        >
                          {item.id === FILTER_ALL ? (
                            <LayoutGrid className='text-muted-foreground size-3.5' />
                          ) : (
                            item.icon && getLobeIcon(item.icon, 16)
                          )}
                        </span>
                        <span className='truncate'>{item.label}</span>
                      </span>
                      <span className='text-muted-foreground text-caption tabular-nums'>
                        {item.count}
                      </span>
                    </Button>
                  </li>
                )
              })}
            </ul>
          </nav>
        )}
        {showQuotaSection && (
          <FilterSection
            title={t('Pricing Type')}
            value={props.quotaTypeFilter}
            options={quotaOptions}
            onChange={props.onQuotaTypeChange}
          />
        )}
      </div>
    </aside>
  )
})
