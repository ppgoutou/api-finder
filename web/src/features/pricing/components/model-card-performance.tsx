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
import { Check, Clock } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import dayjs from '@/lib/dayjs'
import { cn } from '@/lib/utils'

import {
  CARD_PERFORMANCE_HOURS,
  type CardPerformance,
} from '../hooks/use-card-performance'
import {
  CARD_RATE_FILL_CLASS,
  CARD_RATE_TEXT_CLASS,
  cardRateGrade,
  cardVerdict,
  formatApproxLatency,
  formatCardLatency,
  formatCardRate,
  MIN_CARD_BARS,
  type CardVerdict,
} from '../lib/card-performance'
import { UptimeSparkline } from './model-details-uptime-sparkline'
import { RollingPrice } from './rolling-price'

const VERDICT_LABEL: Record<CardVerdict, string> = {
  'all-succeeded': 'Recent requests all succeeded',
  normal: 'Running normally',
  collecting: 'Collecting data',
}

interface ModelCardPerformanceProps {
  /** Absent while loading and for models without requests in 7 days. */
  performance?: CardPerformance
  /** Average time of the model's series, for a model without requests. */
  seriesLatencyMs?: number
  /** Video and image models label the latency as generation time. */
  generates: boolean
  /** The model is unavailable: the strip fades, and says nothing without data. */
  dimmed?: boolean
}

/**
 * A model's recent performance on its pricing card, in one of three forms:
 * - enough requests: success rate, average time and hourly success bars,
 *   from the last 24 hours or, when those were quiet, the last 7 days;
 * - few requests: a verdict instead of a noisy rate, and a rounded time;
 * - none in 7 days: that the model is available and monitored, with the
 *   series' average time when its other models have one.
 * Request counts are never shown.
 */
export function ModelCardPerformance(props: ModelCardPerformanceProps) {
  const { t } = useTranslation()
  const performance = props.performance
  const timeLabel = props.generates
    ? t('Average generation time')
    : t('Average latency')

  if (!performance) {
    if (props.dimmed) return null
    return (
      <PerformanceRow>
        <span className='text-success flex items-center gap-2 font-medium'>
          <span
            aria-hidden
            className='bg-uptime-up uptime-live-dot size-1.5 shrink-0 rounded-full'
          />
          {t('Available · monitored live')}
        </span>
        {props.seriesLatencyMs !== undefined && (
          <TimeValue
            label={t('Series average time')}
            value={formatApproxLatency(props.seriesLatencyMs, t)}
          />
        )}
      </PerformanceRow>
    )
  }

  if (performance.sample === 'few') {
    const verdict = cardVerdict(performance.successRate)
    return (
      <PerformanceRow dimmed={props.dimmed}>
        <span
          className={cn(
            'flex items-center gap-1.5 font-medium',
            verdict === 'collecting' ? 'text-muted-foreground' : 'text-success'
          )}
        >
          {verdict !== 'collecting' && (
            <Check aria-hidden className='size-3.5 shrink-0' />
          )}
          {t(VERDICT_LABEL[verdict])}
        </span>
        {performance.avgLatencyMs > 0 && (
          <TimeValue
            label={timeLabel}
            value={formatApproxLatency(performance.avgLatencyMs, t)}
            asIcon
          />
        )}
      </PerformanceRow>
    )
  }

  const successRate = performance.successRate
  const hasRate = Number.isFinite(successRate)
  const series = performance.series.map((point) => ({
    date: String(point.ts),
    uptime_pct: Math.min(100, Math.max(0, point.success_rate)),
    incidents: point.success_rate < 100 ? 1 : 0,
    outage_minutes: 0,
  }))

  return (
    <PerformanceRow
      dimmed={props.dimmed}
      bars={
        series.length >= MIN_CARD_BARS && (
          <UptimeSparkline
            series={series}
            size='card'
            showOverall={false}
            className='w-full'
            label={`${t('Success rate')} ${formatCardRate(successRate)}`}
            formatDate={(date) =>
              dayjs.unix(Number(date)).format('MM-DD HH:mm')
            }
          />
        )
      }
    >
      <span className='flex items-center gap-1.5'>
        <span
          aria-hidden
          className={cn(
            'size-1.5 shrink-0 rounded-full',
            hasRate
              ? CARD_RATE_FILL_CLASS[cardRateGrade(successRate)]
              : 'bg-muted-foreground/40'
          )}
        />
        {t('Success rate (short)')}
        <RollingPrice
          value={formatCardRate(successRate)}
          className={cn(
            'font-mono font-semibold tabular-nums',
            hasRate && CARD_RATE_TEXT_CLASS[cardRateGrade(successRate)]
          )}
        />
        {performance.windowHours > CARD_PERFORMANCE_HOURS && (
          <span
            title={t('Last 7 days')}
            className='bg-muted text-muted-foreground text-micro rounded-md px-1.5'
          >
            {t('7d')}
          </span>
        )}
      </span>
      <TimeValue
        label={timeLabel}
        value={formatCardLatency(performance.avgLatencyMs, t)}
        asIcon
        rolls
      />
    </PerformanceRow>
  )
}

function PerformanceRow(props: {
  children: ReactNode
  bars?: ReactNode
  dimmed?: boolean
}) {
  const { t } = useTranslation()
  return (
    <div
      role='group'
      aria-label={t('Performance')}
      data-testid='model-card-performance'
      className={cn(
        'flex min-w-0 flex-col gap-1.5',
        props.dimmed && 'opacity-50'
      )}
    >
      <div className='text-muted-foreground flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs'>
        {props.children}
      </div>
      {props.bars}
    </div>
  )
}

function TimeValue(props: {
  label: string
  value: string
  /** A clock stands for the label, which stays as its name and tooltip. */
  asIcon?: boolean
  rolls?: boolean
}) {
  const valueClass = 'text-foreground/80 font-mono font-semibold tabular-nums'
  return (
    <span className='flex items-center gap-1.5'>
      {props.asIcon ? (
        <Clock
          role='img'
          aria-label={props.label}
          className='size-3.5 shrink-0'
        >
          <title>{props.label}</title>
        </Clock>
      ) : (
        props.label
      )}
      {props.rolls ? (
        <RollingPrice value={props.value} className={valueClass} />
      ) : (
        <span className={valueClass}>{props.value}</span>
      )}
    </span>
  )
}
