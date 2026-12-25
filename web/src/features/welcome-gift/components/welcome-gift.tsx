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
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import { useEffect, useState } from 'react'

import { MEMBERSHIP_QUERY_KEY } from '@/features/membership/hooks/use-membership'
import { vipCelebrationKey } from '@/features/membership/lib/vip-celebration'
import { VIDEO_CARDS_QUERY_KEY } from '@/features/video-cards/api'
import { trackEvent } from '@/lib/analytics'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { handleServerError } from '@/lib/handle-server-error'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import { WELCOME_GIFT_QUERY_KEY, drawWelcomeGift, getWelcomeGift } from '../api'
import { useFirstVideoOffer } from '../hooks/use-first-video-offer'
import type { WelcomeGiftPrize } from '../types'
import { FirstVideoOffer } from './first-video-offer'
import { WelcomeGiftDialog } from './welcome-gift-dialog'

/** sessionStorage key: the user closed the gift box unopened this session. */
function dismissedKey(userId: number): string {
  return `welcome-gift-dismissed:${userId}`
}

/**
 * Offers a signed-in user their one welcome-gift draw. Closing the box
 * unopened hides it until the next browser session; the draw stays theirs.
 */
export function WelcomeGift() {
  const userId = useAuthStore((state) => state.auth.user?.id ?? 0)
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const firstVideo = useFirstVideoOffer()
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })
  const [open, setOpen] = useState(false)
  const status = useQuery({
    queryKey: [...WELCOME_GIFT_QUERY_KEY, userId],
    enabled: userId > 0,
    queryFn: async () => requireServerSuccess(await getWelcomeGift()).data,
    staleTime: 5 * 60_000,
    meta: { errorToast: false },
  })
  const eligible = status.data?.eligible === true

  useEffect(() => {
    if (!eligible || userId <= 0) return
    try {
      if (window.sessionStorage.getItem(dismissedKey(userId))) return
    } catch {
      // Without storage the box simply shows again next time.
    }
    trackEvent('welcome_gift_shown')
    setOpen(true)
  }, [eligible, userId])

  const draw = async (): Promise<WelcomeGiftPrize> => {
    try {
      const drawn = requireServerSuccess(await drawWelcomeGift()).data
      if (!drawn) throw new Error('empty welcome gift response')
      trackEvent('welcome_gift_drawn', { prize: drawn.kind })
      if (drawn.kind === 'vip') {
        // The VIP welcome speaks of top-ups; this VIP came from the gift.
        try {
          window.localStorage.setItem(
            vipCelebrationKey(userId),
            String(Date.now())
          )
        } catch {
          // Nothing to keep the welcome from showing; it is harmless.
        }
        void queryClient.invalidateQueries({ queryKey: MEMBERSHIP_QUERY_KEY })
        return { kind: 'vip', days: drawn.vip_days }
      }
      if (drawn.kind === 'none') return { kind: 'none' }
      if (drawn.kind === 'cards') {
        void queryClient.invalidateQueries({
          queryKey: VIDEO_CARDS_QUERY_KEY,
        })
        return {
          kind: 'cards',
          cards: drawn.cards ?? 0,
          validDays: drawn.cards_expires_at
            ? Math.round((drawn.cards_expires_at - drawn.created_at) / 86400)
            : undefined,
        }
      }
      void queryClient.invalidateQueries({ queryKey: ['wallet'] })
      return {
        kind: 'credit',
        amount: formatQuotaWithCurrency(drawn.quota),
        validDays: drawn.credit_expires_at
          ? Math.round((drawn.credit_expires_at - drawn.created_at) / 86400)
          : undefined,
      }
    } catch (error) {
      handleServerError(error)
      void queryClient.invalidateQueries({ queryKey: WELCOME_GIFT_QUERY_KEY })
      throw error
    }
  }

  const close = () => {
    setOpen(false)
    if (status.data?.eligible) {
      try {
        window.sessionStorage.setItem(dismissedKey(userId), '1')
      } catch {
        // The box shows again on the next page load; harmless.
      }
    }
    void queryClient.invalidateQueries({ queryKey: WELCOME_GIFT_QUERY_KEY })
  }

  if (userId <= 0) return null
  return (
    <>
      <WelcomeGiftDialog
        open={open}
        onDraw={draw}
        onClose={close}
        onUsePrize={(prize) => {
          close()
          if (prize.kind === 'cards') {
            // Cards pay for the card models, not for the sample first video.
            void navigate({ to: '/video-cards' })
            return
          }
          // The creation page shows the sample first video and its price.
          firstVideo.visit('gift_box')
        }}
      />
      {/* The creation page shows the offer above its composer instead. */}
      {!open && !pathname.startsWith('/video-studio') && <FirstVideoOffer />}
    </>
  )
}
