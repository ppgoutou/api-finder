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
import { Search, Settings2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import { getModelRouteSettings, getModelRoutes, setModelRoute } from '../api'
import { modelsQueryKeys } from '../lib'
import { ROUTE_MODES } from '../lib/route-modes'
import { ROUTE_ROW_GAP, ROUTE_ROW_GRID } from '../lib/route-row'
import {
  modelRouteHours,
  routeNeedsAttention,
  sumRouteHours,
} from '../lib/route-stats'
import type { ModelRoute, ModelRouteMode, ModelRouteView } from '../types'
import { RouteSettingsDialog } from './dialogs/route-settings-dialog'
import { ModelRouteCard } from './model-route-card'

const ROUTES_QUERY_KEY = ['model-routes']

type RouteFilter = 'all' | ModelRouteMode | 'attention'

type RouteSort = 'requests' | 'name'

/** The group whose prices show first when the lines serve it. */
const DEFAULT_GROUP = 'default'

/**
 * Per-model routing: every model two or more channels serve in one user
 * group, each with the mode the admin picks for choosing among its supplier
 * lines.
 */
export function ModelRoutesSection(props: {
  /** Shows only this model, without the filter bar. */
  modelName?: string
}) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<RouteFilter>('all')
  const [sort, setSort] = useState<RouteSort>('requests')
  const [pickedGroup, setPickedGroup] = useState<string>()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const settings = useQuery({
    queryKey: modelsQueryKeys.routeSettings(),
    queryFn: async () =>
      requireServerSuccess(await getModelRouteSettings()).data,
  })
  const routes = useQuery({
    queryKey: ROUTES_QUERY_KEY,
    queryFn: async () =>
      requireServerSuccess(await getModelRoutes()).data ?? [],
  })
  const save = useMutation({
    mutationFn: async (request: {
      route: ModelRoute & { model_name: string }
      onSaved?: () => void
    }) => requireServerSuccess(await setModelRoute(request.route)),
    onSuccess: async (_data, request) => {
      toast.success(t('Route saved'))
      request.onSaved?.()
      await client.invalidateQueries({ queryKey: ROUTES_QUERY_KEY })
    },
  })

  // Without the settings the cards would show a minimum margin of 0%.
  if (routes.isLoading || settings.isLoading) return <LoadingState />
  if (routes.isError) {
    return <ErrorState onRetry={() => void routes.refetch()} />
  }

  const all = routes.data ?? []
  // Every user group some model's lines serve, the default one first.
  const groups = [
    ...new Set(all.flatMap((view) => Object.keys(view.group_ratios ?? {}))),
  ].sort(
    (a, b) =>
      Number(b === DEFAULT_GROUP) - Number(a === DEFAULT_GROUP) ||
      a.localeCompare(b)
  )
  const group =
    pickedGroup && groups.includes(pickedGroup)
      ? pickedGroup
      : (groups[0] ?? DEFAULT_GROUP)
  const defaultMinMargin = settings.data?.min_margin_percent
  const requests = new Map(
    all.map((view) => [
      view.model_name,
      sumRouteHours(modelRouteHours(view)).total,
    ])
  )
  const keyword = search.trim().toLowerCase()
  const shown = all
    .filter((view) => {
      if (props.modelName) return view.model_name === props.modelName
      if (keyword && !view.model_name.toLowerCase().includes(keyword)) {
        return false
      }
      if (filter === 'attention') {
        return routeNeedsAttention(view, groups, defaultMinMargin)
      }
      return filter === 'all' || view.route.mode === filter
    })
    .sort((a, b) => {
      const byName = a.model_name.localeCompare(b.model_name)
      if (sort === 'name') return byName
      return (
        (requests.get(b.model_name) ?? 0) - (requests.get(a.model_name) ?? 0) ||
        byName
      )
    })
  const card = (view: ModelRouteView) => (
    <ModelRouteCard
      key={view.model_name}
      view={view}
      saving={save.isPending}
      group={group}
      defaultMinMargin={defaultMinMargin}
      defaultRetryTimes={settings.data?.retry_times}
      defaultMaxWait={settings.data?.max_wait_seconds}
      defaultOpen={Boolean(props.modelName)}
      onSave={(route, onSaved) =>
        save.mutate({
          route: { ...route, model_name: view.model_name },
          onSaved,
        })
      }
    />
  )
  const filters: { value: RouteFilter; label: string }[] = [
    { value: 'all', label: t('All models') },
    ...ROUTE_MODES.map((mode) => ({
      value: mode.value,
      label: t(mode.label),
    })),
    { value: 'attention', label: t('Needs attention') },
  ]
  const sorts: { value: RouteSort; label: string }[] = [
    { value: 'requests', label: t('Most requests in 24 hours first') },
    { value: 'name', label: t('By model name') },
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
        <Select
          value={sort}
          items={sorts}
          onValueChange={(value) => {
            if (value) setSort(value as RouteSort)
          }}
        >
          <SelectTrigger className='w-56' aria-label={t('Sort models')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {sorts.map((item) => (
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
          {t('{{count}} models', { count: shown.length })}
        </span>
        <div className='ml-auto flex flex-wrap items-center gap-2'>
          {groups.length > 1 && (
            <ToggleGroup
              variant='outline'
              size='sm'
              aria-label={t('Prices and margins of group')}
              value={[group]}
              onValueChange={(value) => {
                const next = value.find((item) => item !== group)
                if (next) setPickedGroup(next)
              }}
            >
              {groups.map((item) => (
                <ToggleGroupItem key={item} value={item} className='font-mono'>
                  {item}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )}
          <Button
            variant='outline'
            size='sm'
            disabled={!settings.data}
            onClick={() => setSettingsOpen(true)}
          >
            <Settings2 className='size-4' />
            {t('Routing settings')}
          </Button>
        </div>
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
        <div className='min-h-0 flex-1 [scrollbar-gutter:stable] space-y-2 overflow-y-auto pb-4 [overflow-anchor:none]'>
          {!props.modelName && (
            <div
              className={cn(
                'text-muted-foreground hidden items-center px-4 text-xs font-medium',
                ROUTE_ROW_GRID,
                ROUTE_ROW_GAP
              )}
            >
              <span className='pl-10'>{t('Model')}</span>
              <span>{t('Route mode')}</span>
              <span>{t('Lines')}</span>
              <span>{t('Success in 24 hours, one bar an hour')}</span>
              <span className='text-right'>{t('Requests')}</span>
              <span>{t('Margin range')}</span>
              <span>{t('Alerts')}</span>
              <span />
            </div>
          )}
          {shown.map(card)}
        </div>
      )}
    </div>
  )
}
