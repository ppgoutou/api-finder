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
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Skeleton } from '@/components/ui/skeleton'
import type { TaskLog } from '@/features/usage-logs/types'
import { useUnixNow } from '@/features/video-studio/hooks/use-expiring-works'
import { useStudioBalance } from '@/features/video-studio/hooks/use-studio-balance'
import { formatWorkCost } from '@/features/video-studio/lib/work-cost'
import { isFinishedTask } from '@/features/video-studio/lib/work-retention'
import { formatNumber } from '@/lib/format'

import { useElapsedText } from '../../hooks/use-elapsed-text'
import { useRecentSpend, useTaskOutcomes } from '../../hooks/use-overview-data'
import { balanceDays } from '../../lib/overview'

function Stat(props: {
  label: string
  value: ReactNode
  note: string
  loading?: boolean
}) {
  return (
    <div className='bg-card p-4 sm:px-5'>
      <dt className='text-muted-foreground text-sm'>{props.label}</dt>
      <dd>
        {props.loading ? (
          <Skeleton className='my-1 h-7 w-24' />
        ) : (
          <p className='text-metric tabular-nums'>{props.value}</p>
        )}
        <p className='text-muted-foreground min-h-5 text-sm tabular-nums'>
          {props.loading ? '' : props.note}
        </p>
      </dd>
    </div>
  )
}

/** Balance, spend, success rate and running tasks, for someone using the API. */
export function UsageStrip(props: { tasks: readonly TaskLog[] }) {
  const { t } = useTranslation()
  const elapsedText = useElapsedText()
  const running = props.tasks.filter((task) => !isFinishedTask(task))
  const now = useUnixNow(running.length > 0 ? 1000 : undefined)
  const balance = useStudioBalance(null)
  const spend = useRecentSpend()
  const outcomes = useTaskOutcomes(running.length > 0)

  const days =
    balance.quota !== null && spend.data
      ? balanceDays({
          balance: balance.quota,
          spend: spend.data.week,
          firstChargeAt: spend.data.firstChargeAt,
          now,
        })
      : null
  let balanceNote = ''
  if (days !== null) {
    balanceNote =
      days < 1
        ? t('Less than a day left at your recent pace')
        : t('Days left at your recent pace: about {{count}}', { count: days })
  }

  const finished = outcomes.data
    ? outcomes.data.succeeded + outcomes.data.failed
    : 0
  let successRate = '-'
  let outcomeNote = outcomes.data ? t('No finished tasks') : ''
  if (outcomes.data && finished > 0) {
    // Rounded down, so a failure never reads as 100%.
    successRate = `${Math.floor((outcomes.data.succeeded / finished) * 100)}%`
    outcomeNote = t('{{succeeded}} succeeded, {{failed}} failed', {
      succeeded: formatNumber(outcomes.data.succeeded),
      failed: formatNumber(outcomes.data.failed),
    })
  }

  // The list holds the latest tasks only; the count covers the whole day.
  const runningCount = Math.max(running.length, outcomes.data?.running ?? 0)
  const longestWait = running.reduce(
    (longest, task) => Math.max(longest, now - task.submit_time),
    0
  )

  return (
    <dl className='bg-border rounded-card grid grid-cols-2 gap-px overflow-hidden border lg:grid-cols-4'>
      <Stat
        label={t('Balance')}
        value={balance.quota === null ? '-' : formatWorkCost(balance.quota)}
        note={balanceNote}
      />
      <Stat
        label={t('Spent today')}
        loading={spend.isLoading}
        value={spend.data ? formatWorkCost(spend.data.today) : '-'}
        note={
          spend.data
            ? t('Yesterday {{amount}}', {
                amount: formatWorkCost(spend.data.yesterday),
              })
            : ''
        }
      />
      <Stat
        label={t('Success rate, last 24 hours')}
        loading={outcomes.isLoading}
        value={successRate}
        note={outcomeNote}
      />
      <Stat
        label={t('Generating')}
        value={formatNumber(runningCount)}
        note={
          running.length > 0
            ? t('Longest wait {{time}}', { time: elapsedText(longestWait) })
            : ''
        }
      />
    </dl>
  )
}
