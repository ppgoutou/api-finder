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
import { GiftIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Dialog,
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
import { useAuthStore } from '@/stores/auth-store'

import { getTopupInfo } from '../api'
import {
  NEW_USER_BONUS_OFFER_QUERY_KEY,
  formatCountdown,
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
 * any other page. It waits while the welcome gift box is up.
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
  }, [bonus, area, giftPending, userId])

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

  return (
    <Dialog open={props.open} onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent className='overflow-hidden p-0 sm:max-w-md'>
        <div className='from-brand to-vip-to bg-gradient-to-br px-6 pt-7 pb-6 text-center text-white'>
          <HugeiconsIcon
            icon={GiftIcon}
            className='mx-auto size-10 animate-bounce'
            aria-hidden
          />
          <p className='mt-2 text-sm font-semibold tracking-wide uppercase opacity-90'>
            {t('New users only')}
          </p>
          <DialogTitle className='mt-1 text-3xl font-extrabold text-white'>
            {t('First top-up +{{percent}}% credit', { percent })}
          </DialogTitle>
          <DialogDescription className='mt-2 text-sm text-white/90'>
            {maxUSD > 0
              ? t('Up to {{max}} extra on your first top-up.', {
                  max: money(maxUSD),
                })
              : t('Extra credit on your first top-up, with no limit.')}
          </DialogDescription>
        </div>
        <div className='flex flex-col gap-4 px-6 pt-5 pb-6'>
          <div className='text-center'>
            <p className='text-muted-foreground text-xs'>
              {t('Offer ends in')}
            </p>
            <p
              className='text-destructive font-mono text-4xl font-bold tabular-nums'
              aria-live='off'
            >
              {formatCountdown(props.offer.ends_at - now)}
            </p>
          </div>
          <p className='bg-success/10 text-success rounded-lg px-3 py-2 text-center text-sm font-medium'>
            {t('Pay {{paid}}, get {{credited}} of credit', {
              paid: money(examplePaid),
              credited: money(examplePaid + exampleBonus),
            })}
          </p>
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
