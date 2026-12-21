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
  ArrowRight02Icon,
  Cancel01Icon,
  GiftIcon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  WELCOME_GIFT_QUERY_KEY,
  getWelcomeGift,
} from '@/features/welcome-gift/api'
import { trackEvent } from '@/lib/analytics'
import { formatBillingCurrencyFromUSD } from '@/lib/currency'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { getTopupInfo } from '../api'
import {
  NEW_USER_BONUS_OFFER_QUERY_KEY,
  countdownParts,
  newUserBonusPopupArea,
} from '../lib/new-user-bonus'
import type { NewUserBonusInfo } from '../types'

/**
 * sessionStorage key: the popup already showed in this area of the site in
 * this browser session.
 */
function shownKey(userId: number, area: string): string {
  return `new-user-bonus-popup:${userId}:${area}`
}

/**
 * Tells a new user that their first top-up still earns a bonus, with a live
 * countdown: once per visit on the AI studio, once on the wallet and once on
 * any other page. It waits while the welcome gift box is up. Someone who had
 * not been charged when the page loaded sees it on the wallet only: the
 * creation page offers them a priced first video, and its quick top-up shows
 * the bonus. From the visit after their first charge it shows everywhere.
 */
export function NewUserBonusPopup() {
  const userId = useAuthStore((state) => state.auth.user?.id ?? 0)
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)

  const offer = useQuery({
    queryKey: [...NEW_USER_BONUS_OFFER_QUERY_KEY, userId],
    enabled: userId > 0,
    queryFn: async () =>
      requireServerSuccess(await getTopupInfo()).data?.new_user_bonus ?? null,
    staleTime: 5 * 60_000,
    meta: { errorToast: false },
  })
  // Shares the gift box's query, so this waits until the box is dealt with.
  const gift = useQuery({
    queryKey: [...WELCOME_GIFT_QUERY_KEY, userId],
    enabled: userId > 0,
    queryFn: async () => requireServerSuccess(await getWelcomeGift()).data,
    staleTime: 5 * 60_000,
    meta: { errorToast: false },
  })

  const bonus = offer.data
  const area = newUserBonusPopupArea(pathname)
  // Whether the account had never been charged when this page loaded; a first
  // video submitted later does not bring the popup up in the same visit.
  const neverChargedAtLoad = useRef<boolean | null>(null)
  if (neverChargedAtLoad.current === null && gift.data) {
    neverChargedAtLoad.current = gift.data.first_video_pending === true
  }
  const waitsForFirstCharge = neverChargedAtLoad.current !== false
  let giftPending = gift.isPending || gift.data?.eligible === true
  if (gift.data?.eligible === true) {
    try {
      giftPending = !window.sessionStorage.getItem(
        `welcome-gift-dismissed:${userId}`
      )
    } catch {
      // Without storage, the gift box keeps the stage.
    }
  }

  useEffect(() => {
    if (!bonus || giftPending || userId <= 0) return
    if (area !== 'wallet' && waitsForFirstCharge) return
    if (bonus.ends_at <= Math.floor(Date.now() / 1000)) return
    try {
      if (window.sessionStorage.getItem(shownKey(userId, area))) return
      window.sessionStorage.setItem(shownKey(userId, area), '1')
    } catch {
      // Without storage it may show again on the next page load.
    }
    trackEvent('new_user_bonus_popup_shown', {
      percent: bonus.percent,
      placement: area,
    })
    setOpen(true)
  }, [bonus, area, giftPending, waitsForFirstCharge, userId])

  if (!bonus) return null
  return (
    <NewUserBonusDialog
      open={open}
      offer={bonus}
      onClose={() => setOpen(false)}
      onTopUp={() => {
        trackEvent('new_user_bonus_popup_click', {
          percent: bonus.percent,
          placement: area,
        })
        setOpen(false)
        // On the wallet the top-up form is already on the page.
        if (area !== 'wallet') void navigate({ to: '/wallet' })
      }}
    />
  )
}

