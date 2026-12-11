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
import { useTranslation } from 'react-i18next'

import {
  formatUptimePct,
  getSuccessRateDotClass,
  getSuccessRateTextClass,
} from '@/features/performance-metrics/lib/format'
import dayjs from '@/lib/dayjs'
import { cn } from '@/lib/utils'

import type { CardPerformance } from '../hooks/use-card-performance'
import { formatCardLatency } from '../lib/card-performance'
import { UptimeSparkline } from './model-details-uptime-sparkline'
import { RollingPrice } from './rolling-price'

/** Bars drawn while a model has no recent requests, matching a full strip. */
const PLACEHOLDER_BARS = 24

interface ModelCardPerformanceProps {
  /** Absent while loading and for models without recent requests. */
  performance?: CardPerformance
  /** Video and image models label the latency as generation time. */
  generates: boolean
  dimmed?: boolean
}

/**
 * The success rate, average time and hourly success bars of a model on its
 * pricing card. Numbers roll in when the metrics arrive and the bars grow
 * from the baseline; hovering a bar shows that hour's success rate.
 */
export function ModelCardPerformance(props: ModelCardPerformanceProps) {
  const { t } = useTranslation()
  const successRate = props.performance?.successRate ?? Number.NaN
  const hasRate = Number.isFinite(successRate)
  const series = (props.performance?.series ?? []).map((point) => ({
    date: String(point.ts),
    uptime_pct: Math.min(100, Math.max(0, point.success_rate)),
    incidents: point.success_rate < 100 ? 1 : 0,
    outage_minutes: 0,
  }))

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
        <span className='flex items-center gap-1.5'>
          <span
            aria-hidden
            className={cn(
              'size-1.5 shrink-0 rounded-full',
              hasRate
                ? getSuccessRateDotClass(successRate)
                : 'bg-muted-foreground/40'
            )}
          />
          {t('Success rate')}
          <RollingPrice
            value={hasRate ? formatUptimePct(successRate) : '—'}
            className={cn(
              'font-mono font-semibold tabular-nums',
              hasRate && getSuccessRateTextClass(successRate)
            )}
          />
        </span>
        <span className='flex items-center gap-1.5'>
          {props.generates
            ? t('Average generation time')
            : t('Average latency')}
          <RollingPrice
            value={formatCardLatency(props.performance?.avgLatencyMs ?? 0, t)}
            className='text-foreground/80 font-mono font-semibold tabular-nums'
          />
        </span>
      </div>
      {series.length > 0 ? (
        <UptimeSparkline
          series={series}
          size='card'
          showOverall={false}
          className='w-full'
          label={`${t('Success rate')} ${hasRate ? formatUptimePct(successRate) : '—'}`}
          formatDate={(date) => dayjs.unix(Number(date)).format('MM-DD HH:mm')}
        />
      ) : (
        <div aria-hidden className='flex h-4 items-end'>
          {Array.from({ length: PLACEHOLDER_BARS }, (_, index) => (
            <span key={index} className='flex flex-1 justify-center'>
              <span className='bg-muted h-1 w-4/5 rounded-[2px]' />
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
