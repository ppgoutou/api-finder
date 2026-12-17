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
import { Link } from '@tanstack/react-router'
import { Check } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, buttonVariants } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'

import type { NewUserBonusInfo } from '../types'
import { NewUserBonusOffer } from './new-user-bonus-offer'

type StepState = 'done' | 'current' | 'upcoming'

interface Step {
  id: string
  state: StepState
  title: string
  detail?: string
  action?: ReactNode
}

interface GettingStartedChecklistProps {
  /** The balance, formatted; empty while the balance is 0. */
  balanceLabel?: string
  /** About how many videos the balance makes; 0 when unknown. */
  balanceVideos: number
  /** The smallest online top-up, formatted, and the videos it makes. */
  minTopupLabel?: string
  minTopupVideos: number
  /** Resolution the video estimates are for, such as 720P. */
  videoResolution?: string
  newUserBonus?: NewUserBonusInfo | null
  onTopUp?: () => void
  onRedeem: () => void
}

/**
 * Three first steps for someone who has never spent anything: get credit,
 * make a first video, create an API key. The first step is done once the
 * balance is above 0; the wallet swaps the list for the spending chart after
 * the first charge.
 */
export function GettingStartedChecklist(props: GettingStartedChecklistProps) {
  const { t } = useTranslation()
  const hasCredit = !!props.balanceLabel
  const resolution = props.videoResolution ?? ''
  const linkClass = cn(
    buttonVariants({ variant: 'ghost', size: 'sm' }),
    'text-brand-hover dark:text-brand-on-dark shrink-0 font-semibold'
  )

  let videoDetail: string | undefined
  if (hasCredit && props.balanceVideos > 0) {
    videoDetail = t(
      'Your {{amount}} makes about {{count}} {{resolution}} videos',
      {
        amount: props.balanceLabel,
        count: props.balanceVideos,
        resolution,
      }
    )
  } else if (!hasCredit && props.minTopupLabel && props.minTopupVideos > 0) {
    videoDetail = t('{{amount}} makes about {{count}} {{resolution}} videos', {
      amount: props.minTopupLabel,
      count: props.minTopupVideos,
      resolution,
    })
  }

  const steps: Step[] = [
    hasCredit
      ? {
          id: 'credit',
          state: 'done',
          title: t('Credit ready: {{amount}}', { amount: props.balanceLabel }),
        }
      : {
          id: 'credit',
          state: 'current',
          title: t('Get credit'),
          detail: props.minTopupLabel
            ? t(
                'Top up online from {{amount}}, or buy a code with WeChat Pay or Alipay',
                { amount: props.minTopupLabel }
              )
            : t('Buy a code with WeChat Pay or Alipay'),
          action: (
            <span className='flex shrink-0 gap-1.5'>
              {props.onTopUp && (
                <Button
                  size='sm'
                  onClick={props.onTopUp}
                  className='bg-brand hover:bg-brand-hover text-white'
                >
                  {t('Top up online')}
                </Button>
              )}
              <Button size='sm' variant='outline' onClick={props.onRedeem}>
                {t('Redemption code')}
              </Button>
            </span>
          ),
        },
    {
      id: 'video',
      state: hasCredit ? 'current' : 'upcoming',
      title: t('Generate your first video'),
      detail: videoDetail,
      action: hasCredit ? (
        <Link
          to='/video-studio'
          className={cn(
            buttonVariants({ size: 'sm' }),
            'bg-brand hover:bg-brand-hover shrink-0 text-white'
          )}
        >
          {t('Start creating')}
        </Link>
      ) : (
        <span className='text-muted-foreground shrink-0 text-xs'>
          {t('After you top up')}
        </span>
      ),
    },
    {
      id: 'key',
      state: 'upcoming',
      title: t('Create an API key'),
      detail: t('Developers can set up a key first.'),
      action: (
        <Link to='/keys' className={linkClass}>
          {t('Create')} ›
        </Link>
      ),
    },
  ]
  const doneCount = steps.filter((step) => step.state === 'done').length

  return (
    <section
      aria-labelledby='wallet-getting-started'
      className='bg-muted/60 rounded-card mt-6 border px-4 pt-3.5 pb-4'
    >
      <div className='flex items-baseline justify-between gap-3'>
        <h3 id='wallet-getting-started' className='text-sm font-semibold'>
          {t('Get started')}
        </h3>
        <span className='text-muted-foreground text-xs tabular-nums'>
          {doneCount} / {steps.length}
        </span>
      </div>
      <Progress
        value={Math.max((doneCount / steps.length) * 100, 4)}
        aria-label={t('Get started')}
        className='[&_[data-slot=progress-indicator]]:bg-brand mt-2.5 [&_[data-slot=progress-track]]:h-1.5'
      />
      <ol className='mt-3 grid gap-2'>
        {steps.map((step, index) => (
          <li
            key={step.id}
            aria-current={step.state === 'current' ? 'step' : undefined}
            className={cn(
              'rounded-control flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 border px-3 py-2.5 sm:flex-nowrap',
              step.state === 'current'
                ? 'border-brand/35 bg-brand/6'
                : 'bg-card'
            )}
          >
            <StepMark state={step.state} index={index + 1} />
            <span className='min-w-0 flex-1'>
              <span
                className={cn(
                  'block text-sm',
                  step.state === 'done' && 'text-muted-foreground line-through',
                  step.state === 'current' && 'font-semibold',
                  step.state === 'upcoming' && 'font-medium'
                )}
              >
                {step.title}
              </span>
              {step.detail && (
                <span className='text-muted-foreground block text-xs'>
                  {step.detail}
                </span>
              )}
            </span>
            {step.action}
          </li>
        ))}
      </ol>
      {!hasCredit && props.newUserBonus && (
        <div className='mt-2.5'>
          <NewUserBonusOffer offer={props.newUserBonus} />
        </div>
      )}
    </section>
  )
}

function StepMark(props: { state: StepState; index: number }) {
  if (props.state === 'done') {
    return (
      <span className='bg-success flex size-6 shrink-0 items-center justify-center rounded-full text-white'>
        <Check className='size-3.5' strokeWidth={3} aria-hidden />
      </span>
    )
  }
  return (
    <span
      className={cn(
        'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums',
        props.state === 'current'
          ? 'bg-brand text-white'
          : 'border-foreground/20 text-muted-foreground border-2'
      )}
    >
      {props.index}
    </span>
  )
}
