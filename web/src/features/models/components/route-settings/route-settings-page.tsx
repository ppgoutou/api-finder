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
import { useLocation } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { getPolicyConfig } from '@/features/system-settings/request-policies/api'
import { requireServerSuccess } from '@/lib/server-error-message'

import { getModelRouteSettings } from '../../api'
import { modelsQueryKeys } from '../../lib'
import { RouteSettingsEditor } from './route-settings-editor'
import { RouteSettingsFrame } from './route-settings-frame'

/**
 * Every routing setting shared by all models on one page: choosing a line,
 * retries, sessions, auto pause and alerts.
 */
export function RouteSettingsPage() {
  const { t } = useTranslation()
  const hash = useLocation({ select: (location) => location.hash })
  const policy = useQuery({
    queryKey: ['request-policy'],
    queryFn: getPolicyConfig,
    staleTime: Infinity,
  })
  const settings = useQuery({
    queryKey: modelsQueryKeys.routeSettings(),
    queryFn: async () => {
      const { data } = requireServerSuccess(await getModelRouteSettings())
      if (!data) throw new Error(t('Failed to load settings'))
      return data
    },
  })

  if (policy.data && settings.data) {
    return (
      <RouteSettingsEditor
        options={policy.data.options}
        settings={settings.data}
        startAt={hash}
      />
    )
  }
  return (
    <RouteSettingsFrame>
      {policy.isError || settings.isError ? (
        <ErrorState
          title={t('Failed to load settings')}
          onRetry={() => {
            if (policy.isError) void policy.refetch()
            if (settings.isError) void settings.refetch()
          }}
        />
      ) : (
        <LoadingState />
      )}
    </RouteSettingsFrame>
  )
}
