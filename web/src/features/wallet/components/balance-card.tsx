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
import {
  Clapperboard,
  Crown,
  Headset,
  Image,
  MessageCircle,
  Plus,
  Ticket,
  Timer,
  Video,
  Wallet,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, buttonVariants } from '@/components/ui/button'
import {
  getVipSavingPercent,
  getVipSupportAccount,
  useVipCompare,
  type MembershipInfo,
} from '@/features/membership'
import { useTypicalVideoCost } from '@/features/video-studio/hooks/use-typical-video-cost'
import { toIntlLocale } from '@/i18n/languages'
import { getCurrencyDisplay } from '@/lib/currency'
import { formatNumber, formatQuota } from '@/lib/format'
import { cn } from '@/lib/utils'

import type { VipSavings } from '../lib/spend'
import type { TestCreditInfo } from '../types'
import {
  WALLET_CARD_ACTION,
  WALLET_CARD_MAIN_ACTION,
  WalletCard,
  WalletCardFigure,
} from './wallet-card'

/** How the balance is doing, for a wallet that says it on the card itself. */
export interface BalanceOutlook {
  usedQuota: number
  /** Spending per day over the last 30 days. */
  averageQuota: number
  testCredit?: TestCreditInfo
}

/** The membership of a VIP member, whose balance card is the VIP card too. */
export interface BalanceVip {
  membership: MembershipInfo
  savings?: VipSavings
}

interface BalanceCardProps {
  quota: number
  outlook?: BalanceOutlook
  vip?: BalanceVip
  /** What the balance does not pay for. */
  notFor?: ReactNode
  /** Opens the online top-up; left out while every gateway is off. */
  onTopUp?: () => void
  onRedeem: () => void
}

/** Something the balance pays for, as an icon with its name. */
function Use(props: { icon: ReactNode; text: string }) {
  return (
    <span className='flex flex-auto flex-col items-center gap-1'>
      {props.icon}
      {props.text}
    </span>
  )
}

/** How far the balance goes: in days, or in videos before anything is spent. */
function OutlookNote(props: { quota: number; outlook: BalanceOutlook }) {
  const { t, i18n } = useTranslation()
  const video = useTypicalVideoCost()
  if (props.outlook.usedQuota <= 0) {
    const usd = props.quota / getCurrencyDisplay().config.quotaPerUnit
    const videos = video && usd > 0 ? Math.floor(usd / video.costUSD) : 0
    if (!video || videos <= 0) return null
    return (
      <>
        <Clapperboard className='size-4' aria-hidden />
        {t('About {{count}} {{resolution}} videos', {
          count: videos,
          resolution: video.resolution,
        })}
      </>
    )
  }
  if (props.quota <= 0) {
    return (
      <span className='bg-destructive rounded-full px-2.5 py-0.5 font-semibold text-white'>
        {t('Balance too low')}
      </span>
    )
  }
  if (props.outlook.averageQuota <= 0) return null
  const days = Math.floor(props.quota / props.outlook.averageQuota)
  if (days <= 0) return null
  const shown = formatNumber(days, toIntlLocale(i18n.language))
  return (
    <>
      <Timer className='size-4' aria-hidden />
      <span aria-hidden>{t('About {{days}} days', { days: shown })}</span>
      <span className='sr-only'>
        {t('About {{days}} days left at your 30-day pace', { days: shown })}
      </span>
    </>
  )
}

/**
 * What the membership is worth, on the balance it applies to: the money VIP
 * prices saved, or the discount before there is any.
 */
function VipNote(props: { vip: BalanceVip }) {
  const { t } = useTranslation()
  const savings = props.vip.savings
  if (savings && savings.savedQuota > 0) {
    return (
      <p className='text-body-sm mt-2 flex flex-wrap items-center gap-x-1.5 tabular-nums'>
        <Crown className='size-4' aria-hidden />
        {t('Saved in 30 days')}
        <b className='font-semibold'>{formatQuota(savings.savedQuota)}</b>
        <span className='sr-only'>{t('At standard prices')}</span>
        <s className='text-white/75'>
          {formatQuota(savings.spentQuota + savings.savedQuota)}
        </s>
      </p>
    )
  }
  const savingPercent = getVipSavingPercent(props.vip.membership)
  if (savingPercent <= 0) return null
  return (
    <p className='text-body-sm mt-2 flex items-center gap-1.5 tabular-nums'>
      <Crown className='size-4' aria-hidden />
      <b className='font-semibold'>{savingPercent}%</b>
      {t('Off every model')}
    </p>
  )
}

