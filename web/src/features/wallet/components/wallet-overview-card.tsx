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
  CreditCardIcon,
  CrownIcon,
  FlashIcon,
  TicketStarIcon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  getMembershipProgress,
  getVipSavingPercent,
  VIP_FILL,
  VipCompareButton,
  type MembershipInfo,
} from '@/features/membership'
import { VIP_BENEFIT_ICONS } from '@/features/membership/lib/benefit-icons'
import { VIP_DISPLAY_FONT } from '@/features/membership/lib/vip-style'
import { useTypicalVideoCost } from '@/features/video-studio/hooks/use-typical-video-cost'
import { toIntlLocale } from '@/i18n/languages'
import { getCurrencyDisplay } from '@/lib/currency'
import { formatNumber, formatQuota } from '@/lib/format'
import { cn } from '@/lib/utils'

import { WALLET_SURFACE_CLASS } from '../constants'
import type { DailySpend, VipSavings } from '../lib/spend'
import type { NewUserBonusInfo, TestCreditInfo, UserWalletData } from '../types'
import { BalanceCard } from './balance-card'
import { GettingStartedChecklist } from './getting-started-checklist'
import { SpendChart } from './spend-chart'
import { UsagePanel } from './usage-panel'
import { VipCard } from './vip-card'
import { WalletCardPair } from './wallet-card'

interface WalletOverviewCardProps {
  user: UserWalletData | null
  loading?: boolean
  /** Shown only while the VIP program is on and the viewer is signed in. */
  membership?: MembershipInfo
  /** Test credit still in the balance, shown with its expiry date. */
  testCredit?: TestCreditInfo
  spendDays: DailySpend[] | null
  spendTotalQuota: number
  spendAverageQuota: number
  vipSavings?: VipSavings
  /** Opens the online top-up; left out while every gateway is off. */
  onTopUp?: () => void
  onRedeem: () => void
  /** Picks the amount that makes a standard member VIP in one payment. */
  onBecomeVip?: () => void
  /** The smallest online top-up in USD and as shown, for first-time users. */
  minTopupUSD?: number
  minTopupLabel?: string
  newUserBonus?: NewUserBonusInfo | null
  /** The balance and its buttons have a panel of their own above. */
  balanceShownAbove?: boolean
}

/**
 * The top of the wallet: the balance, how long it lasts at the recent pace,
 * daily spending, and the member's tier beside it. A VIP member gets cards
 * instead.
 */
export function WalletOverviewCard(props: WalletOverviewCardProps) {
  if (props.loading) {
    return (
      <div
        data-testid='wallet-overview-skeleton'
        className={cn(
          'bg-card rounded-panel grid gap-6 border p-5 sm:p-7 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]',
          WALLET_SURFACE_CLASS
        )}
      >
        <div>
          <Skeleton className='h-4 w-24' />
          <Skeleton className='mt-3 h-12 w-56' />
          <Skeleton className='mt-6 h-28 w-full rounded-xl' />
        </div>
        <Skeleton className='h-56 rounded-2xl' />
      </div>
    )
  }

  const membership = props.membership
  if (membership?.is_vip === true) {
    return <VipOverview {...props} membership={membership} />
  }
  return <StandardOverview {...props} />
}

