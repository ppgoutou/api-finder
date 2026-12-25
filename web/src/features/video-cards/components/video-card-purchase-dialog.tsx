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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { formatWorkCost } from '@/features/video-studio/lib/work-cost'
import { isApiSuccess } from '@/features/wallet/api'
import { redirectToPaymentPage } from '@/features/wallet/lib'
import { getPaymentMethodName } from '@/features/wallet/lib/billing'
import { getPaymentIcon } from '@/features/wallet/lib/ui'
import { trackEvent } from '@/lib/analytics'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import {
  purchaseVideoCards,
  type VideoCardPack,
  type VideoCardPayMethod,
} from '../api'
import { useVideoCards } from '../hooks/use-video-cards'
import { packBonus, rememberCardPurchase } from '../lib/card-purchase'

/** Picks how a pack is paid for, says what it brings and opens the checkout. */
export function VideoCardPurchaseDialog(props: {
  pack: VideoCardPack
  returnPage: 'video-cards' | 'studio' | 'wallet'
  onClose: () => void
}) {
  const { t } = useTranslation()
  const cards = useVideoCards()
  const [picked, setPicked] = useState<VideoCardPayMethod>()
  const [paying, setPaying] = useState(false)
  const { pack } = props
  const method = picked ?? cards.payMethods[0]
  const bonus = packBonus(pack, method)
  const price =
    method === 'usdt'
      ? `${pack.price_usd.toFixed(2)} USDT`
      : `$${pack.price_usd.toFixed(2)}`

  const pay = async () => {
    if (!method) return
    setPaying(true)
    try {
      trackEvent('begin_checkout', {
        amount: pack.price_cny,
        payment_type: method,
        placement: 'video-cards',
      })
      const response = await purchaseVideoCards({
        cards: pack.cards,
        quota: pack.quota,
        payment_method: method,
        return_page: props.returnPage,
      })
      const payLink = response.data?.pay_link
      if (!isApiSuccess(response) || !payLink) {
        handleServerError(response, t('Payment request failed'))
        cards.refresh()
        return
      }
      rememberCardPurchase(cards.batches, pack.quota)
      if (!redirectToPaymentPage(payLink)) {
        toast.error(t('Invalid payment redirect URL'))
        return
      }
      toast.success(t('Redirecting to payment page...'))
    } catch (error) {
      handleServerError(error, t('Payment request failed'))
    } finally {
      setPaying(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) props.onClose()
      }}
      title={t('Buy {{count}} video cards', { count: pack.cards })}
      description={t(
        'Valid for {{days}} days. Cards cannot be refunded or turned into balance.',
        { days: cards.purchaseValidDays }
      )}
      contentClassName='sm:max-w-md'
    >
      <div className='flex flex-col gap-4'>
        <div
          role='radiogroup'
          aria-label={t('Payment Method')}
          className='grid gap-2 sm:grid-cols-2'
        >
          {cards.payMethods.map((item) => {
            const selected = item === method
            const extra = item === 'usdt' ? (pack.usdt_bonus ?? 0) : 0
            return (
              <Button
                key={item}
                type='button'
                role='radio'
                aria-checked={selected}
                variant='outline'
                className={cn(
                  'h-12 justify-start gap-2',
                  selected && 'border-primary text-primary border-2'
                )}
                onClick={() => setPicked(item)}
              >
                {getPaymentIcon(item, 'size-4')}
                {getPaymentMethodName(item, t)}
                {extra > 0 && (
                  <span className='bg-success text-caption ml-auto rounded-full px-2 font-semibold text-white'>
                    {t('+{{count}} cards', { count: extra })}
                  </span>
                )}
              </Button>
            )
          })}
        </div>
        <dl className='bg-muted/50 rounded-control flex flex-col gap-1.5 px-4 py-3 text-sm'>
          <div className='flex justify-between gap-4'>
            <dt className='text-muted-foreground'>{t('Pack')}</dt>
            <dd className='tabular-nums'>
              {t('{{count}} cards', { count: pack.cards })}
            </dd>
          </div>
          {bonus > 0 && (
            <div className='flex justify-between gap-4'>
              <dt className='text-muted-foreground'>{t('Extra cards')}</dt>
              <dd className='text-success font-semibold tabular-nums'>
                {t('+{{count}} cards', { count: bonus })}
              </dd>
            </div>
          )}
          <div className='flex justify-between gap-4 border-t pt-1.5 font-semibold'>
            <dt>{t('You get')}</dt>
            <dd className='tabular-nums'>
              {t('{{count}} cards', { count: pack.cards + bonus })}
            </dd>
          </div>
          <div className='flex justify-between gap-4'>
            <dt className='text-muted-foreground'>{t('Price')}</dt>
            <dd className='tabular-nums'>
              {formatWorkCost(pack.quota)} ({price})
            </dd>
          </div>
        </dl>
        {method === 'usdt' && (
          <p className='text-muted-foreground text-body-sm'>
            {t(
              'Send at least {{amount}} in total. If less arrives before the order ends, it is added to your balance instead of buying cards.',
              { amount: price }
            )}
          </p>
        )}
        <Button
          size='xl'
          disabled={!method || paying}
          onClick={() => void pay()}
        >
          {t('Pay {{amount}} with {{method}}', {
            // The method already names the currency.
            amount: method === 'usdt' ? pack.price_usd.toFixed(2) : price,
            method: getPaymentMethodName(method ?? '', t),
          })}
        </Button>
      </div>
    </Dialog>
  )
}
