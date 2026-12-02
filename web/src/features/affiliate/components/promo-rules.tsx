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
import { GiftIcon, SnowIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useTranslation } from 'react-i18next'

import { Card, CardContent } from '@/components/ui/card'
import type { AffiliateProgram } from '@/features/wallet/types'

import {
  DAY_SECONDS,
  useEndLabels,
  useNowSeconds,
  usePromoName,
} from '../hooks/use-promo'

/** Headline banner with the promotion name, end time and a countdown. */
export function AffiliatePromoBanner(props: { program: AffiliateProgram }) {
  const { t } = useTranslation()
  const name = usePromoName(props.program)
  const now = useNowSeconds()
  const labels = useEndLabels(props.program.promo_ends_at)
  const left = Math.max(props.program.promo_ends_at - now, 0)
  const days = Math.floor(left / DAY_SECONDS)
  const hours = Math.floor((left % DAY_SECONDS) / 3600)

  return (
    <Card className='border-destructive/30 bg-destructive/5 mx-auto mt-8 max-w-3xl'>
      <CardContent className='flex flex-col items-center gap-2 p-5 text-center sm:p-6'>
        <div className='text-destructive flex items-center gap-2 font-semibold'>
          <HugeiconsIcon icon={SnowIcon} className='size-5' aria-hidden />
          <span>{name}</span>
          <HugeiconsIcon icon={GiftIcon} className='size-5' aria-hidden />
        </div>
        <p className='text-body-lg'>
          {t(
            '{{percent}}% commission on payments made by {{time}}. After that, every payment earns {{later}}%.',
            {
              percent: props.program.rebate_percent,
              time: labels.endTime,
              later: props.program.later_percent,
            }
          )}
        </p>
        <p className='text-muted-foreground text-sm tabular-nums' role='timer'>
          {t('Ends in {{days}} days {{hours}} hours', { days, hours })}
        </p>
      </CardContent>
    </Card>
  )
}

/** The promotion rules, with examples dated from its end time. */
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
    t(
      'User A signs up and tops up on {{lastDay}}: that payment earns {{percent}}%.',
      { lastDay: labels.lastDay, percent: program.rebate_percent }
    ),
    t(
      'User B signs up on {{lastDay}} but first tops up on {{nextDay}}: that payment earns {{later}}%.',
      {
        lastDay: labels.lastDay,
        nextDay: labels.nextDay,
        later: program.later_percent,
      }
    ),
    t(
      'User A tops up again on {{laterDay}}: that payment earns {{later}}%, even though it is within {{days}} days of signing up.',
      {
        laterDay: labels.laterDay,
        later: program.later_percent,
        days: program.window_days,
      }
    ),
  ]

  return (
    <section aria-labelledby='affiliate-promo-rules' className='mt-16'>
      <h2 id='affiliate-promo-rules' className='text-heading-2 text-center'>
        {t('{{name}} rules', { name })}
      </h2>
      <Card className='mx-auto mt-8 max-w-3xl'>
        <CardContent className='space-y-6 p-6'>
          <ol className='list-decimal space-y-2 pl-5 text-sm leading-relaxed'>
            {rules.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ol>
          <div>
            <h3 className='text-sm font-semibold'>{t('Examples')}</h3>
            <ul className='text-muted-foreground mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed'>
              {examples.map((example) => (
                <li key={example}>{example}</li>
              ))}
            </ul>
          </div>
        </CardContent>
      </Card>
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