function BalanceBlock(props: WalletOverviewCardProps) {
  const { t, i18n } = useTranslation()
  const balance = props.user?.quota ?? 0
  const runwayDays =
    props.spendAverageQuota > 0
      ? Math.floor(balance / props.spendAverageQuota)
      : 0
  const video = useTypicalVideoCost()
  const videosFor = (usd: number) =>
    video && usd > 0 ? Math.floor(usd / video.costUSD) : 0
  const balanceVideos = videosFor(
    balance / getCurrencyDisplay().config.quotaPerUnit
  )
  // Nothing spent yet: a first-steps list takes the chart's place.
  const neverSpent = (props.user?.used_quota ?? 0) <= 0
  const ranOut = !neverSpent && balance <= 0

  let summary: ReactNode = (
    <>
      {runwayDays > 0 && (
        <span>
          {t('About {{days}} days left at your 30-day pace', {
            days: formatNumber(runwayDays, toIntlLocale(i18n.language)),
          })}
        </span>
      )}
      <span>
        {t('Total Usage')}{' '}
        <b className='text-foreground font-semibold'>
          {formatQuota(props.user?.used_quota ?? 0)}
        </b>
      </span>
      <span>
        {t('API Requests')}{' '}
        <b className='text-foreground font-semibold'>
          {formatNumber(
            props.user?.request_count ?? 0,
            toIntlLocale(i18n.language)
          )}
        </b>
      </span>
    </>
  )
  if (neverSpent && balance <= 0) {
    summary = <span>{t('Your balance is 0. Top up to get started.')}</span>
  } else if (neverSpent) {
    summary =
      balanceVideos > 0 && video ? (
        <span>
          {t('About {{count}} {{resolution}} videos', {
            count: balanceVideos,
            resolution: video.resolution,
          })}
        </span>
      ) : null
  }

  return (
    <div className='min-w-0'>
      {props.balanceShownAbove ? (
        <h2 className='text-heading-3'>{t('Balance usage')}</h2>
      ) : (
        <>
          <p className='text-muted-foreground text-sm'>
            {t('Current Balance')}
          </p>
          <p
            className={cn(
              'mt-1 text-5xl leading-none tabular-nums',
              VIP_DISPLAY_FONT
            )}
          >
            {formatQuota(balance)}
            {ranOut && (
              <span className='border-destructive/30 bg-destructive/10 text-destructive ms-3 inline-block rounded-full border px-2.5 py-0.5 align-middle font-sans text-xs font-semibold tracking-normal'>
                {t('Balance too low')}
              </span>
            )}
          </p>
        </>
      )}
      <p className='text-muted-foreground mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm'>
        {summary}
      </p>
      {props.testCredit && props.testCredit.quota > 0 && (
        <p className='text-muted-foreground mt-1.5 text-sm'>
          {t('Includes {{amount}} of test credit that expires on {{date}}', {
            amount: formatQuota(props.testCredit.quota),
            date: new Date(
              props.testCredit.expires_at * 1000
            ).toLocaleDateString(toIntlLocale(i18n.language), {
              month: 'short',
              day: 'numeric',
            }),
          })}
        </p>
      )}
      <div
        className={cn(
          'mt-5 flex flex-wrap items-center gap-2.5',
          props.balanceShownAbove && 'hidden'
        )}
      >
        {props.onTopUp && (
          <Button
            size='xl'
            onClick={props.onTopUp}
            className='rounded-control bg-brand hover:bg-brand-hover font-semibold text-white'
          >
            <HugeiconsIcon
              icon={CreditCardIcon}
              className='size-4'
              aria-hidden
            />
            {t('Top up online')}
          </Button>
        )}
        <Button
          size='xl'
          variant='outline'
          onClick={props.onRedeem}
          className='rounded-control font-semibold'
        >
          <HugeiconsIcon
            icon={TicketStarIcon}
            className='text-warning size-4'
            aria-hidden
          />
          {t('Top up with a code')}
        </Button>
        {ranOut && props.spendAverageQuota > 0 && (
          <span className='text-muted-foreground text-xs'>
            {t('At your 30-day pace, {{amount}} lasts about 30 days', {
              amount: formatQuota(props.spendAverageQuota * 30),
            })}
          </span>
        )}
      </div>
      {neverSpent && (
        <GettingStartedChecklist
          balanceLabel={balance > 0 ? formatQuota(balance) : undefined}
          balanceVideos={balanceVideos}
          minTopupLabel={props.minTopupLabel}
          minTopupVideos={videosFor(props.minTopupUSD ?? 0)}
          videoResolution={video?.resolution}
          newUserBonus={props.newUserBonus}
          onTopUp={props.onTopUp}
          onRedeem={props.onRedeem}
        />
      )}
      {props.spendDays && props.spendTotalQuota > 0 && (
        <SpendChart
          days={props.spendDays}
          totalQuota={props.spendTotalQuota}
          averageQuota={props.spendAverageQuota}
          className='mt-6'
        />
      )}
    </div>
  )
}

