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
import { type ReactNode, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

import { Countdown } from './countdown'

interface PromoStickyBarProps {
  endsAt: number
  percent: number
  cta: ReactNode
}

/** After the hero scrolls away, a bar keeps the countdown and the button in view. */
export function PromoStickyBar(props: PromoStickyBarProps) {
  const { t } = useTranslation()
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const update = () => setVisible(window.scrollY > window.innerHeight * 0.8)
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [])

  return (
    <div
      aria-hidden={!visible}
      inert={!visible}
      className={cn(
        'fixed inset-x-0 bottom-4 z-40 flex justify-center px-4 transition-all duration-300 md:bottom-6',
        visible
          ? 'translate-y-0 opacity-100'
          : 'pointer-events-none translate-y-6 opacity-0'
      )}
    >
      <div className='border-destructive/40 bg-night/90 flex max-w-[calc(100%-4.5rem)] items-center gap-3 rounded-full border py-2 pr-2 pl-4 text-white shadow-[0_10px_40px_-10px_rgba(239,68,68,0.6)] backdrop-blur md:gap-4 md:pl-5'>
        <span className='hidden text-sm font-semibold sm:inline'>
          {t('{{percent}}% commission ends in', { percent: props.percent })}
        </span>
        <Countdown
          endsAt={props.endsAt}
          size='sm'
          className='text-warning text-sm md:text-base'
        />
        {props.cta}
      </div>
    </div>
  )
}
