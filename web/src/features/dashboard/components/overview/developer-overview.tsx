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
import { useState } from 'react'

import { ErrorState } from '@/components/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { rememberedTaskIds } from '@/features/video-studio/lib/prompt-history'
import { useStatus } from '@/hooks/use-status'

import {
  useOverviewKeys,
  useOverviewTasks,
} from '../../hooks/use-overview-data'
import { useApiInfo } from '../../hooks/use-status-data'
import {
  apiBaseUrl,
  apiVideoTasks,
  frequentKey,
  guidedTask,
  usesApi,
} from '../../lib/overview'
import { AccessCard } from './access-card'
import { BalanceCard } from './balance-card'
import { FirstVideoGuide } from './first-video-guide'
import { KeyCard } from './key-card'
import { RecentCalls } from './recent-calls'
import { UsageStrip } from './usage-strip'

const COLUMNS_CLASS =
  'grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_17.5rem]'

/**
 * The API view: the way to a first video until one is made, then how the
 * calls are going.
 */
export function DeveloperOverview() {
  const { status } = useStatus()
  const { items: addresses } = useApiInfo()
  // Settled once per visit, so the finished first video can be downloaded.
  const [guide, setGuide] = useState<'open' | 'closed' | null>(null)
  const keysQuery = useOverviewKeys()
  const tasksQuery = useOverviewTasks(
    guide === 'open' && (keysQuery.data?.length ?? 0) > 0
  )
  const keys = keysQuery.data
  const tasks = tasksQuery.data

  if (!keys || !tasks) {
    if (keysQuery.isError || tasksQuery.isError) {
      return (
        <ErrorState
          onRetry={() => {
            void keysQuery.refetch()
            void tasksQuery.refetch()
          }}
        />
      )
    }
    return (
      <div className={COLUMNS_CLASS}>
        <Skeleton className='rounded-card h-96' />
        <Skeleton className='rounded-card h-44' />
      </div>
    )
  }

  const apiKey = frequentKey(keys)
  const baseUrl = apiBaseUrl(addresses[0]?.url, status?.server_address)
  const calls = apiVideoTasks(tasks, keys, rememberedTaskIds())
  if (guide === null) setGuide(usesApi(keys, calls) ? 'closed' : 'open')

  if (guide === 'open') {
    return (
      <div className={COLUMNS_CLASS}>
        <FirstVideoGuide
          apiKey={apiKey}
          task={guidedTask(calls)}
          baseUrl={baseUrl}
          onDone={() => setGuide('closed')}
        />
        <div className='grid gap-4'>
          <BalanceCard />
          <AccessCard baseUrl={baseUrl} />
        </div>
      </div>
    )
  }

  return (
    <div className='flex flex-col gap-4'>
      <UsageStrip tasks={tasks} />
      <div className={COLUMNS_CLASS}>
        <RecentCalls tasks={tasks} />
        <div className='grid gap-4'>
          {apiKey && <KeyCard apiKey={apiKey} />}
          <AccessCard baseUrl={baseUrl} />
        </div>
      </div>
    </div>
  )
}
