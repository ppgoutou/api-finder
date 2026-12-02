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

import { Button } from '@/components/ui/button'
import type { AffiliateProgram } from '@/features/wallet/types'

import { DAY_SECONDS, useEndLabels, useNowSeconds } from '../hooks/use-promo'
import { Countdown } from './countdown'

interface AffiliateHeroProps {
  program: AffiliateProgram
  siteName: string
  /** Promotion name, or the program name when no promotion runs */
  eyebrow: string
  rateSummary: string
  primaryCta: ReactNode
  /** Short reassurances under the buttons */
  perks: string[]
}

/**
 * The first screen: snow, a huge commission figure and, during a
 * promotion, the countdown to the rate dropping.
 */
export function AffiliateHero(props: AffiliateHeroProps) {
  const { t } = useTranslation()
  const program = props.program
  const promoActive = program.promo_ends_at > 0
  const labels = useEndLabels(program.promo_ends_at)
  const now = useNowSeconds()
  const lastDay = promoActive && program.promo_ends_at - now < DAY_SECONDS

  return (
    <section className='relative isolate overflow-hidden px-6 pt-32 pb-20 md:pt-40 md:pb-28'>
      <div
        aria-hidden
        className='pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_55%_45%_at_15%_10%,rgba(239,68,68,0.32),transparent_70%),radial-gradient(ellipse_50%_45%_at_85%_15%,rgba(34,197,94,0.22),transparent_70%),radial-gradient(ellipse_60%_40%_at_50%_100%,rgba(250,204,21,0.12),transparent_70%)]'
      />
      <div
        aria-hidden
        className='pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(rgba(255,255,255,0.04)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.04)_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_70%_60%_at_50%_30%,black,transparent)] bg-[size:72px_72px]'
      />
      {promoActive ? (
        <div aria-hidden className='affiliate-snow -z-10' />
      ) : null}

      <div className='mx-auto max-w-5xl text-center'>
        <span className='text-eyebrow border-destructive/40 bg-destructive/15 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-white/90 uppercase'>
          <span className='relative flex size-2'>
            <span className='bg-destructive absolute inline-flex size-full animate-ping rounded-full opacity-75' />
            <span className='bg-destructive relative inline-flex size-2 rounded-full' />
          </span>
          {props.eyebrow}
          {promoActive ? (
            <span className='text-white/60'>
              · {t('Ends {{time}}', { time: labels.endTime })}
            </span>
          ) : null}
        </span>

        <h1 className='mt-8'>
          <span className='block text-[clamp(1.75rem,4.5vw,3.25rem)] font-semibold tracking-tight text-white/85'>
            {t('Promote {{name}}', { name: props.siteName })}
          </span>
          <span className='mt-2 flex items-end justify-center gap-3 leading-none'>
            <span className='font-display from-warning via-destructive to-destructive bg-gradient-to-b bg-clip-text text-[clamp(6rem,20vw,13rem)] font-bold tracking-[-0.06em] text-transparent drop-shadow-[0_0_60px_rgba(239,68,68,0.45)]'>
              {program.rebate_percent}%
            </span>
            <span className='pb-[0.18em] text-[clamp(1.75rem,4.5vw,3.25rem)] font-semibold text-white'>
              {t('commission')}
            </span>
          </span>
        </h1>
        <p className='text-body-lg mx-auto mt-6 max-w-2xl text-balance text-white/65'>
          {props.rateSummary}
        </p>

        {promoActive ? (
          <div className='mt-10'>
            <Countdown endsAt={program.promo_ends_at} />
            <p className='text-destructive mt-4 text-sm font-semibold'>
              {lastDay
                ? t('Last day! At {{time}} the rate drops to {{later}}%.', {
                    time: labels.endTime,
                    later: program.later_percent,
                  })
                : t(
                    'When the clock hits zero, commission drops to {{later}}%.',
                    {
                      later: program.later_percent,
                    }
                  )}
            </p>
          </div>
        ) : null}

        <div className='mt-10 flex flex-wrap justify-center gap-3'>
          {props.primaryCta}
          <Button
            size='xl'
            variant='outline'
            className='border-white/20 bg-white/5 text-white hover:bg-white/10'
            render={<a href='#rules' />}
          >
            {t('See the rules')}
          </Button>
        </div>
        <ul className='mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-white/55'>
          {props.perks.map((perk) => (
            <li key={perk} className='flex items-center gap-1.5'>
              <span aria-hidden className='text-success'>
                ✓
              </span>
              {perk}
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
