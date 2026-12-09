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
import { GiftIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useTranslation } from 'react-i18next'

import { getVipSavingPercent, type MembershipInfo } from '@/features/membership'
import { VIP_BENEFIT_ICONS } from '@/features/membership/lib/benefit-icons'

import { getCombinedSavingPercent } from '../lib'

interface UsdtTopupOfferProps {
  /** The entered amount, formatted as the wallet shows it. */
  amount: string
  /** Bonus percent the amount reaches with USDT; 0 for none. */
  bonusPercent: number
  /** The bonus and the total credited, formatted like amount. */
  bonus: string
  credited: string
  /** Set when paying this amount makes the viewer VIP. */
  vipUpgrade?: MembershipInfo
}

/**
 * What a USDT payment of the selected amount earns: a green line for the
 * bonus alone, or a VIP panel when the payment also upgrades the viewer.
 */
export function UsdtTopupOffer(props: UsdtTopupOfferProps) {
  const { t } = useTranslation()
  const vip = props.vipUpgrade

  if (!vip) {
    if (props.bonusPercent <= 0) return null
    return (
      <p className='bg-success/10 text-success rounded-lg px-3 py-1.5 text-xs'>
        {t('Pay {{amount}} with USDT and get {{bonus}} bonus credit', {
          amount: props.amount,
          bonus: props.bonus,
        })}
      </p>
    )
  }

  const standardConcurrency = vip.standard_concurrency ?? 0
  const vipConcurrency = vip.vip_concurrency ?? 0
  const rows = [
    props.bonusPercent > 0 && {
      key: 'bonus',
      icon: GiftIcon,
      text: t('{{bonus}} bonus, {{credited}} credited', {
        bonus: props.bonus,
        credited: props.credited,
      }),
    },
    {
      key: 'price',
      icon: VIP_BENEFIT_ICONS.price,
      text: t('Become VIP now: {{percent}}% off every model', {
        percent: getVipSavingPercent(vip),
      }),
    },
    standardConcurrency > 0 &&
      vipConcurrency > 0 && {
        key: 'concurrency',
        icon: VIP_BENEFIT_ICONS.concurrency,
        text: t('Concurrency {{standard}} → {{vip}} tasks', {
          standard: standardConcurrency,
          vip: vipConcurrency,
        }),
      },
    {
      key: 'support',
      icon: VIP_BENEFIT_ICONS.support,
      text: t('Priority lines and 24/7 support'),
    },
  ].filter((row) => !!row)

  return (
    <section
      aria-label={t('What this USDT top-up gets you')}
      className='border-vip/30 bg-vip/10 rounded-xl border px-3 py-2.5 sm:px-4'
    >
      <div className='flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5'>
        <p className='text-vip text-sm font-semibold'>
          {t('Pay {{amount}} with USDT and you get', {
            amount: props.amount,
          })}
        </p>
        <p className='text-vip text-xs'>
          {t('About {{percent}}% off overall', {
            percent: getCombinedSavingPercent(
              vip.vip_price_rate,
              props.bonusPercent
            ),
          })}
        </p>
      </div>
      <ul className='mt-1.5 grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2'>
        {rows.map((row) => (
          <li
            key={row.key}
            className='text-foreground flex items-center gap-1.5'
          >
            <HugeiconsIcon
              icon={row.icon}
              className='text-vip size-4 shrink-0'
              aria-hidden
            />
            {row.text}
          </li>
        ))}
      </ul>
    </section>
  )
}
