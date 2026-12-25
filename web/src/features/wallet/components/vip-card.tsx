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
import { Crown, Headset, Layers, Send, Tag } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  getVipSavingPercent,
  getVipSupportAccount,
  useVipCompare,
  type MembershipInfo,
} from '@/features/membership'
import { formatQuota } from '@/lib/format'
import { cn } from '@/lib/utils'

import type { VipSavings } from '../lib/spend'
import {
  WALLET_CARD_ACTION,
  WALLET_CARD_MAIN_ACTION,
  WalletCard,
  WalletCardFigure,
} from './wallet-card'

interface VipCardProps {
  membership: MembershipInfo
  savings?: VipSavings
}

/**
 * The membership as a card beside the balance. The large figure is the money
 * VIP prices saved; before there is any, it is the first of the benefits.
 */
export function VipCard(props: VipCardProps) {
  const { t } = useTranslation()
  const openCompare = useVipCompare((state) => state.openCompare)
  const info = props.membership
  const savingPercent = getVipSavingPercent(info)
  const vipConcurrency = info.vip_concurrency ?? 0
  const account = getVipSupportAccount(info.vip_support_telegram)
  const benefits = [
    savingPercent > 0 && {
      id: 'price',
      icon: <Tag aria-hidden />,
      value: `${savingPercent}%`,
      label: t('Off every model'),
    },
    vipConcurrency > 0 && {
      id: 'concurrency',
      icon: <Layers aria-hidden />,
      value: String(vipConcurrency),
      label: t('Tasks at once'),
    },
    {
      id: 'support',
      icon: <Headset aria-hidden />,
      value: t('24/7'),
      label: t('Dedicated support'),
    },
  ].filter((benefit) => !!benefit)

  const savings =
    props.savings && props.savings.savedQuota > 0 ? props.savings : undefined
  const headline = savings
    ? { value: formatQuota(savings.savedQuota), label: t('Saved in 30 days') }
    : benefits[0]
  const listed = savings ? benefits : benefits.slice(1)

  return (
    <WalletCard
      id='wallet-vip'
      kind='vip'
      title={
        <>
          <Crown className='size-5' aria-hidden />
          VIP
        </>
      }
    >
      <WalletCardFigure
        note={
          savings && (
            <dl className='flex gap-x-2.5 font-semibold @4xl:flex-col @4xl:items-end'>
              <div>
                <dt className='sr-only'>{t('At standard prices')}</dt>
                <dd className='font-medium text-white/85'>
                  <s>{formatQuota(savings.spentQuota + savings.savedQuota)}</s>
                </dd>
              </div>
              <div className='flex items-center gap-1'>
                <dt>
                  <Crown className='size-3.5' aria-hidden />
                  <span className='sr-only'>{t('At your VIP prices')}</span>
                </dt>
                <dd>{formatQuota(savings.spentQuota)}</dd>
              </div>
            </dl>
          )
        }
      >
        <span className='wallet-card-amount card-foil card-emboss'>
          {headline.value}
        </span>{' '}
        <span className='ms-0.5 whitespace-nowrap'>{headline.label}</span>
      </WalletCardFigure>
      {listed.length > 0 && (
        <ul aria-label={t('Your VIP benefits')} className='wallet-card-strip'>
          {listed.map((benefit) => (
            <li
              key={benefit.id}
              className='flex min-w-0 flex-1 flex-col items-center gap-1 self-start text-center'
            >
              <span className='text-body-lg flex items-center gap-1.5 font-semibold tabular-nums'>
                {benefit.icon}
                {benefit.value}
              </span>{' '}
              {benefit.label}
            </li>
          ))}
        </ul>
      )}
      <div className='mt-auto flex flex-wrap gap-2.5'>
        <a
          href={`https://t.me/${account}`}
          target='_blank'
          rel='noopener noreferrer'
          className={cn(
            buttonVariants({ size: 'xl' }),
            WALLET_CARD_MAIN_ACTION,
            'text-vip-to'
          )}
        >
          <Send aria-hidden />
          {t('Get support')}
        </a>
        <CopyButton
          value={`@${account}`}
          variant='outline'
          tooltip={`@${account}`}
          className={cn(WALLET_CARD_ACTION, 'size-11 @max-4xl:px-0')}
          iconClassName='text-white'
          aria-label={t('Copy Telegram account')}
        />
        <Button
          size='xl'
          variant='outline'
          className={WALLET_CARD_ACTION}
          onClick={() => openCompare('wallet-overview-vip')}
        >
          {t('All benefits')}
        </Button>
      </div>
    </WalletCard>
  )
}
