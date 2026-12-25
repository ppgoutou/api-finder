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
import { ArrowDown } from 'lucide-react'
import { useEffect, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'

import { SiteLogoMark } from '@/components/site-name-mark'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { formatWorkCost } from '@/features/video-studio/lib/work-cost'
import { PaymentIconChips } from '@/features/wallet/components/payment-icon-chips'
import { PAYMENT_TYPES } from '@/features/wallet/constants'
import { getPaymentMethodName } from '@/features/wallet/lib/billing'
import { formatYuan } from '@/features/wallet/lib/format'
import type { CodeShopItem } from '@/features/wallet/types'
import { cn } from '@/lib/utils'
import { useSystemConfigStore } from '@/stores/system-config-store'

import type { VideoCardPack, VideoCardPayMethod } from '../api'
import { useVideoCards } from '../hooks/use-video-cards'
import {
  CARD_STACK_BASE,
  CARD_STACK_STEP,
  packStackLayers,
} from '../lib/pack-stack'
import { VideoCardCodeForm } from './video-card-code-form'
import { VideoCardPurchaseDialog } from './video-card-purchase-dialog'

/** What the shop takes for its codes. */
const SHOP_PAY_METHODS = [PAYMENT_TYPES.WECHAT, PAYMENT_TYPES.ALIPAY]

/** The price on the left, the ways to pay it on the right. */
const PAY_BUTTON_CLASS =
  'h-12 w-full justify-between rounded-md pr-2.5 pl-4 text-lg font-bold tabular-nums hover:-translate-y-px motion-reduce:transition-none'

function BonusLine(props: { label: string; count: number }) {
  const { t } = useTranslation()
  return (
    <li className='flex items-center justify-between gap-2'>
      <span>{props.label}</span>
      <span className='text-success font-semibold tabular-nums'>
        {t('+{{count}} cards', { count: props.count })}
      </span>
    </li>
  )
}

/**
 * The pack drawn as a pile of video cards, thicker the more it holds. The
 * cards drop onto the pile one by one, the piles one after the other.
 */
function PackStack(props: { cards: number; order: number }) {
  const systemName = useSystemConfigStore((state) => state.config.systemName)
  const layers = packStackLayers(props.cards)
  return (
    <div
      aria-hidden
      className='card-stack'
      style={
        {
          '--order': props.order,
          '--poster': 'url(/video-card/card-poster.jpg)',
        } as CSSProperties
      }
    >
      {Array.from({ length: layers }, (_, layer) => (
        <span
          key={layer}
          className='card-stack-layer'
          style={
            {
              bottom: CARD_STACK_BASE + layer * CARD_STACK_STEP,
              '--layer': layer,
              '--height': layer / layers,
            } as CSSProperties
          }
        />
      ))}
      <div
        className='card-stack-lift'
        style={
          {
            bottom: CARD_STACK_BASE + layers * CARD_STACK_STEP,
            '--layer': layers,
          } as CSSProperties
        }
      >
        <div className='card-stack-float'>
          <span className='card-stack-layer card-stack-top'>
            <span className='card-stack-ray' />
            <span className='card-stack-logo'>
              <SiteLogoMark
                name={systemName}
                variant='lockup'
                className='h-full'
              />
            </span>
            <span className='card-stack-play'>
              <svg viewBox='0 0 10 10' fill='currentColor'>
                <path d='M3 1.8v6.4a.5.5 0 0 0 .77.42l5-3.2a.5.5 0 0 0 0-.84l-5-3.2A.5.5 0 0 0 3 1.8Z' />
              </svg>
            </span>
          </span>
        </div>
      </div>
    </div>
  )
}

function PackTile(props: {
  pack: VideoCardPack
  /** Its place in the row, from 0. */
  order: number
  validDays: number
  /** The ways to pay online; none while online payment is off. */
  payMethods: readonly VideoCardPayMethod[]
  /** The same pack as a code in the shop, for WeChat Pay and Alipay. */
  shopItem?: CodeShopItem
  /** Some pack is sold in the shop: this one keeps the room for its button. */
  shopRow: boolean
  onBuy: () => void
}) {
  const { t } = useTranslation()
  const { pack } = props
  const newUserBonus = pack.new_user_bonus ?? 0
  const usdtBonus = props.payMethods.includes('usdt')
    ? (pack.usdt_bonus ?? 0)
    : 0
  const price = formatWorkCost(pack.quota)
  return (
    <div
      className={cn(
        'card-pack bg-card rounded-card flex flex-col gap-3 border p-4 transition-transform hover:-translate-y-1 motion-reduce:transition-none',
        pack.recommended && 'holo-edge [--holo-fill:var(--card)]'
      )}
    >
      <PackStack cards={pack.cards} order={props.order} />
      <div className='flex items-center justify-between gap-2'>
        <p className='text-heading-3 tabular-nums'>
          {t('{{count}} cards', { count: pack.cards })}
        </p>
        {pack.recommended && <Badge>{t('Recommended')}</Badge>}
      </div>
      <p className='text-muted-foreground text-body-sm'>
        {t('{{price}} per card · valid for {{days}} days', {
          price: formatWorkCost(pack.quota / pack.cards),
          days: props.validDays,
        })}
      </p>
      {newUserBonus + usdtBonus > 0 && (
        <ul className='border-success/30 bg-success/10 rounded-control text-body-sm flex flex-col gap-1 border px-3 py-2'>
          {newUserBonus > 0 && (
            <BonusLine label={t('First payment')} count={newUserBonus} />
          )}
          {usdtBonus > 0 && (
            <BonusLine label={t('Pay with USDT')} count={usdtBonus} />
          )}
          <li className='border-success/30 mt-1 flex items-center justify-between gap-2 border-t pt-2'>
            <span>{t('Most you can get')}</span>
            <span className='font-semibold tabular-nums'>
              {t('{{count}} cards', {
                count: pack.cards + newUserBonus + usdtBonus,
              })}
            </span>
          </li>
        </ul>
      )}
      <div
        className={cn(
          'mt-auto flex flex-col gap-2',
          props.shopRow && 'sm:min-h-32'
        )}
      >
        <Button
          className={cn(
            PAY_BUTTON_CLASS,
            pack.recommended
              ? 'from-brand to-brand-hover shadow-brand/30 hover:shadow-brand/40 bg-linear-to-b shadow-md hover:shadow-lg'
              : 'bg-brand/10 text-brand-hover hover:bg-brand/16 dark:text-brand-on-dark'
          )}
          disabled={props.payMethods.length === 0}
          aria-label={[
            price,
            props.payMethods
              .map((method) => getPaymentMethodName(method, t))
              .join(' / '),
          ].join(' ')}
          onClick={props.onBuy}
        >
          {price}
          <PaymentIconChips methods={props.payMethods} />
        </Button>
        {props.shopItem && (
          <>
            <a
              href={props.shopItem.url}
              target='_blank'
              rel='noopener noreferrer'
              aria-label={t('{{price}} WeChat / Alipay', {
                price: formatYuan(props.shopItem.price_cny),
              })}
              className={cn(
                buttonVariants({ variant: 'outline' }),
                PAY_BUTTON_CLASS,
                'hover:border-foreground/30 hover:bg-background hover:shadow-md'
              )}
            >
              {formatYuan(props.shopItem.price_cny)}
              <PaymentIconChips methods={SHOP_PAY_METHODS} />
            </a>
            <p className='text-warning text-caption flex items-center justify-center gap-1 text-center'>
              <ArrowDown className='size-3.5 shrink-0' aria-hidden />
              {t('You get a code. Redeem it below.')}
            </p>
          </>
        )}
      </div>
    </div>
  )
}

/** The new-user cards and how long they are still on offer. */
function NewUserCardOffer(props: { endsAt: number }) {
  const { t } = useTranslation()
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))
  useEffect(() => {
    const timer = window.setInterval(
      () => setNow(Math.floor(Date.now() / 1000)),
      30 * 1000
    )
    return () => window.clearInterval(timer)
  }, [])
  const minutesLeft = Math.ceil((props.endsAt - now) / 60)
  if (minutesLeft <= 0) return null
  return (
    <p className='border-success/30 bg-success/10 rounded-control flex flex-wrap items-center gap-x-2 gap-y-1 border px-3 py-2 text-sm'>
      <span className='text-success font-semibold'>{t('New-user bonus')}</span>
      <span>
        {t(
          'Your first payment on the site brings extra cards when it buys a pack.'
        )}
      </span>
      <span className='text-muted-foreground text-xs'>
        {t('{{hours}} h {{minutes}} min left', {
          hours: Math.floor(minutesLeft / 60),
          minutes: minutesLeft % 60,
        })}
      </span>
    </p>
  )
}