function StandardOverview(props: WalletOverviewCardProps) {
  const membership = props.membership
  const showMembership = !!membership?.enabled && membership.signed_in

  return (
    <section
      aria-label={useTranslation().t('Account overview')}
      className={cn(
        'bg-card rounded-panel grid gap-6 border p-5 sm:p-7 lg:items-start lg:gap-10',
        showMembership && 'lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]',
        WALLET_SURFACE_CLASS
      )}
    >
      <BalanceBlock {...props} />
      {showMembership && membership && (
        <VipProgressPanel info={membership} onBecomeVip={props.onBecomeVip} />
      )}
    </section>
  )
}

function ProgressRing(props: { percent: number }) {
  const radius = 34
  const circumference = 2 * Math.PI * radius
  return (
    <svg
      viewBox='0 0 80 80'
      className='size-20 shrink-0 -rotate-90'
      aria-hidden
    >
      <circle
        cx='40'
        cy='40'
        r={radius}
        fill='none'
        strokeWidth='8'
        className='stroke-vip/15'
      />
      <circle
        cx='40'
        cy='40'
        r={radius}
        fill='none'
        strokeWidth='8'
        strokeLinecap='round'
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - props.percent / 100)}
        className='stroke-vip transition-[stroke-dashoffset] duration-700'
      />
    </svg>
  )
}

