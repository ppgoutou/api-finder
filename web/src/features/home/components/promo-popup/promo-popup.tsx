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
import { useRouterState } from '@tanstack/react-router'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'

import { useAffiliateProgram } from '@/features/affiliate/api'
import { useMembership } from '@/features/membership'
import { useVideoCards } from '@/features/video-cards/hooks/use-video-cards'
import { useStatus } from '@/hooks/use-status'

import { usePromoPopup } from '../../hooks/use-promo-popup'
import {
  dismissPromoPopupForDay,
  isPromoPopupPage,
  isPromoPopupSuppressed,
  PROMO_POPUP_DELAY_MS,
  recordPromoPopupView,
  toPromoDay,
} from '../../lib/promo-popup'

const PromoDialog = lazy(() =>
  import('./promo-dialog').then((module) => ({ default: module.PromoDialog }))
)

/**
 * Opens the promotion popup on the first page of a visit, whichever page the
 * visitor lands on, up to the daily limit of this browser, once they have
 * spent a few seconds on it or scrolled past the first screen. Sign-in and
 * other mid-task pages wait for the next page.
 */
export function PromoPopup() {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })
  const popup = usePromoPopup()
  const { data: membership, isPending: membershipPending } = useMembership()
  // VIP cards invite standard members only; wait for the tier before deciding.
  const showVipCards = membership?.enabled === true && !membership.is_vip
  // Referral cards show only while the referral program pays a rebate.
  const hasAffiliateCard = popup.cards.some((card) => card.kind === 'affiliate')
  const { data: program, isPending: programPending } =
    useAffiliateProgram(hasAffiliateCard)
  const showAffiliateCards = (program?.rebate_percent ?? 0) > 0
  // Video card cards show only to who can buy cards, with models and packs on
  // offer; an account that keeps paying from the balance never sees one.
  const hasVideoCardsCard = popup.cards.some(
    (card) => card.kind === 'video_cards'
  )
  const videoCards = useVideoCards()
  const statusLoading = useStatus().loading
  const showVideoCardsCards =
    videoCards.open && videoCards.pool.length > 0 && videoCards.packs.length > 0
  const cards = popup.cards.filter((card) => {
    if (card.kind === 'vip') return showVipCards
    if (card.kind === 'affiliate') return showAffiliateCards
    if (card.kind === 'video_cards') return showVideoCardsCards
    return true
  })
  const waitForTier =
    membershipPending && popup.cards.some((card) => card.kind === 'vip')
  const waitForProgram = hasAffiliateCard && programPending
  // Whether cards are open to a visitor comes with the site status.
  const waitForVideoCards =
    hasVideoCardsCard && (statusLoading || videoCards.loading)
  const hasCards =
    cards.length > 0 && !waitForTier && !waitForProgram && !waitForVideoCards
  const onPopupPage = isPromoPopupPage(pathname)
  const decided = useRef(false)
  const [due, setDue] = useState(false)
  const [shown, setShown] = useState(false)
  const [closed, setClosed] = useState(false)

  // Decide once per visit, so a settings refetch can't reopen or recount it.
  useEffect(() => {
    if (decided.current || !hasCards || !onPopupPage) return
    decided.current = true
    if (isPromoPopupSuppressed(toPromoDay(new Date()), popup.dailyLimit)) return
    setDue(true)
  }, [hasCards, onPopupPage, popup.dailyLimit])

  // A due popup opens after the delay or a scroll past the first screen,
  // whichever comes first, and only then counts as a view.
  useEffect(() => {
    if (!due || shown) return
    const open = () => {
      recordPromoPopupView(toPromoDay(new Date()))
      setShown(true)
    }
    const onScroll = () => {
      if (window.scrollY > window.innerHeight) open()
    }
    const timer = window.setTimeout(open, PROMO_POPUP_DELAY_MS)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('scroll', onScroll)
    }
  }, [due, shown])

  if (!shown || !hasCards) return null

  return (
    <Suspense fallback={null}>
      <PromoDialog
        open={!closed}
        cards={cards}
        onClose={() => setClosed(true)}
        onDismissToday={() => dismissPromoPopupForDay(toPromoDay(new Date()))}
      />
    </Suspense>
  )
}
