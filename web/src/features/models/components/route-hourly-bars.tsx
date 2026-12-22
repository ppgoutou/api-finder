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
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  CARD_RATE_FILL_CLASS,
  cardRateGrade,
} from '@/features/pricing/lib/card-performance'
import dayjs from '@/lib/dayjs'
import { formatPercent } from '@/lib/format'
import { cn } from '@/lib/utils'

import { routeSuccessRate } from '../lib/route-stats'
import type { RouteLineHour } from '../types'

/** The bar colour of one hour: by its success rate, muted without requests. */
function hourFillClass(hour: RouteLineHour): string {
  if (hour.total <= 0) return 'bg-muted-foreground/20'
  return CARD_RATE_FILL_CLASS[cardRateGrade(routeSuccessRate(hour))]
}

/**
 * A line's or a model's success by clock hour, one bar an hour, oldest on
 * the left. An hour without requests stays muted rather than green, which
 * the pricing card's sparkline cannot show; with details each bar tells
 * its hour and counts on hover.
 */
export function RouteHourlyBars(props: {
  hours: RouteLineHour[]
  /** Accessible name of the whole strip. */
  label: string
  /** Wider bars with a tooltip each, for the expanded line table. */
  details?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  if (props.hours.length === 0) {
    return <span className='text-muted-foreground text-xs'>—</span>
  }
  const barClass = props.details
    ? 'h-6 w-2'
    : 'h-5 w-1 xl:w-auto xl:min-w-1 xl:flex-1'
  return (
    <span
      role='img'
      aria-label={props.label}
      className={cn(
        'flex items-end',
        props.details ? 'gap-[3px]' : 'gap-0.5',
        props.className
      )}
    >
      {props.hours.map((hour) => {
        const bar = (
          <span
            key={hour.ts}
            data-total={hour.total}
            className={cn(
              'rounded-[2px]',
              props.details && 'shrink-0',
              barClass,
              hourFillClass(hour)
            )}
          />
        )
        if (!props.details) return bar
        const start = dayjs.unix(hour.ts)
        return (
          <Tooltip key={hour.ts}>
            <TooltipTrigger render={bar} />
            <TooltipContent side='top' className='font-mono text-xs'>
              <div className='font-medium'>
                {start.format('MM-DD HH:00')} – {start.format('HH:59')}
              </div>
              <div>
                {hour.total > 0
                  ? `${formatPercent(routeSuccessRate(hour))} · ${t(
                      '{{successes}} / {{total}} succeeded',
                      { successes: hour.successes, total: hour.total }
                    )}`
                  : t('No requests this hour')}
              </div>
            </TooltipContent>
          </Tooltip>
        )
      })}
    </span>
  )
}