function VipProgressPanel(props: {
  info: MembershipInfo
  onBecomeVip?: () => void
}) {
  const { t } = useTranslation()
  const info = props.info
  const progress = getMembershipProgress(info)
  const savingPercent = getVipSavingPercent(info)
  const standardConcurrency = info.standard_concurrency ?? 0
  const vipConcurrency = info.vip_concurrency ?? 0
  const singleThreshold = info.single_threshold_quota
  const benefits = [
    savingPercent > 0 && {
      id: 'price',
      icon: VIP_BENEFIT_ICONS.price,
      value: `${savingPercent}%`,
      label: t('Off every model'),
    },
    standardConcurrency > 0 &&
      vipConcurrency > 0 && {
        id: 'concurrency',
        icon: VIP_BENEFIT_ICONS.concurrency,
        value: `${standardConcurrency}→${vipConcurrency}`,
        label: t('Tasks at once'),
      },
    {
      id: 'support',
      icon: VIP_BENEFIT_ICONS.support,
      value: t('24/7'),
      label: t('Dedicated support'),
    },
  ].filter((item) => !!item)

  return (
    <div className='border-vip/25 from-vip/12 via-vip/6 rounded-card flex min-w-0 flex-col gap-4 border bg-gradient-to-br to-transparent p-4 sm:p-5'>
      <div className='flex items-center gap-4'>
        {info.total_threshold_quota > 0 && (
          <div className='relative'>
            <ProgressRing percent={progress.percent} />
            <span className='absolute inset-0 flex flex-col items-center justify-center'>
              <span className='font-display text-base font-bold tabular-nums'>
                {Math.floor(progress.percent)}%
              </span>
            </span>
          </div>
        )}
        <div className='min-w-0'>
          <p className='text-vip flex items-center gap-1.5 text-xs font-semibold'>
            <HugeiconsIcon icon={CrownIcon} className='size-3.5' aria-hidden />
            {t('Standard member')}
          </p>
          <h3 className='text-heading-3 mt-0.5'>
            {t('Two ways to become VIP')}
          </h3>
          <p className='text-muted-foreground mt-0.5 text-xs'>
            {t('Redemption codes count too.')}
          </p>
        </div>
      </div>

      <div className='grid gap-2 sm:grid-cols-2'>
        {info.total_threshold_quota > 0 && (
          <div className='bg-card rounded-control border px-3 py-2.5'>
            <p className='text-muted-foreground text-xs'>
              {t('Total top-ups')}
            </p>
            <p className='mt-0.5 text-sm font-semibold tabular-nums'>
              {formatQuota(info.paid_total_quota ?? 0)}
              <span className='text-muted-foreground font-normal'>
                {' '}
                / {formatQuota(info.total_threshold_quota)}
              </span>
            </p>
            <p className='text-vip mt-0.5 text-xs'>
              {t('{{amount}} more to become VIP', {
                amount: formatQuota(progress.remainingQuota),
              })}
            </p>
          </div>
        )}
        {singleThreshold > 0 && (
          <div className='bg-card rounded-control border px-3 py-2.5'>
            <p className='text-muted-foreground text-xs'>{t('One top-up')}</p>
            <p className='mt-0.5 text-sm font-semibold tabular-nums'>
              {formatQuota(singleThreshold)}
            </p>
            <p className='text-vip mt-0.5 flex items-center gap-1 text-xs'>
              <HugeiconsIcon icon={FlashIcon} className='size-3' aria-hidden />
              {t('VIP right away')}
            </p>
          </div>
        )}
      </div>

      <dl className='grid grid-cols-3 gap-2'>
        {benefits.map((benefit) => (
          <div
            key={benefit.id}
            className='bg-card/70 rounded-control flex min-w-0 flex-col-reverse items-center border px-1 py-2.5 text-center'
          >
            <dt className='text-muted-foreground text-caption mt-0.5 leading-snug'>
              {benefit.label}
            </dt>
            <dd className='text-vip font-display text-lg font-bold tabular-nums'>
              {benefit.value}
            </dd>
          </div>
        ))}
      </dl>

      {props.onBecomeVip && singleThreshold > 0 ? (
        <Button
          size='xl'
          onClick={props.onBecomeVip}
          className={cn(
            'rounded-control w-full font-semibold shadow-[0_6px_18px_rgba(91,33,182,0.25)]',
            VIP_FILL
          )}
        >
          <HugeiconsIcon icon={CrownIcon} className='size-4' aria-hidden />
          {t('Top up {{amount}} and become VIP', {
            amount: formatQuota(singleThreshold),
          })}
        </Button>
      ) : null}
      <VipCompareButton
        source='wallet-overview'
        className='self-center text-sm'
      />
    </div>
  )
}

/**
 * A VIP member's wallet: the membership is a card like the balance, and usage
 * has a panel of its own. Beside the balance when nothing above shows it.
 */
function VipOverview(
  props: WalletOverviewCardProps & { membership: MembershipInfo }
) {
  const usedQuota = props.user?.used_quota ?? 0
  const usage = (
    <UsagePanel
      usedQuota={usedQuota}
      requestCount={props.user?.request_count ?? 0}
      days={props.spendDays}
      totalQuota={props.spendTotalQuota}
      averageQuota={props.spendAverageQuota}
    />
  )
  const vip = (
    <VipCard membership={props.membership} savings={props.vipSavings} />
  )

  if (props.balanceShownAbove) {
    return (
      <WalletCardPair>
        {vip}
        {usage}
      </WalletCardPair>
    )
  }
  return (
    <>
      <WalletCardPair>
        <BalanceCard
          quota={props.user?.quota ?? 0}
          outlook={{
            usedQuota,
            averageQuota: props.spendAverageQuota,
            testCredit: props.testCredit,
          }}
          onTopUp={props.onTopUp}
          onRedeem={props.onRedeem}
        />
        {vip}
      </WalletCardPair>
      {usage}
    </>
  )
}
