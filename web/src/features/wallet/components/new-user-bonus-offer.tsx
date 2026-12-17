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
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { formatBillingCurrencyFromUSD } from '@/lib/currency'

import type { NewUserBonusInfo } from '../types'

/**
 * The bonus a new user's first top-up still earns, with the time left. It
 * disappears by itself when the offer ends.
 */
export function NewUserBonusOffer(props: { offer?: NewUserBonusInfo | null }) {
  const { t } = useTranslation()
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))
  useEffect(() => {
    const timer = window.setInterval(
      () => setNow(Math.floor(Date.now() / 1000)),
      30 * 1000
    )
    return () => window.clearInterval(timer)
  }, [])

  const offer = props.offer
  if (!offer || offer.percent <= 0) return null
  const minutesLeft = Math.ceil((offer.ends_at - now) / 60)
  if (minutesLeft <= 0) return null
  const timeLeft = t('{{hours}} h {{minutes}} min left', {
    hours: Math.floor(minutesLeft / 60),
    minutes: minutesLeft % 60,
  })
  const text =
    offer.max_bonus_usd > 0
      ? t('Your first top-up gets {{percent}}% extra credit, up to {{max}}', {
          percent: offer.percent,
          max: formatBillingCurrencyFromUSD(offer.max_bonus_usd, {
            digitsLarge: 2,
            digitsSmall: 2,
            abbreviate: false,
          }),
        })
      : t('Your first top-up gets {{percent}}% extra credit', {
          percent: offer.percent,
        })
  return (
    <p className='border-success/30 bg-success/10 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border px-3 py-2 text-sm'>
      <span className='text-success font-semibold'>{t('New-user bonus')}</span>
      <span className='text-foreground'>{text}</span>
      <span className='text-muted-foreground text-xs'>{timeLeft}</span>
    </p>
  )
}
