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

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ErrorState } from '@/components/error-state'
import { Button } from '@/components/ui/button'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import {
  getLiveTasks,
  getLiveUpstream,
  getLiveUsage,
  getOpsSupplierBalances,
} from '../../api'
import {
  LIVE_REFRESH_MS,
  liveModelColors,
  pushLiveSample,
} from '../../lib/live'
import { LiveBalancePanel } from './live-balance-panel'
import { LiveFailuresDialog } from './live-failures-dialog'
import { LiveModelsPanel } from './live-models-panel'
import { LiveProgressPanel } from './live-progress-panel'
import { LiveStatCards, type LiveHistory } from './live-stat-cards'
import { LiveUsagePanel } from './live-usage-panel'

const LIVE_QUERY_KEY = ['dashboard', 'live'] as const
const EMPTY_HISTORY: LiveHistory = {
  queued: [],
  running: [],
  success: [],
  failure: [],
}

/**
 * The present moment for administrators: unfinished tasks, today's usage and
 * every supplier wallet. Each part asks the server at its own pace, and none
 * asks while the tab is hidden.
 */
export function LiveBoard() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [failuresOpen, setFailuresOpen] = useState(false)
  const [history, setHistory] = useState<LiveHistory>(EMPTY_HISTORY)

  const tasks = useQuery({
    queryKey: [...LIVE_QUERY_KEY, 'tasks'],
    queryFn: async () => requireServerSuccess(await getLiveTasks()),
    select: (res) => res.data,
    refetchInterval: LIVE_REFRESH_MS.tasks,
    refetchIntervalInBackground: false,
  })
  const usage = useQuery({
    queryKey: [...LIVE_QUERY_KEY, 'usage'],
    queryFn: async () => requireServerSuccess(await getLiveUsage()),
    select: (res) => res.data,
    refetchInterval: LIVE_REFRESH_MS.usage,
    refetchIntervalInBackground: false,
  })
  // Balances are read live from each supplier and the days they last need
  // each channel's recent spending, so the two travel together, rarely.
  const balances = useQuery({
    queryKey: [...LIVE_QUERY_KEY, 'balances'],
    queryFn: async () => {
      const [suppliers, upstream] = await Promise.all([
        getOpsSupplierBalances(),
        getLiveUpstream(),
      ])
      return {
        suppliers: requireServerSuccess(suppliers).data.suppliers,
        upstream: requireServerSuccess(upstream).data,
      }
    },
    refetchInterval: LIVE_REFRESH_MS.balances,
    refetchIntervalInBackground: false,
    staleTime: LIVE_REFRESH_MS.usage,
  })

  const sample = tasks.data
  useEffect(() => {
    if (!sample) return
    setHistory((previous) => ({
      queued: pushLiveSample(previous.queued, sample.queued),
      running: pushLiveSample(previous.running, sample.running),
      success: pushLiveSample(previous.success, sample.success),
      failure: pushLiveSample(previous.failure, sample.failure),
    }))
  }, [sample])

  const taskModels = tasks.data?.models
  const usageModels = usage.data?.models
  const colors = useMemo(
    () =>
      liveModelColors([
        ...(taskModels ?? []).map((model) => model.model_name),
        ...(usageModels ?? []).map((model) => model.name),
      ]),
    [taskModels, usageModels]
  )

  const refreshing = tasks.isFetching || usage.isFetching || balances.isFetching
  const updatedAt = tasks.dataUpdatedAt
    ? new Date(tasks.dataUpdatedAt).toLocaleTimeString()
    : null

  if (tasks.isError && !tasks.data) {
    return (
      <ErrorState
        title={t('Failed to load the live board')}
        description={tasks.error.message}
        onRetry={() => void tasks.refetch()}
      />
    )
  }

  return (
    <div className='space-y-3'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <p className='text-muted-foreground flex items-center gap-2 text-xs'>
          <span className='bg-success size-2 rounded-full' aria-hidden='true' />
          {updatedAt
            ? t('Live, updated {{time}}', { time: updatedAt })
            : t('Loading...')}
        </p>
        <Button
          variant='outline'
          size='sm'
          disabled={refreshing}
          onClick={() =>
            void queryClient.invalidateQueries({ queryKey: LIVE_QUERY_KEY })
          }
        >
          <RefreshCw
            className={cn('size-4', refreshing && 'animate-spin')}
            aria-hidden='true'
          />
          {t('Refresh')}
        </Button>
      </div>

      <LiveStatCards
        tasks={tasks.data}
        loading={tasks.isLoading}
        history={history}
        onOpenFailures={() => setFailuresOpen(true)}
      />

      <div className='grid gap-3 xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]'>
        <LiveProgressPanel
          tasks={tasks.data}
          loading={tasks.isLoading}
          colors={colors}
        />
        <LiveUsagePanel usage={usage.data} loading={usage.isLoading} />
      </div>

      <div className='grid gap-3 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]'>
        <LiveModelsPanel
          usage={usage.data}
          loading={usage.isLoading}
          colors={colors}
        />
        <LiveBalancePanel
          suppliers={balances.data?.suppliers}
          upstream={balances.data?.upstream}
          channels={usage.data?.channels}
          loading={balances.isLoading}
          error={balances.isError ? balances.error.message : null}
        />
      </div>

      <p className='text-muted-foreground text-xs'>
        {t(
          'Refreshes on its own: tasks every 10 seconds, usage every 60 seconds, balances every 10 minutes. Paused while this tab is hidden.'
        )}
      </p>

      <LiveFailuresDialog open={failuresOpen} onOpenChange={setFailuresOpen} />
    </div>
  )
}
