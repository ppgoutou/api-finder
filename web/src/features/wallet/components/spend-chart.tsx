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
import dayjs from 'dayjs'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { formatQuota } from '@/lib/format'
import { cn } from '@/lib/utils'

import type { DailySpend } from '../lib/spend'

interface SpendChartProps {
  days: DailySpend[]
  totalQuota: number
  averageQuota: number
  /** The light look on the VIP card's dark stage. */
  night?: boolean
  className?: string
}

/**
 * Daily spending over the last 30 days as thin bars. Hovering a bar puts
 * that day's figure in the header; a hidden table carries the same numbers
 * for screen readers.
 */
export function SpendChart(props: SpendChartProps) {
  const { t } = useTranslation()
  const [hovered, setHovered] = useState<number | null>(null)
  const max = Math.max(...props.days.map((day) => day.quota), 0)
  const lastIndex = props.days.length - 1
  const hoveredDay = hovered === null ? undefined : props.days[hovered]
  const night = props.night === true
  const labelIndexes = [0, Math.floor(lastIndex / 2), lastIndex]

  return (
    <figure
      className={cn(
        'rounded-card border px-4 pt-3 pb-2.5',
        night
          ? 'border-white/10 bg-gradient-to-b from-white/[0.07] to-white/[0.02]'
          : 'bg-muted/60 border-border',
        props.className
      )}
    >
      <figcaption
        className={cn(
          'flex items-baseline justify-between gap-3 text-xs',
          night ? 'text-white/60' : 'text-muted-foreground'
        )}
      >
        <span>
          {t('Last 30 days')}{' '}
          <b
            className={cn(
              'font-semibold tabular-nums',
              night ? 'text-white' : 'text-foreground'
            )}
          >
            {formatQuota(props.totalQuota)}
          </b>
        </span>
        <span aria-live='polite' className='tabular-nums'>
          {hoveredDay
            ? `${dayjs.unix(hoveredDay.start).format('MM-DD')} · ${formatQuota(hoveredDay.quota)}`
            : t('Daily average {{amount}}', {
                amount: formatQuota(props.averageQuota),
              })}
        </span>
      </figcaption>
      <div
        aria-hidden
        className='mt-2.5 flex h-14 items-end gap-0.5'
        onPointerLeave={() => setHovered(null)}
      >
        {props.days.map((day, index) => {
          const height = max > 0 ? Math.max((day.quota / max) * 100, 6) : 6
          const active = hovered === index
          let fill = night ? 'bg-accent-night/55' : 'bg-brand/45'
          if (day.quota <= 0) fill = night ? 'bg-white/10' : 'bg-foreground/10'
          if (index === lastIndex && day.quota > 0) {
            fill = night ? 'bg-accent-night' : 'bg-brand'
          }
          return (
            <div
              key={day.start}
              className='flex h-full min-w-0 flex-1 items-end'
              onPointerEnter={() => setHovered(index)}
            >
              <div
                className={cn(
                  'w-full rounded-t-[3px] transition-colors',
                  fill,
                  active && (night ? 'bg-white' : 'bg-brand-hover')
                )}
                style={{ height: `${height}%` }}
              />
            </div>
          )
        })}
      </div>
      <div
        aria-hidden
        className={cn(
          'mt-1.5 flex justify-between text-micro tabular-nums',
          night ? 'text-white/50' : 'text-muted-foreground'
        )}
      >
        {labelIndexes.map((index) => (
          <span key={index}>
            {index === lastIndex
              ? t('Today')
              : dayjs.unix(props.days[index]?.start ?? 0).format('MM-DD')}
          </span>
        ))}
      </div>
      <table className='sr-only'>
        <caption>{t('Spending per day, last 30 days')}</caption>
        <thead>
          <tr>
            <th scope='col'>{t('Date')}</th>
            <th scope='col'>{t('Spent')}</th>
          </tr>
        </thead>
        <tbody>
          {props.days.map((day) => (
            <tr key={day.start}>
              <td>{dayjs.unix(day.start).format('YYYY-MM-DD')}</td>
              <td>{formatQuota(day.quota)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}
