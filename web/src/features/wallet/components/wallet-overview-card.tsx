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
  VipSupportContact,
  type MembershipInfo,
} from '@/features/membership'
import { VIP_BENEFIT_ICONS } from '@/features/membership/lib/benefit-icons'
import {
  VIP_DISPLAY_FONT,
  VIP_NIGHT_PANEL,
  VIP_NIGHT_STAGE,
  VIP_NIGHT_TEXT,
} from '@/features/membership/lib/vip-style'
import { useTypicalVideoCost } from '@/features/video-studio/hooks/use-typical-video-cost'
import { toIntlLocale } from '@/i18n/languages'
import { getCurrencyDisplay } from '@/lib/currency'
import { formatNumber, formatQuota } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { WALLET_SURFACE_CLASS } from '../constants'
import type { DailySpend, VipSavings } from '../lib/spend'
import type { NewUserBonusInfo, TestCreditInfo, UserWalletData } from '../types'
import { GettingStartedChecklist } from './getting-started-checklist'
import { SpendChart } from './spend-chart'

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
 * daily spending, and the member's tier beside it. A VIP member gets the
 * whole card on the dark VIP stage.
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

function BalanceBlock(props: WalletOverviewCardProps & { night?: boolean }) {
  const { t, i18n } = useTranslation()
  const night = props.night === true
  const balance = props.user?.quota ?? 0
  const runwayDays =
    props.spendAverageQuota > 0
      ? Math.floor(balance / props.spendAverageQuota)
      : 0
  const muted = night ? 'text-white/60' : 'text-muted-foreground'
  const strong = night ? 'text-white' : 'text-foreground'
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
        <b className={cn('font-semibold', strong)}>
          {formatQuota(props.user?.used_quota ?? 0)}
        </b>
      </span>
      <span>
        {t('API Requests')}{' '}
        <b className={cn('font-semibold', strong)}>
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
        <h2 className={cn('text-heading-3', strong)}>{t('Balance usage')}</h2>
      ) : (
        <>
          <p className={cn('text-sm', muted)}>{t('Current Balance')}</p>
          <p
            className={cn(
              'mt-1 text-5xl leading-none tabular-nums',
              VIP_DISPLAY_FONT,
              night ? 'text-white' : 'text-foreground'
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
      <p className={cn('mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm', muted)}>
        {summary}
      </p>
      {props.testCredit && props.testCredit.quota > 0 && (
        <p className={cn('mt-1.5 text-sm', muted)}>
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
            className={cn(
              'rounded-control font-semibold',
              night
                ? 'text-night bg-white hover:bg-white/90'
                : 'bg-brand hover:bg-brand-hover text-white'
            )}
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
          className={cn(
            'rounded-control font-semibold',
            night &&
              'border-white/20 bg-white/5 text-white hover:bg-white/10 hover:text-white'
          )}
        >
          <HugeiconsIcon
            icon={TicketStarIcon}
            className={cn('size-4', night ? VIP_NIGHT_TEXT : 'text-warning')}
            aria-hidden
          />
          {t('Top up with a code')}
        </Button>
        {ranOut && props.spendAverageQuota > 0 && (
          <span className={cn('text-xs', muted)}>
            {t('At your 30-day pace, {{amount}} lasts about 30 days', {
              amount: formatQuota(props.spendAverageQuota * 30),
            })}
          </span>
        )}
      </div>
      {neverSpent && !night && (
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
          night={night}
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

function VipOverview(
  props: WalletOverviewCardProps & { membership: MembershipInfo }
) {
  const { t } = useTranslation()
  const systemName = useSystemConfigStore((state) => state.config.systemName)
  const info = props.membership
  const savings = props.vipSavings
  const standardQuota = savings ? savings.spentQuota + savings.savedQuota : 0

  return (
    <section
      aria-label={t('Account overview')}
      className='rounded-panel from-accent-night/90 via-vip-from/35 to-accent-night/70 bg-linear-135 p-px shadow-[0_20px_50px_-16px_rgba(30,27,75,0.55)]'
    >
      <div
        className={cn(
          'relative grid gap-6 overflow-hidden rounded-[calc(var(--radius-panel)-1px)] p-5 sm:p-7 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:gap-10',
          VIP_NIGHT_STAGE,
          'bg-[radial-gradient(120%_140%_at_100%_0%,var(--color-vip-deep-mid)_0%,var(--color-night-raised)_42%,var(--color-night)_100%)]'
        )}
      >
        <div
          aria-hidden
          className='pointer-events-none absolute -top-24 -right-16 size-80 rounded-full bg-[radial-gradient(circle,rgba(124,58,237,0.45),transparent_70%)]'
        />
        <div className='relative min-w-0'>
          <div className='mb-5 flex items-center gap-3.5'>
            <span
              className={cn(
                'flex size-11 shrink-0 items-center justify-center rounded-2xl shadow-[0_0_0_4px_rgba(167,139,250,0.18),0_8px_24px_rgba(124,58,237,0.5)]',
                VIP_FILL
              )}
            >
              <HugeiconsIcon icon={CrownIcon} className='size-5' aria-hidden />
            </span>
            <div className='min-w-0'>
              <p
                className={cn(
                  'font-display text-micro truncate tracking-[0.18em] uppercase',
                  VIP_NIGHT_TEXT
                )}
              >
                {systemName} · VIP
              </p>
              <p className='text-sm text-white/70'>
                {t('Your VIP prices apply to every request automatically.')}
              </p>
            </div>
          </div>
          <BalanceBlock {...props} night />
        </div>

        <div className='relative flex min-w-0 flex-col gap-4'>
          <h3 className='text-heading-3'>{t('Your VIP benefits')}</h3>
          <VipHighlightTiles info={info} />
          {savings && savings.savedQuota > 0 && (
            <div className={cn('rounded-card p-4', VIP_NIGHT_PANEL)}>
              <p className='text-sm text-white/70'>
                {t('VIP prices saved you')}{' '}
                <b className={cn('font-display text-lg', VIP_NIGHT_TEXT)}>
                  {formatQuota(savings.savedQuota)}
                </b>{' '}
                <span className='text-xs text-white/50'>
                  {t('Last 30 days')}
                </span>
              </p>
              <dl className='mt-3 grid gap-2 text-xs'>
                {[
                  {
                    id: 'standard',
                    label: t('At standard prices'),
                    quota: standardQuota,
                    fill: 'bg-white/25',
                  },
                  {
                    id: 'vip',
                    label: t('At your VIP prices'),
                    quota: savings.spentQuota,
                    fill: 'bg-accent-night',
                  },
                ].map((row) => (
                  <div
                    key={row.id}
                    className='grid grid-cols-[6.5rem_1fr_auto] items-center gap-2'
                  >
                    <dt className='truncate text-white/60'>{row.label}</dt>
                    <div className='h-2 rounded-full bg-white/5'>
                      <div
                        className={cn('h-full rounded-full', row.fill)}
                        style={{
                          width: `${standardQuota > 0 ? (row.quota / standardQuota) * 100 : 0}%`,
                        }}
                      />
                    </div>
                    <dd className='text-white tabular-nums'>
                      {formatQuota(row.quota)}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
          <VipSupportContact handle={info.vip_support_telegram} night />
          <VipCompareButton
            source='wallet-overview-vip'
            label={t('See all VIP benefits')}
            className='self-start text-sm'
          />
        </div>
      </div>
    </section>
  )
}

function VipHighlightTiles(props: { info: MembershipInfo }) {
  const { t } = useTranslation()
  const info = props.info
  const savingPercent = getVipSavingPercent(info)
  const vipConcurrency = info.vip_concurrency ?? 0
  const tiles = [
    savingPercent > 0 && {
      id: 'price',
      value: `${savingPercent}%`,
      label: t('Off every model'),
    },
    vipConcurrency > 0 && {
      id: 'concurrency',
      value: String(vipConcurrency),
      label: t('Tasks at once'),
    },
    { id: 'support', value: t('24/7'), label: t('Dedicated support') },
  ].filter((tile) => !!tile)

  return (
    <dl className='grid grid-cols-3 gap-2'>
      {tiles.map((tile) => (
        <div
          key={tile.id}
          className={cn(
            'rounded-control flex min-w-0 flex-col-reverse items-center px-1 py-3 text-center',
            VIP_NIGHT_PANEL
          )}
        >
          <dt className='text-caption mt-1 text-white/55'>{tile.label}</dt>
          <dd
            className={cn(
              'text-2xl leading-none tabular-nums',
              VIP_DISPLAY_FONT,
              tile.id === 'price' ? VIP_NIGHT_TEXT : 'text-white'
            )}
          >
            {tile.value}
          </dd>
        </div>
      ))}
    </dl>
  )
}
