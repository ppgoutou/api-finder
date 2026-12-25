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
  ShoppingBag01Icon,
  TicketStarIcon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { Check } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

import { WALLET_HEADER_ACTION_CLASS, WALLET_SURFACE_CLASS } from '../constants'

export type PurchaseMethod = 'online' | 'code'

interface PurchaseChip {
  id: string
  label: string
  className: string
}

interface PurchaseCardProps {
  method: PurchaseMethod
  onMethodChange: (method: PurchaseMethod) => void
  /** False while every online gateway is off: only codes are offered. */
  onlineAvailable: boolean
  /** Shows the USDT bonus chip on the online option. */
  usdtBonusPercent?: number
  loading?: boolean
  onOpenBilling: () => void
  online: ReactNode
  code: ReactNode
  /** The switch between buying credit and buying video cards, on top. */
  productSwitch?: ReactNode
  /** The video card packs, shown in place of the ways to buy credit. */
  cardPacks?: ReactNode
}

/**
 * The two equal ways to buy credit, side by side: pay online, or buy a
 * redemption code in the shop with WeChat Pay or Alipay. Picking one shows
 * its form underneath. An account in the video card pool switches the whole
 * card over to buying video cards.
 */
export function PurchaseCard(props: PurchaseCardProps) {
  const { t } = useTranslation()
  const buysCards = props.cardPacks != null
  let note = t('Buy a redemption code, then redeem it here')
  if (buysCards) {
    note = t(
      'Paid for directly, not from your balance. They work on the site and through the API. No refunds.'
    )
  } else if (props.onlineAvailable) {
    note = t('Two ways to pay, the same credit either way')
  }
  const method = props.onlineAvailable ? props.method : 'code'
  const title = (
    // The switch, where there is one, already names what is bought.
    <h2
      id='wallet-purchase-title'
      className={cn('text-heading-3', props.productSwitch && 'sr-only')}
    >
      {buysCards ? t('Buy video cards') : t('Buy credit')}
    </h2>
  )
  const noteLine = <p className='text-muted-foreground text-sm'>{note}</p>

  const options = [
    props.onlineAvailable && {
      id: 'online' as const,
      icon: CreditCardIcon,
      iconClass: 'bg-brand/12 text-brand-hover dark:text-brand-on-dark',
      step: t('Option 1'),
      title: t('Top up online'),
      detail: t('Card, Apple Pay or USDT. Credit arrives the moment you pay.'),
      chips: [
        {
          id: 'stripe',
          label: 'Stripe',
          className: 'bg-muted text-foreground',
        },
        (props.usdtBonusPercent ?? 0) > 0 && {
          id: 'usdt',
          label: t('USDT up to +{{percent}}%', {
            percent: props.usdtBonusPercent,
          }),
          className: 'bg-success/12 text-success',
        },
      ],
    },
    {
      id: 'code' as const,
      icon: TicketStarIcon,
      iconClass: 'bg-warning/15 text-warning',
      step: props.onlineAvailable ? t('Option 2') : undefined,
      title: t('Top up with a code'),
      detail: t(
        'Buy a code in the shop with WeChat Pay or Alipay, then enter it here.'
      ),
      chips: [
        {
          id: 'wechat',
          label: t('WeChat Pay'),
          className: 'bg-wechat/12 text-wechat',
        },
        {
          id: 'alipay',
          label: t('Alipay'),
          className: 'bg-alipay/12 text-alipay',
        },
        {
          id: 'forever',
          label: t('Credit never expires'),
          className: 'bg-muted text-foreground',
        },
      ],
    },
  ].filter((option) => !!option)

  return (
    <section
      id='wallet-add-funds'
      aria-labelledby='wallet-purchase-title'
      className={cn(
        'bg-card rounded-panel scroll-mt-4 border p-4 sm:p-6',
        WALLET_SURFACE_CLASS
      )}
    >
      <div
        className={cn(
          'flex flex-wrap justify-between gap-3',
          props.productSwitch ? 'items-center' : 'items-start'
        )}
      >
        {props.productSwitch ?? (
          <div className='flex min-w-0 flex-1 basis-60 items-center gap-3'>
            <span className='bg-brand/12 text-brand-hover dark:text-brand-on-dark rounded-control flex size-10 shrink-0 items-center justify-center'>
              <HugeiconsIcon
                icon={ShoppingBag01Icon}
                className='size-5'
                aria-hidden
              />
            </span>
            <div>
              {title}
              {noteLine}
            </div>
          </div>
        )}
        <Button
          variant='ghost'
          size='sm'
          onClick={props.onOpenBilling}
          className={WALLET_HEADER_ACTION_CLASS}
        >
          {t('Order History')}
        </Button>
      </div>
      {props.productSwitch && (
        <div className='mt-3'>
          {title}
          {noteLine}
        </div>
      )}

      {buysCards && <div className='mt-4'>{props.cardPacks}</div>}
      {!buysCards && props.loading && (
        <div className='mt-5 grid gap-3' data-testid='purchase-card-skeleton'>
          <div className='grid gap-3 sm:grid-cols-2'>
            <Skeleton className='h-28 rounded-2xl' />
            <Skeleton className='h-28 rounded-2xl' />
          </div>
          <Skeleton className='h-56 rounded-2xl' />
        </div>
      )}
      {!buysCards && !props.loading && (
        <>
          <div
            role='radiogroup'
            aria-label={t('How to buy credit')}
            className={cn(
              'mt-5 grid gap-3',
              options.length > 1 && 'grid-cols-2'
            )}
          >
            {options.map((option) => {
              const active = method === option.id
              return (
                // oxlint-disable-next-line design/no-raw-button -- a radio card holding an icon, text and chips
                <button
                  key={option.id}
                  type='button'
                  role='radio'
                  aria-checked={active}
                  onClick={() => props.onMethodChange(option.id)}
                  className={cn(
                    'rounded-card relative flex min-w-0 flex-col gap-2 border-2 p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:flex-row sm:gap-3.5 sm:p-4',
                    active
                      ? 'border-brand bg-brand/6'
                      : 'border-border hover:border-foreground/30 bg-card'
                  )}
                >
                  {active && (
                    <span
                      aria-hidden
                      className='bg-brand absolute top-0 right-0 flex size-6 items-center justify-center rounded-tr-[calc(var(--radius-card)-2px)] rounded-bl-lg text-white'
                    >
                      <Check className='size-3.5' strokeWidth={3} />
                    </span>
                  )}
                  <span
                    className={cn(
                      'rounded-control flex size-10 shrink-0 items-center justify-center',
                      option.iconClass
                    )}
                  >
                    <HugeiconsIcon
                      icon={option.icon}
                      className='size-5'
                      aria-hidden
                    />
                  </span>
                  <span className='flex min-w-0 flex-col gap-1'>
                    {option.step && (
                      <span className='text-muted-foreground text-caption'>
                        {option.step}
                      </span>
                    )}
                    <span className='text-base font-semibold'>
                      {option.title}
                    </span>
                    <span className='text-muted-foreground hidden text-sm sm:block'>
                      {option.detail}
                    </span>
                    <span className='mt-1 hidden flex-wrap gap-1.5 sm:flex'>
                      {(option.chips as (PurchaseChip | false)[])
                        .filter((chip): chip is PurchaseChip => chip !== false)
                        .map((chip) => (
                          <span
                            key={chip.id}
                            className={cn(
                              'text-caption rounded-full px-2 py-0.5 font-medium',
                              chip.className
                            )}
                          >
                            {chip.label}
                          </span>
                        ))}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
          <p className='text-muted-foreground mt-2 text-sm sm:hidden'>
            {options.find((option) => option.id === method)?.detail}
          </p>

          <div className='mt-5'>
            {method === 'online' ? props.online : props.code}
          </div>
        </>
      )}
    </section>
  )
}
