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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronRight, Search, Settings2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import { getModelRouteSettings, getModelRoutes, setModelRoute } from '../api'
import { modelsQueryKeys } from '../lib'
import type { ModelRoute, ModelRouteView } from '../types'
import { RouteSettingsDialog } from './dialogs/route-settings-dialog'
import { ModelRouteCard } from './model-route-card'

const ROUTES_QUERY_KEY = ['model-routes']

type RouteFilter = 'all' | 'routed' | 'default'

/**
 * Per-model routing: every model two or more channels serve, each with the
 * mode the admin picks for choosing among its supplier lines.
 */
export function ModelRoutesSection(props: {
  /** Shows only this model, without the filter bar. */
  modelName?: string
}) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<RouteFilter>('all')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const settings = useQuery({
    queryKey: modelsQueryKeys.routeSettings(),
    queryFn: async () =>
      requireServerSuccess(await getModelRouteSettings()).data,
    enabled: !props.modelName,
  })
  const routes = useQuery({
    queryKey: ROUTES_QUERY_KEY,
    queryFn: async () =>
      requireServerSuccess(await getModelRoutes()).data ?? [],
  })
  const save = useMutation({
    mutationFn: async (request: ModelRoute & { model_name: string }) =>
      requireServerSuccess(await setModelRoute(request)),
    onSuccess: async () => {
      toast.success(t('Route saved'))
      await client.invalidateQueries({ queryKey: ROUTES_QUERY_KEY })
    },
  })

  if (routes.isLoading) return <LoadingState />
  if (routes.isError) {
    return <ErrorState onRetry={() => void routes.refetch()} />
  }

  const keyword = search.trim().toLowerCase()
  const shown = (routes.data ?? []).filter((view) => {
    if (props.modelName) return view.model_name === props.modelName
    if (keyword && !view.model_name.toLowerCase().includes(keyword)) {
      return false
    }
    if (filter === 'routed') return view.route.mode !== ''
    if (filter === 'default') return view.route.mode === ''
    return true
  })
  // A model whose lines never share a group has nothing to route; it stays
  // listed only for its saved route, folded under the main list.
  const competing = props.modelName
    ? shown
    : shown.filter((view) => view.lines.some((line) => line.routable))
  const single = props.modelName
    ? []
    : shown.filter((view) => !view.lines.some((line) => line.routable))
  const card = (view: ModelRouteView) => (
    <ModelRouteCard
      key={view.model_name}
      view={view}
      saving={save.isPending}
      defaultMinMargin={settings.data?.min_margin_percent}
      onSave={(route) => save.mutate({ ...route, model_name: view.model_name })}
    />
  )
  const filters: { value: RouteFilter; label: string }[] = [
    { value: 'all', label: t('All models') },
    { value: 'routed', label: t('With a route') },
    { value: 'default', label: t('Follow channel priority') },
  ]

  return (
    <div className='flex h-full min-h-0 flex-col gap-4'>
      <div
        className={cn(
          'flex flex-wrap items-center gap-2',
          props.modelName && 'hidden'
        )}
      >
        <Select
          value={filter}
          items={filters}
          onValueChange={(value) => {
            if (value) setFilter(value as RouteFilter)
          }}
        >
          <SelectTrigger className='w-44' aria-label={t('Route mode')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {filters.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className='relative w-full sm:w-64'>
          <Search
            aria-hidden
            className='text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2'
          />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('Search models...')}
            aria-label={t('Search models...')}
            className='pl-8'
          />
        </div>
        <span className='text-muted-foreground text-sm'>
          {t('{{count}} models', { count: competing.length })}
        </span>
        <Button
          variant='outline'
          size='sm'
          className='ml-auto'
          disabled={!settings.data}
          onClick={() => setSettingsOpen(true)}
        >
          <Settings2 className='size-4' />
          {t('Routing settings')}
        </Button>
      </div>
      {settingsOpen && settings.data && (
        <RouteSettingsDialog
          settings={settings.data}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {shown.length === 0 ? (
        <EmptyState
          title={
            props.modelName
              ? t('This model has only one supplier line')
              : t('No models found')
          }
          bordered
        />
      ) : (
        <div className='min-h-0 flex-1 space-y-4 overflow-y-auto pb-4'>
          {competing.map(card)}
          {competing.length === 0 && (
            <EmptyState title={t('No models found')} bordered />
          )}
          {single.length > 0 && (
            <Collapsible className='rounded-lg border'>
              <CollapsibleTrigger className='group flex w-full cursor-pointer items-center gap-2 p-3 text-left text-sm'>
                <ChevronRight
                  aria-hidden
                  className='text-muted-foreground size-4 transition-transform group-data-[panel-open]:rotate-90'
                />
                <span className='font-medium'>
                  {t('Only one supplier line ({{count}})', {
                    count: single.length,
                  })}
                </span>
                <span className='text-muted-foreground'>
                  {t(
                    'Each group has only this one line, so these are not routed; they move back up once a second line joins'
                  )}
                </span>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <div className='space-y-4 p-3 pt-0'>{single.map(card)}</div>
              </CollapsibleContent>
            </Collapsible>
          )}
        </div>
      )}
    </div>
  )
}