/**
 * The balance as a card, showing in icons what it pays for. A VIP member's is
 * the VIP card as well, so the membership has no card of its own.
 */
export function BalanceCard(props: BalanceCardProps) {
  const { t, i18n } = useTranslation()
  const openCompare = useVipCompare((state) => state.openCompare)
  const vip = props.vip
  const outlook = props.outlook
  const testCredit = outlook?.testCredit

  let detail: string | undefined
  if (testCredit && testCredit.quota > 0) {
    detail = t('Includes {{amount}} of test credit that expires on {{date}}', {
      amount: formatQuota(testCredit.quota),
      date: new Date(testCredit.expires_at * 1000).toLocaleDateString(
        toIntlLocale(i18n.language),
        { month: 'short', day: 'numeric' }
      ),
    })
  } else if (outlook && props.quota <= 0 && outlook.averageQuota > 0) {
    detail = t('At your 30-day pace, {{amount}} lasts about 30 days', {
      amount: formatQuota(outlook.averageQuota * 30),
    })
  }

  return (
    <WalletCard
      id='wallet-balance'
      kind={vip ? 'vip' : 'balance'}
      title={
        <>
          <Wallet className='size-5' aria-hidden />
          {t('Balance')}
          {vip && (
            <span className='text-caption flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5'>
              <Crown className='size-3.5' aria-hidden />
              VIP
            </span>
          )}
        </>
      }
    >
      <div>
        <WalletCardFigure
          note={
            outlook && <OutlookNote quota={props.quota} outlook={outlook} />
          }
        >
          <span className='wallet-card-amount'>{formatQuota(props.quota)}</span>
        </WalletCardFigure>
        {detail && <p className='text-body-sm mt-2'>{detail}</p>}
        {vip && <VipNote vip={vip} />}
      </div>
      <ul className='wallet-card-strip'>
        <li className='flex flex-1'>
          <span aria-hidden className='flex flex-1 gap-2'>
            <Use icon={<Video />} text={t('Video')} />
            <Use icon={<Image />} text={t('Image')} />
            <Use icon={<MessageCircle />} text={t('Chat')} />
          </span>
          <span className='sr-only'>
            {t('Standard models: video, image and chat')}
          </span>
        </li>
        {props.notFor}
      </ul>
      <div className='mt-auto flex flex-wrap gap-2.5'>
        {props.onTopUp && (
          <Button
            size='xl'
            className={cn(
              WALLET_CARD_MAIN_ACTION,
              vip ? 'text-vip-to' : 'text-brand'
            )}
            onClick={props.onTopUp}
          >
            <Plus aria-hidden />
            {t('Top up')}
          </Button>
        )}
        <Button
          size='xl'
          variant='outline'
          className={WALLET_CARD_ACTION}
          onClick={props.onRedeem}
        >
          <Ticket aria-hidden />
          {t('Use a code')}
        </Button>
        {vip && (
          <>
            <Button
              size='xl'
              variant='outline'
              className={WALLET_CARD_ACTION}
              onClick={() => openCompare('wallet-overview-vip')}
            >
              <Crown aria-hidden />
              {t('All benefits')}
            </Button>
            <a
              href={`https://t.me/${getVipSupportAccount(vip.membership.vip_support_telegram)}`}
              target='_blank'
              rel='noopener noreferrer'
              aria-label={t('Get support')}
              title={t('Get support')}
              className={cn(
                buttonVariants({ size: 'xl', variant: 'outline' }),
                WALLET_CARD_ACTION,
                'size-11 px-0 @max-4xl:px-0'
              )}
            >
              <Headset aria-hidden />
            </a>
          </>
        )}
      </div>
    </WalletCard>
  )
}
