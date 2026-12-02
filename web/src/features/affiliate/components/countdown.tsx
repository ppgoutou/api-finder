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

import { cn } from '@/lib/utils'

import { DAY_SECONDS, useNowSeconds } from '../hooks/use-promo'

interface CountdownProps {
  /** Unix seconds the countdown runs to */
  endsAt: number
  /** `lg` for the hero, `sm` for the sticky bar and closing panel */
  size?: 'lg' | 'sm'
  className?: string
}

/** Days, hours, minutes and seconds left, ticking every second. */
export function Countdown(props: CountdownProps) {
  const { t } = useTranslation()
  const now = useNowSeconds(1000)
  const left = Math.max(props.endsAt - now, 0)
  const units = [
    { label: t('Days'), value: Math.floor(left / DAY_SECONDS) },
    { label: t('Hours'), value: Math.floor((left % DAY_SECONDS) / 3600) },
    { label: t('Minutes'), value: Math.floor((left % 3600) / 60) },
    { label: t('Seconds'), value: left % 60 },
  ]
  const large = props.size !== 'sm'

  if (!large) {
    return (
      <span
        role='timer'
        className={cn(
          'font-display font-semibold tabular-nums',
          props.className
        )}
      >
        {t('{{days}}d {{hours}}:{{minutes}}:{{seconds}}', {
          days: units[0].value,
          hours: String(units[1].value).padStart(2, '0'),
          minutes: String(units[2].value).padStart(2, '0'),
          seconds: String(units[3].value).padStart(2, '0'),
        })}
      </span>
    )
  }

  return (
    <div
      role='timer'
      aria-label={t('Ends in {{days}} days {{hours}} hours', {
        days: units[0].value,
        hours: units[1].value,
      })}
      className={cn(
        'flex items-start justify-center gap-2 sm:gap-3',
        props.className
      )}
    >
      {units.map((unit, index) => (
        <div key={unit.label} className='flex items-start gap-2 sm:gap-3'>
          {index > 0 ? (
            <span
              aria-hidden
              className='font-display pt-3 text-3xl text-white/30 sm:pt-4 sm:text-5xl'
            >
              :
            </span>
          ) : null}
          <div className='flex flex-col items-center gap-2'>
            <div className='rounded-card relative flex h-16 w-16 items-center justify-center overflow-hidden border border-white/15 bg-white/[0.07] shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_20px_40px_-20px_rgba(239,68,68,0.6)] backdrop-blur sm:h-24 sm:w-24'>
              <span
                aria-hidden
                className='absolute inset-x-0 top-1/2 h-px bg-black/30'
              />
              <span
                key={unit.value}
                className='affiliate-tick font-display text-3xl font-bold tabular-nums sm:text-5xl'
              >
                {String(unit.value).padStart(2, '0')}
              </span>
            </div>
            <span className='text-caption text-white/55'>{unit.label}</span>
          </div>
        </div>
      ))}
    </div>
  )
}