/**
 * The packs on offer, each bought with a payment of its own.
 */
export function VideoCardPacks(props: {
  className?: string
  /** Where the checkout comes back to. */
  returnPage: 'studio' | 'wallet'
}) {
  const { t } = useTranslation()
  const cards = useVideoCards()
  const [pending, setPending] = useState<VideoCardPack | null>(null)
  const payable = cards.payMethods.length > 0
  const shopItems = cards.codeEnabled ? cards.codeShopItems : []
  const shopItemOf = (pack: VideoCardPack) =>
    shopItems.find((item) => item.cards === pack.cards)
  const packItems = new Set(cards.packs.map(shopItemOf))

  return (
    <div className='flex flex-col gap-3'>
      {payable && cards.packs.some((pack) => pack.new_user_bonus) && (
        <NewUserCardOffer endsAt={cards.newUserEndsAt} />
      )}
      <div className={cn('grid gap-3', props.className)}>
        {cards.packs.map((pack, order) => (
          <PackTile
            key={pack.cards}
            pack={pack}
            validDays={cards.purchaseValidDays}
            order={order}
            payMethods={cards.payMethods}
            shopItem={shopItemOf(pack)}
            shopRow={cards.packs.some(shopItemOf)}
            onBuy={() => setPending(pack)}
          />
        ))}
      </div>
      {!payable && (
        <p className='text-muted-foreground text-body-sm'>
          {t('Online payment is not available right now.')}
        </p>
      )}
      {cards.codeEnabled && (
        <VideoCardCodeForm
          shopUrl={cards.codeShopUrl}
          direct={shopItems.length > 0}
          shopItems={shopItems.filter((item) => !packItems.has(item))}
        />
      )}
      {pending && (
        <VideoCardPurchaseDialog
          pack={pending}
          returnPage={props.returnPage}
          onClose={() => setPending(null)}
        />
      )}
    </div>
  )
}
