import { GiftIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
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
import { Loader2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { formatLocalCurrencyAmount } from '@/lib/currency'
import { formatTimestampToDate } from '@/lib/format'

import { DEFAULT_DISCOUNT_RATE } from '../../constants'
import {
  formatPaymentAmount,
  getPaymentCurrency,
  getPaymentIcon,
  getUsdtBonusForAmount,
  isStripePayment,
  isUSDTPayment,
  type UsdtBonusTier,
} from '../../lib'
import { newUserBonusAmount } from '../../lib/new-user-bonus'
import type { NewUserBonusInfo, PaymentMethod } from '../../types'

interface PaymentConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
  topupAmount: number
  paymentAmount: number
  paymentMethod: PaymentMethod | undefined
  calculating: boolean
  processing: boolean
  discountRate?: number
  usdExchangeRate?: number
  usdtActiveOrderExpiresAt?: number
  usdtBonusTiers?: UsdtBonusTier[]
  /** The viewer's running new-user bonus, if any. */
  newUserBonus?: NewUserBonusInfo | null
  /** Turns topupAmount into USD, for the bonus cap. */
  toUSD?: (amount: number) => number
}

export function PaymentConfirmDialog({
  open,
  onOpenChange,
  onConfirm,
  topupAmount,
  paymentAmount,
  paymentMethod,
  calculating,
  processing,
  discountRate = DEFAULT_DISCOUNT_RATE,
  usdExchangeRate = 1,
  usdtActiveOrderExpiresAt,
  usdtBonusTiers = [],
  newUserBonus,
  toUSD = (amount) => amount,
}: PaymentConfirmDialogProps) {
  const { t } = useTranslation()
  const [now] = useState(() => Math.floor(Date.now() / 1000))
  const opensActiveUsdtOrder =
    isUSDTPayment(paymentMethod?.type ?? '') &&
    usdtActiveOrderExpiresAt !== undefined
  const hasDiscount = discountRate > 0 && discountRate < 1 && paymentAmount > 0
  const originalAmount = hasDiscount ? paymentAmount / discountRate : 0
  const discountAmount = hasDiscount ? originalAmount - paymentAmount : 0
  const paymentCurrency = getPaymentCurrency(paymentMethod?.type)
  const usdtBonus =
    isUSDTPayment(paymentMethod?.type ?? '') && paymentAmount > 0
      ? getUsdtBonusForAmount(usdtBonusTiers, paymentAmount)
      : {}
  const firstTopupBonus = newUserBonusAmount(
    newUserBonus,
    topupAmount,
    toUSD(topupAmount),
    now
  )
  const usdtBonusAmount = usdtBonus.reached
    ? (topupAmount * usdtBonus.reached.percent) / 100
    : 0
  const formatCredit = (amount: number) =>
    formatLocalCurrencyAmount(amount * usdExchangeRate, {
      digitsLarge: 2,
      digitsSmall: 2,
      abbreviate: false,
    })

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className='max-sm:w-[calc(100vw-1.5rem)] sm:max-w-md'>
        <AlertDialogHeader>
          <AlertDialogTitle className='text-xl font-semibold'>
            {t('Confirm Payment')}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t('Review your payment details')}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className='space-y-3 py-3 sm:space-y-4 sm:py-4'>
          <div className='flex items-center justify-between'>
            <span className='text-muted-foreground text-sm'>
              {t('Topup Amount')}
            </span>
            <span className='text-lg font-semibold'>
              {formatLocalCurrencyAmount(topupAmount * usdExchangeRate, {
                digitsLarge: 2,
                digitsSmall: 2,
                abbreviate: false,
              })}
            </span>
          </div>

          {firstTopupBonus > 0 && (
            <>
              <div className='flex items-center justify-between text-sm'>
                <span className='text-success flex items-center gap-1.5 font-medium'>
                  <HugeiconsIcon
                    icon={GiftIcon}
                    className='size-4'
                    aria-hidden
                  />
                  {t('New-user first top-up bonus {{percent}}%', {
                    percent: newUserBonus?.percent ?? 0,
                  })}
                </span>
                <span className='text-success font-semibold'>
                  +{formatCredit(firstTopupBonus)}
                </span>
              </div>
              {usdtBonusAmount > 0 && usdtBonus.reached && (
                <div className='flex items-center justify-between text-sm'>
                  <span className='text-success font-medium'>
                    {t('USDT bonus {{percent}}%', {
                      percent: usdtBonus.reached.percent,
                    })}
                  </span>
                  <span className='text-success font-semibold'>
                    +{formatCredit(usdtBonusAmount)}
                  </span>
                </div>
              )}
              <div className='flex items-center justify-between border-t pt-3'>
                <span className='text-muted-foreground text-sm'>
                  {t('Total credited')}
                </span>
                <span className='text-base font-semibold'>
                  {formatCredit(
                    topupAmount + firstTopupBonus + usdtBonusAmount
                  )}
                </span>
              </div>
            </>
          )}

          <div className='flex items-center justify-between'>
            <span className='text-muted-foreground text-sm'>
              {t('You Pay')}
            </span>
            {calculating ? (
              <Skeleton className='h-6 w-24' />
            ) : (
              <div className='flex items-baseline gap-2'>
                <span className='text-2xl font-semibold'>
                  {formatPaymentAmount(paymentAmount, paymentCurrency)}
                </span>
                {hasDiscount && (
                  <span className='text-muted-foreground text-sm line-through'>
                    {formatPaymentAmount(originalAmount, paymentCurrency)}
                  </span>
                )}
              </div>
            )}
          </div>

          {paymentMethod && isStripePayment(paymentMethod.type) && (
            <p className='text-muted-foreground text-xs'>
              {t(
                'The final charge is shown on the Stripe payment page and may be displayed in your local currency.'
              )}
            </p>
          )}

          {paymentMethod && isUSDTPayment(paymentMethod.type) && (
            <p className='text-muted-foreground text-xs'>
              {t(
                'Send USDT on the TRON network (TRC-20) only. Your balance is credited by the amount received, so a short transfer or exchange withdrawal fee reduces it.'
              )}
            </p>
          )}

          {opensActiveUsdtOrder && !calculating && (
            <Alert>
              <AlertDescription>
                {t(
                  'You have a USDT order that has not expired (until {{time}}), so its payment page will open. The suggested amount there is from that order: send the amount above. Your balance is credited by the amount received.',
                  { time: formatTimestampToDate(usdtActiveOrderExpiresAt ?? 0) }
                )}
              </AlertDescription>
            </Alert>
          )}

          {usdtBonus.reached && !calculating && (
            <div className='bg-muted/50 space-y-1 rounded-lg p-3'>
              {/* With the new-user bonus the USDT bonus is listed above. */}
              {firstTopupBonus <= 0 && (
                <div className='flex items-center justify-between text-sm'>
                  <span className='text-muted-foreground'>
                    {t('USDT bonus')}
                  </span>
                  <span className='text-success font-semibold'>
                    {t('+{{amount}} ({{percent}}%)', {
                      amount: formatLocalCurrencyAmount(
                        ((topupAmount * usdtBonus.reached.percent) / 100) *
                          usdExchangeRate,
                        { digitsLarge: 2, digitsSmall: 2, abbreviate: false }
                      ),
                      percent: usdtBonus.reached.percent,
                    })}
                  </span>
                </div>
              )}
              <p className='text-muted-foreground text-xs'>
                {t(
                  'Added once this order has received at least {{min}} USDT. If less arrives, the bonus drops to the tier the amount received reaches.',
                  { min: usdtBonus.reached.minUsdt }
                )}
              </p>
            </div>
          )}

          {!usdtBonus.reached && usdtBonus.next && !calculating && (
            <p className='text-muted-foreground text-xs'>
              {t(
                'Pay at least {{min}} USDT in one order to get a {{percent}}% bonus.',
                {
                  min: usdtBonus.next.minUsdt,
                  percent: usdtBonus.next.percent,
                }
              )}
            </p>
          )}

          {hasDiscount && !calculating && (
            <div className='bg-muted/50 rounded-lg p-3'>
              <div className='flex items-center justify-between text-sm'>
                <span className='text-muted-foreground'>{t('You save')}</span>
                <span className='text-success font-semibold'>
                  {formatPaymentAmount(discountAmount, paymentCurrency)}
                </span>
              </div>
            </div>
          )}

          <div className='border-t pt-4'>
            <div className='flex items-center justify-between'>
              <span className='text-muted-foreground text-sm'>
                {t('Payment Method')}
              </span>
              <div className='flex items-center gap-2'>
                {getPaymentIcon(
                  paymentMethod?.type,
                  'h-4 w-4',
                  paymentMethod?.icon,
                  paymentMethod?.name
                )}
                <span className='font-medium'>{paymentMethod?.name}</span>
              </div>
            </div>
          </div>
        </div>

        <AlertDialogFooter className='grid grid-cols-2 gap-2 sm:flex'>
          <AlertDialogCancel disabled={processing}>
            {t('Cancel')}
          </AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm} disabled={processing}>
            {processing && <Loader2 className='mr-2 h-4 w-4 animate-spin' />}
            {opensActiveUsdtOrder
              ? t('Open payment page')
              : t('Confirm Payment')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
