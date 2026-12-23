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

import {
  type LucideIcon,
  CircleCheck,
  CircleX,
  Clock,
  Layers,
  LoaderCircle,
  Timer,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber, formatPercent } from '@/lib/format'
import { cn } from '@/lib/utils'

import { liveSparklinePoints, liveSuccessRate } from '../../lib/live'
import type { LiveTasks } from '../../types'

const SPARK_WIDTH = 88
const SPARK_HEIGHT = 32

export interface LiveHistory {
  queued: number[]
  running: number[]
}

type Tone = 'warning' | 'brand' | 'success' | 'destructive'

const TONES: Record<Tone, string> = {
  warning: 'text-warning',
  brand: 'text-brand',
  success: 'text-success',
  destructive: 'text-destructive',
}

function LiveStatCard(props: {
  icon: LucideIcon
  tone: Tone
  label: string
  value: string
  loading: boolean
  history: number[]
  /** What the trend line covers, as a hover and screen reader text. */
  historyLabel?: string
  children?: ReactNode
}) {
  const Icon = props.icon
  const points = liveSparklinePoints(props.history, SPARK_WIDTH, SPARK_HEIGHT)
  return (
    <div className='bg-card min-w-0 rounded-2xl border px-5 py-4'>
      <div className='flex items-center gap-2 text-sm font-medium'>
        <Icon
          className={cn('size-4 shrink-0', TONES[props.tone])}
          aria-hidden='true'
        />
        <span className='truncate'>{props.label}</span>
      </div>
      <div className='mt-1 flex items-center justify-between gap-3'>
        {props.loading ? (
          <Skeleton className='h-9 w-16' />
        ) : (
          <div className='font-mono text-3xl font-semibold tabular-nums'>
            {props.value}
          </div>
        )}
        {points !== '' && (
          <svg
            viewBox={`0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}`}
            preserveAspectRatio='none'
            className={cn(
              'h-7 max-w-22 min-w-0 flex-1 overflow-visible',
              TONES[props.tone]
            )}
            role={props.historyLabel ? 'img' : undefined}
            aria-label={props.historyLabel}
            aria-hidden={props.historyLabel ? undefined : 'true'}
          >
            {props.historyLabel && <title>{props.historyLabel}</title>}
            <polyline
              points={points}
              fill='none'
              stroke='currentColor'
              strokeWidth='1.6'
              strokeLinejoin='round'
              strokeLinecap='round'
              vectorEffect='non-scaling-stroke'
            />
          </svg>
        )}
      </div>
      <div className='text-muted-foreground mt-1 min-h-5 text-xs'>
        {props.loading ? null : props.children}
      </div>
    </div>
  )
}

/** The five figures of the present moment across the top of the board. */
export function LiveStatCards(props: {
  tasks: LiveTasks | undefined
  loading: boolean
  history: LiveHistory
  onOpenFailures: () => void
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const tasks = props.tasks
  // Finished tasks have a history on the server, so their lines show the
  // last 24 hours; the queue and the running count only exist in the moment
  // and are drawn from what this page has seen.
  const hours = tasks?.hours ?? []
  const number = (value: number | undefined) => formatNumber(value ?? 0, locale)
  const rate = liveSuccessRate(tasks?.success ?? 0, tasks?.failure ?? 0)
  const longest = tasks?.queued_longest_seconds ?? 0
  const longestText =
    longest < 60
      ? t('{{count}} s', { count: longest })
      : t('{{count}} min', { count: Math.floor(longest / 60) })

  return (
    <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5'>
      <div className='bg-brand min-w-0 rounded-2xl px-5 py-4 text-white'>
        <div className='flex items-center gap-2 text-sm font-medium'>
          <Layers className='size-4 shrink-0' aria-hidden='true' />
          <span className='truncate'>{t('Unfinished tasks')}</span>
        </div>
        {props.loading ? (
          <Skeleton className='mt-2 h-8 w-16 bg-white/30' />
        ) : (
          <div className='mt-1 font-mono text-3xl font-semibold tabular-nums'>
            {number((tasks?.queued ?? 0) + (tasks?.running ?? 0))}
          </div>
        )}
        <div className='mt-1 min-h-5 text-xs text-white/85'>
          {props.loading
            ? null
            : t('{{queued}} queued, {{running}} generating', {
                queued: number(tasks?.queued),
                running: number(tasks?.running),
              })}
        </div>
      </div>
      <LiveStatCard
        icon={Clock}
        tone='warning'
        label={t('Queued')}
        value={number(tasks?.queued)}
        loading={props.loading}
        history={props.history.queued}
      >
        {(tasks?.queued ?? 0) > 0
          ? t('Longest wait {{time}}', { time: longestText })
          : t('Nothing is waiting')}
      </LiveStatCard>
      <LiveStatCard
        icon={LoaderCircle}
        tone='brand'
        label={t('Generating')}
        value={number(tasks?.running)}
        loading={props.loading}
        history={props.history.running}
      >
        {(tasks?.overdue ?? 0) > 0 ? (
          <span className='text-warning inline-flex items-center gap-1'>
            <Timer className='size-3.5' aria-hidden='true' />
            {t('{{count}} over 5 minutes', { count: tasks?.overdue ?? 0 })}
          </span>
        ) : (
          t('None over 5 minutes')
        )}
      </LiveStatCard>
      <LiveStatCard
        icon={CircleCheck}
        tone='success'
        label={t('Completed today')}
        value={number(tasks?.success)}
        loading={props.loading}
        history={hours.map((hour) => hour.success)}
        historyLabel={t('Last 24 hours')}
      >
        {rate == null ? (
          t('No finished tasks yet')
        ) : (
          <>
            {t('Success rate')}{' '}
            <span className='text-success font-semibold'>
              {formatPercent(rate)}
            </span>
          </>
        )}
      </LiveStatCard>
      <LiveStatCard
        icon={CircleX}
        tone='destructive'
        label={t('Failed today')}
        value={number(tasks?.failure)}
        loading={props.loading}
        history={hours.map((hour) => hour.failure)}
        historyLabel={t('Last 24 hours')}
      >
        <Button
          variant='link'
          size='sm'
          className='h-auto p-0 text-xs'
          onClick={props.onOpenFailures}
        >
          {t('View failure summary')}
        </Button>
      </LiveStatCard>
    </div>
  )
}
