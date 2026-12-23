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
import { Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

import { newYearCountdown } from '../lib/new-year-countdown'

function twoDigits(value: number): string {
  return String(value).padStart(2, '0')
}

/**
 * Days, hours, minutes and seconds to midnight on 1 January by the visitor's
 * clock; from midnight it wishes a happy new year instead.
 */
export function NewYearCountdown(props: { className?: string }) {
  const { t } = useTranslation()
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const countdown = newYearCountdown(now)

  if (countdown.phase === 'celebrating') {
    return (
      <p
        className={cn(
          'font-display flex items-center gap-[0.4em] text-[2em] leading-none font-bold',
          props.className
        )}
      >
        <span className='newyear-shimmer'>
          {t('Happy New Year {{year}}', { year: countdown.year })}
        </span>
        <Sparkles className='newyear-icon size-[0.8em]' aria-hidden />
      </p>
    )
  }

  const cells = [
    { value: countdown.days, unit: t('Days') },
    { value: countdown.hours, unit: t('Hours') },
    { value: countdown.minutes, unit: t('Minutes') },
    { value: countdown.seconds, unit: t('Seconds') },
  ]

  return (
    <div
      role='timer'
      aria-label={t('Time left until {{year}}', { year: countdown.year })}
      className={cn('flex flex-col gap-[0.4em]', props.className)}
    >
      <p className='flex items-center gap-[0.4em] text-[0.8125em] tracking-wide text-white/70'>
        <Sparkles className='newyear-icon size-[1em]' aria-hidden />
        {t('Until {{year}}', { year: countdown.year })}
      </p>
      {/* Screen readers get the label above; the ticking digits stay quiet. */}
      <div className='flex gap-[0.5em]' aria-hidden>
        {cells.map((cell) => (
          <div
            key={cell.unit}
            className='newyear-cell flex w-[3.75em] flex-col items-center rounded-[0.6em] py-[0.4em]'
          >
            <span className='newyear-shimmer font-display text-[1.75em] leading-none font-bold tabular-nums'>
              {twoDigits(cell.value)}
            </span>
            <span className='mt-[0.2em] text-[max(0.625rem,0.75em)] text-white/60'>
              {cell.unit}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
