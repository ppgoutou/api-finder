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
import { SnowIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useTranslation } from 'react-i18next'

import type { AffiliateProgram } from '@/features/wallet/types'
import { cn } from '@/lib/utils'

import { useEndLabels, usePromoName } from '../hooks/use-promo'

const PANEL =
  'rounded-panel border border-white/10 bg-gradient-to-b from-white/[0.07] to-white/[0.02] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'

/** The promotion rules: a timeline of the two rates, the rules and dated examples. */
export function AffiliatePromoRules(props: { program: AffiliateProgram }) {
  const { t } = useTranslation()
  const name = usePromoName(props.program)
  const labels = useEndLabels(props.program.promo_ends_at)
  const program = props.program

  const rules = [
    t('Promotion period: from now until {{time}}.', { time: labels.endTime }),
    t(
      'During the promotion, you earn {{percent}}% of every top-up and redemption code a referred user makes within {{days}} days of signing up.',
      { percent: program.rebate_percent, days: program.window_days }
    ),
    t(
      'What counts is when the payment is made, not when the user signs up: only payments made by {{time}} earn {{percent}}%.',
      { time: labels.endTime, percent: program.rebate_percent }
    ),
    t(
      'After the promotion, every payment by every referred user earns {{later}}%, for as long as they stay.',
      { later: program.later_percent }
    ),
    t(
      'Commission already earned is not affected: it arrives, transfers and withdraws as usual.'
    ),
  ]
  const examples = [
    {
      win: true,
      rate: program.rebate_percent,
      text: t(
        'User A signs up and tops up on {{lastDay}}: that payment earns {{percent}}%.',
        { lastDay: labels.lastDay, percent: program.rebate_percent }
      ),
    },
    {
      win: false,
      rate: program.later_percent,
      text: t(
        'User B signs up on {{lastDay}} but first tops up on {{nextDay}}: that payment earns {{later}}%.',
        {
          lastDay: labels.lastDay,
          nextDay: labels.nextDay,
          later: program.later_percent,
        }
      ),
    },
    {
      win: false,
      rate: program.later_percent,
      text: t(
        'User A tops up again on {{laterDay}}: that payment earns {{later}}%, even though it is within {{days}} days of signing up.',
        {
          laterDay: labels.laterDay,
          later: program.later_percent,
          days: program.window_days,
        }
      ),
    },
  ]

  return (
    <section
      id='rules'
      aria-labelledby='affiliate-promo-rules'
      className='scroll-mt-24 px-6 py-16 md:py-20'
    >
      <div className='mx-auto max-w-5xl'>
        <h2
          id='affiliate-promo-rules'
          className='cinema-reveal text-heading-2 text-center text-white'
        >
          {t('{{name}} rules', { name })}
        </h2>

        <div className={cn(PANEL, 'cinema-reveal mt-10 p-6 md:p-10')}>
          <div className='rounded-card grid grid-cols-[3fr_2fr] overflow-hidden text-center'>
            <div className='from-destructive to-warning bg-gradient-to-r px-4 py-5 text-white'>
              <div className='font-display text-4xl font-bold md:text-5xl'>
                {program.rebate_percent}%
              </div>
              <div className='mt-1 text-sm text-white/85'>
                {t('Now until {{time}}', { time: labels.endTime })}
              </div>
            </div>
            <div className='bg-white/[0.06] px-4 py-5 text-white/70'>
              <div className='font-display text-4xl font-bold md:text-5xl'>
                {program.later_percent}%
              </div>
              <div className='mt-1 text-sm'>{t('After the promotion')}</div>
            </div>
          </div>

          <ol className='mt-8 list-decimal space-y-3 pl-5 text-sm leading-relaxed text-white/80 md:text-base'>
            {rules.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ol>

          <h3 className='mt-10 text-sm font-semibold text-white'>
            {t('Examples')}
          </h3>
          <ul className='mt-4 grid gap-3 md:grid-cols-3'>
            {examples.map((example) => (
              <li
                key={example.text}
                className={cn(
                  'rounded-card border p-4 text-sm leading-relaxed',
                  example.win
                    ? 'border-success/40 bg-success/10 text-white'
                    : 'border-white/10 bg-white/[0.04] text-white/65'
                )}
              >
                <span
                  className={cn(
                    'font-display mb-2 block text-2xl font-bold',
                    example.win ? 'text-success' : 'text-white/50'
                  )}
                >
                  {example.rate}%
                </span>
                {example.text}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}

/** One line for the wallet: the promotion name, its rate and end time. */
export function AffiliatePromoNote(props: { program: AffiliateProgram }) {
  const { t } = useTranslation()
  const name = usePromoName(props.program)
  const labels = useEndLabels(props.program.promo_ends_at)
  return (
    <p className='text-destructive mt-2 flex items-center gap-1.5 text-sm font-medium'>
      <HugeiconsIcon icon={SnowIcon} className='size-4 shrink-0' aria-hidden />
      {t('{{name}}: {{percent}}% on payments made by {{time}}', {
        name,
        percent: props.program.rebate_percent,
        time: labels.endTime,
      })}
    </p>
  )
}
