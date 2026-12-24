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
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import {
  StaticDataTable,
  type StaticDataTableColumn,
} from '@/components/data-table'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'

import { getModelRoutes } from '../../api'
import { modelsQueryKeys } from '../../lib'
import {
  hasOwnRouteSettings,
  ROUTE_MODES,
  routeModeLabel,
  SESSION_MODES,
} from '../../lib/route-modes'
import type { ModelRouteView } from '../../types'

/** The models whose own route settings come before the shared ones. */
export function OwnSettingsModels() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const routes = useQuery({
    queryKey: modelsQueryKeys.routes(),
    queryFn: async () =>
      requireServerSuccess(await getModelRoutes()).data ?? [],
  })
  if (routes.isPending) return <LoadingState />
  if (routes.isError) {
    return <ErrorState onRetry={() => void routes.refetch()} />
  }
  const models = routes.data.filter((view) => hasOwnRouteSettings(view.route))
  if (models.length === 0) {
    return <EmptyState title={t('No model has its own settings')} bordered />
  }

  const shared = (
    <span className='text-muted-foreground'>
      {t('Follow the shared settings')}
    </span>
  )
  const columns: StaticDataTableColumn<ModelRouteView>[] = [
    {
      id: 'model',
      header: t('Model'),
      cell: (view) => <span className='font-mono'>{view.model_name}</span>,
    },
    {
      id: 'mode',
      header: t('Route mode'),
      cell: ({ route }) => (
        <div className='space-y-0.5'>
          <div>
            {route.mode === ROUTE_MODES[0].value
              ? shared
              : t(routeModeLabel(route.mode))}
          </div>
          {Object.entries(route.group_routes ?? {}).map(([group, own]) => (
            <div key={group} className='text-muted-foreground text-xs'>
              <span className='font-mono'>{group}</span>:{' '}
              {t(routeModeLabel(own.mode))}
            </div>
          ))}
        </div>
      ),
    },
    {
      id: 'margin',
      header: t('Minimum margin'),
      cell: ({ route }) =>
        route.min_margin_percent === undefined
          ? shared
          : `${formatNumber(route.min_margin_percent, locale)}%`,
    },
    {
      id: 'retries',
      header: t('Maximum retries'),
      cell: ({ route }) =>
        route.retry_times === undefined
          ? shared
          : formatNumber(route.retry_times, locale),
    },
    {
      id: 'wait',
      header: t('Longest wait (seconds)'),
      cell: ({ route }) =>
        route.max_wait_seconds === undefined
          ? shared
          : formatNumber(route.max_wait_seconds, locale),
    },
    {
      id: 'session',
      header: t('Session behavior'),
      cell: ({ route }) => {
        const mode = SESSION_MODES.find(
          (item) => item.value === route.session_mode
        )
        return mode ? t(mode.label) : shared
      },
    },
    {
      id: 'actions',
      header: '',
      cell: (view) => (
        <Button
          variant='outline'
          size='sm'
          nativeButton={false}
          aria-label={t('Route settings of {{name}}', {
            name: view.model_name,
          })}
          render={
            <Link
              to='/models/detail/$modelName'
              params={{ modelName: view.model_name }}
              search={{ tab: 'routes' }}
            />
          }
        >
          {t('Settings')}
        </Button>
      ),
    },
  ]
  return (
    <StaticDataTable
      columns={columns}
      data={models}
      getRowKey={(view) => view.model_name}
    />
  )
}
