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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Slider } from '@/components/ui/slider'
import type { AffiliateProgram } from '@/features/wallet/types'
import { formatQuota, parseQuotaFromDollars } from '@/lib/format'

const PANEL =
  'rounded-panel border border-white/10 bg-gradient-to-b from-white/[0.07] to-white/[0.02] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'

/** Display amount (in the site currency) as formatted money. */
function money(amount: number): string {
  return formatQuota(parseQuotaFromDollars(amount))
}

/**
 * Lets a visitor estimate their commission from how many people they refer
 * and what each tops up in the first month, against the later rate.
 */
export function EarningsCalculator(props: { program: AffiliateProgram }) {
  const { t } = useTranslation()
  const [referrals, setReferrals] = useState(20)
  const [spend, setSpend] = useState(300)
  const percent = props.program.rebate_percent
  const later = props.program.later_percent
  const volume = referrals * spend
  const earned = (volume * percent) / 100
  const atLater = (volume * later) / 100

  return (
    <section
      aria-labelledby='affiliate-calculator'
      className='px-6 py-16 md:py-20'
    >
      <div className='mx-auto max-w-5xl'>
        <h2
          id='affiliate-calculator'
          className='cinema-reveal text-heading-2 text-center text-white'
        >
          {t('How much could you earn?')}
        </h2>
        <div
          className={`${PANEL} cinema-reveal mt-10 grid gap-8 p-6 md:grid-cols-2 md:p-10`}
        >
          <div className='space-y-8'>
            <div className='space-y-3'>
              <div className='flex items-baseline justify-between text-sm text-white/70'>
                <span>{t('People you refer')}</span>
                <span className='font-display text-xl font-semibold text-white tabular-nums'>
                  {referrals}
                </span>
              </div>
              <Slider
                aria-label={t('People you refer')}
                min={1}
                max={200}
                step={1}
                value={[referrals]}
                onValueChange={(value) =>
                  setReferrals(Array.isArray(value) ? value[0] : value)
                }
              />
            </div>
            <div className='space-y-3'>
              <div className='flex items-baseline justify-between text-sm text-white/70'>
                <span>{t('Each one tops up in their first month')}</span>
                <span className='font-display text-xl font-semibold text-white tabular-nums'>
                  {money(spend)}
                </span>
              </div>
              <Slider
                aria-label={t('Each one tops up in their first month')}
                min={50}
                max={3000}
                step={50}
                value={[spend]}
                onValueChange={(value) =>
                  setSpend(Array.isArray(value) ? value[0] : value)
                }
              />
            </div>
          </div>

          <div className='rounded-card border-destructive/30 bg-destructive/10 flex flex-col justify-center border p-6 text-center'>
            <div className='text-sm text-white/70'>
              {t('Your commission at {{percent}}%', { percent })}
            </div>
            <div
              aria-live='polite'
              className='font-display from-warning to-destructive mt-2 bg-gradient-to-r bg-clip-text text-5xl font-bold tracking-tight text-transparent tabular-nums md:text-6xl'
            >
              {money(earned)}
            </div>
            {later > 0 && later < percent ? (
              <p className='mt-4 text-sm text-white/60'>
                {props.program.promo_ends_at > 0
                  ? t(
                      'The same referrals after the promotion: {{amount}} at {{later}}%.',
                      { amount: money(atLater), later }
                    )
                  : t(
                      'The same payments after their first {{days}} days: {{amount}} at {{later}}%.',
                      {
                        amount: money(atLater),
                        later,
                        days: props.program.window_days,
                      }
                    )}{' '}
                <span className='text-success font-semibold'>
                  {t('{{amount}} more now', {
                    amount: money(earned - atLater),
                  })}
                </span>
              </p>
            ) : null}
            <p className='text-caption mt-4 text-white/40'>
              {t(
                'An estimate; actual commission follows what referred users pay.'
              )}
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
