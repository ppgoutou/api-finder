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
  CrownIcon,
  FlashIcon,
  SquareLock02Icon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { formatQuota } from '@/lib/format'
import { cn } from '@/lib/utils'

import { getVipBenefits } from '../lib/benefits'
import { getMembershipProgress } from '../lib/progress'
import { VIP_DISPLAY_FONT, VIP_FILL, VIP_SURFACE } from '../lib/vip-style'
import type { MembershipInfo } from '../types'
import { VipCompareButton } from './vip-compare-button'
import { VipMemberCard } from './vip-member-card'

interface MembershipCardProps {
  info: MembershipInfo
  className?: string
  /** Shown to standard users; takes them to the top-up form. */
  onTopUp?: () => void
}

/**
 * The user's tier on the wallet page. A VIP member gets the black VIP card;
 * a standard member sees the benefits VIP unlocks and the way there.
 */
export function MembershipCard(props: MembershipCardProps) {
  const { t } = useTranslation()
  const info = props.info
  if (info.is_vip === true) {
    return <VipMemberCard info={info} className={props.className} />
  }

  const progress = getMembershipProgress(info)
  const standardConcurrency = info.standard_concurrency ?? 0
  const vipConcurrency = info.vip_concurrency ?? 0
  const benefits = getVipBenefits(info, t).slice(0, 4)

  return (
    <Card data-card-hover='false' className={cn('py-0', props.className)}>
      <CardContent className='grid gap-6 p-4 sm:p-7 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-center lg:gap-12'>
        <div className='min-w-0'>
          <div className='flex flex-wrap items-center gap-2'>
            <h3 className='text-heading-3 sm:text-2xl'>
              {t('Standard member')}
            </h3>
            <Badge variant='secondary' className='text-muted-foreground'>
              {t('Your current tier')}
            </Badge>
          </div>
          <p className='text-muted-foreground mt-2 text-sm'>
            {t(
              'Become VIP automatically when your top-ups reach the threshold. Redemption codes count too.'
            )}
          </p>
          <p className='text-vip mt-5 text-xs font-semibold'>
            {t('Unlocked with VIP')}
          </p>
          <ul className='mt-2 grid gap-2 sm:grid-cols-2'>
            {benefits.map((benefit) => (
              <li
                key={benefit.id}
                className='border-vip/30 bg-vip-soft/60 rounded-control flex min-w-0 items-center gap-2.5 border border-dashed px-3 py-2.5 text-sm'
              >
                <HugeiconsIcon
                  icon={SquareLock02Icon}
                  className='text-vip size-4 shrink-0'
                  aria-hidden
                />
                <span className='min-w-0'>{benefit.title}</span>
                {benefit.id === 'concurrency' && (
                  <span className='text-muted-foreground ms-auto shrink-0 text-xs tabular-nums'>
                    {standardConcurrency} →{' '}
                    <b className='text-vip font-semibold'>{vipConcurrency}</b>
                  </span>
                )}
              </li>
            ))}
          </ul>
          <VipCompareButton source='wallet-card' className='mt-4 text-sm' />
        </div>

        <MembershipProgressPanel
          info={info}
          percent={progress.percent}
          remainingQuota={progress.remainingQuota}
          onTopUp={props.onTopUp}
        />
      </CardContent>
    </Card>
  )
}

interface MembershipProgressPanelProps {
  info: MembershipInfo
  percent: number
  remainingQuota: number
  onTopUp?: () => void
}

function MembershipProgressPanel(props: MembershipProgressPanelProps) {
  const { t } = useTranslation()
  const totalThreshold = props.info.total_threshold_quota
  const singleThreshold = props.info.single_threshold_quota

  return (
    <div className='flex min-w-0 flex-col gap-3'>
      {totalThreshold > 0 && (
        <div>
          <div className='text-muted-foreground flex items-baseline justify-between gap-3 text-sm'>
            <span>{t('Total top-ups')}</span>
            <span>
              {t('Goal {{amount}}', { amount: formatQuota(totalThreshold) })}
            </span>
          </div>
          <p
            className={cn(
              'mt-1.5 text-4xl leading-none tabular-nums',
              VIP_DISPLAY_FONT
            )}
          >
            {formatQuota(props.info.paid_total_quota ?? 0)}
          </p>
          <div className='relative mt-4'>
            <Progress
              value={props.percent}
              aria-label={t('Progress toward VIP')}
              className='[&_[data-slot=progress-indicator]]:from-vip-from [&_[data-slot=progress-indicator]]:to-vip-to [&_[data-slot=progress-track]]:bg-foreground/10 [&_[data-slot=progress-indicator]]:bg-linear-90 [&_[data-slot=progress-track]]:h-2.5'
            />
            <span
              aria-hidden
              className='bg-card border-vip/40 absolute top-1/2 -right-1 flex size-7 -translate-y-1/2 items-center justify-center rounded-full border-2'
            >
              <HugeiconsIcon icon={CrownIcon} className='text-vip size-3.5' />
            </span>
          </div>
          <p className='text-muted-foreground mt-3 text-xs'>
            {t('{{amount}} more to become VIP', {
              amount: formatQuota(props.remainingQuota),
            })}
          </p>
        </div>
      )}
      {singleThreshold > 0 && (
        <div
          className={cn(
            'rounded-control flex items-center gap-2.5 border px-3 py-2.5 text-sm',
            VIP_SURFACE
          )}
        >
          <span
            className={cn(
              'flex size-7 shrink-0 items-center justify-center rounded-lg',
              VIP_FILL
            )}
          >
            <HugeiconsIcon icon={FlashIcon} className='size-3.5' aria-hidden />
          </span>
          {t('Or top up {{amount}} at once to become VIP right away.', {
            amount: formatQuota(singleThreshold),
          })}
        </div>
      )}
      {props.onTopUp && (
        <Button
          size='xl'
          className={cn(
            'w-full font-semibold shadow-[0_6px_18px_rgba(91,33,182,0.25)]',
            VIP_FILL
          )}
          onClick={props.onTopUp}
        >
          <HugeiconsIcon icon={CrownIcon} className='size-4' aria-hidden />
          {t('Top up and become VIP')}
        </Button>
      )}
    </div>
  )
}