export function NewUserBonusDialog(props: {
  open: boolean
  offer: NewUserBonusInfo
  onClose: () => void
  onTopUp: () => void
}) {
  const { t } = useTranslation()
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))
  useEffect(() => {
    if (!props.open) return
    const timer = window.setInterval(
      () => setNow(Math.floor(Date.now() / 1000)),
      1000
    )
    return () => window.clearInterval(timer)
  }, [props.open])

  const { percent, max_bonus_usd: maxUSD } = props.offer
  const money = (usd: number) =>
    formatBillingCurrencyFromUSD(usd, {
      digitsLarge: 0,
      digitsSmall: 2,
      abbreviate: false,
    })
  // An example that earns the full bonus: the amount the cap is reached at,
  // or $100 when there is no cap.
  const examplePaid = maxUSD > 0 ? Math.min(100, (maxUSD * 100) / percent) : 100
  const exampleBonus = (examplePaid * percent) / 100
  const left = countdownParts(props.offer.ends_at - now)
  const tiles = [
    { key: 'h', value: left.hours, unit: t('Hrs') },
    { key: 'm', value: left.minutes, unit: t('Mins') },
    { key: 's', value: left.seconds, unit: t('Secs') },
  ]

  return (
    <Dialog open={props.open} onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent
        showCloseButton={false}
        className='overflow-hidden rounded-3xl p-0 sm:max-w-sm'
      >
        {/* The dark class gives the header its night-stage colours. */}
        <div className='dark bg-vip-deep relative px-6 pt-7 pb-6 text-center text-white'>
          <DialogClose
            render={
              <Button
                variant='ghost'
                size='icon-sm'
                className='absolute top-3 right-3 text-white/70 hover:bg-white/10 hover:text-white'
              />
            }
          >
            <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
            <span className='sr-only'>{t('Close')}</span>
          </DialogClose>
          <HugeiconsIcon
            icon={GiftIcon}
            className='text-accent-night mx-auto size-8'
            aria-hidden
          />
          <p className='text-accent-night mt-2 text-xs'>
            {t('New users only · first top-up only')}
          </p>
          <DialogTitle className='mt-1 text-3xl font-bold text-white'>
            {t('First top-up bonus')}{' '}
            <span className='text-highlight tabular-nums'>{percent}%</span>
          </DialogTitle>
          <DialogDescription className='mt-1 text-sm text-white/70'>
            {maxUSD > 0
              ? t('Up to {{max}} extra', { max: money(maxUSD) })
              : t('Extra credit on your first top-up, with no limit.')}
          </DialogDescription>
          <div
            className='mt-5 flex items-start justify-center gap-1.5'
            role='timer'
            aria-label={t('Offer ends in')}
          >
            {tiles.map((tile, index) => (
              <div key={tile.key} className='flex items-start gap-1.5'>
                {index > 0 && (
                  <span className='text-accent-night pt-1.5 text-xl font-semibold'>
                    :
                  </span>
                )}
                <div className='min-w-12 rounded-xl bg-black/30 px-2 pt-1.5 pb-1 ring-1 ring-white/10'>
                  <span
                    className={cn(
                      'block text-2xl leading-tight font-semibold tabular-nums',
                      tile.key === 's' && 'text-highlight'
                    )}
                  >
                    {String(tile.value).padStart(2, '0')}
                  </span>
                  <span className='text-micro block text-white/60'>
                    {tile.unit}
                  </span>
                </div>
              </div>
            ))}
          </div>
          <p className='mt-2 text-xs text-white/50'>
            {t('until the offer ends')}
          </p>
        </div>
        <div className='flex flex-col gap-3 px-6 pt-5 pb-5'>
          <div className='bg-success/10 text-success flex items-center justify-between rounded-xl px-4 py-2.5 text-sm'>
            <span>{t('Pay {{paid}}', { paid: money(examplePaid) })}</span>
            <HugeiconsIcon
              icon={ArrowRight02Icon}
              className='size-4'
              aria-hidden
            />
            <span className='font-semibold'>
              {t('Get {{credited}}', {
                credited: money(examplePaid + exampleBonus),
              })}
            </span>
          </div>
          <Button size='xl' className='w-full' onClick={props.onTopUp}>
            {t('Top up now and claim it')}
          </Button>
          <Button variant='ghost' size='sm' onClick={props.onClose}>
            {t('Maybe later')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
