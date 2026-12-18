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

import { usePromoPopup } from '../../hooks/use-promo-popup'
import {
  dismissPromoPopupForDay,
  isPromoPopupPage,
  isPromoPopupSuppressed,
  recordPromoPopupView,
  toPromoDay,
} from '../../lib/promo-popup'

const PromoDialog = lazy(() =>
  import('./promo-dialog').then((module) => ({ default: module.PromoDialog }))
)

/**
 * Opens the promotion popup on the first page of a visit, whichever page the
 * visitor lands on, up to the daily limit of this browser. Sign-in and other
 * mid-task pages wait for the next page.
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
  const cards = popup.cards.filter((card) => {
    if (card.kind === 'vip') return showVipCards
    if (card.kind === 'affiliate') return showAffiliateCards
    return true
  })
  const waitForTier =
    membershipPending && popup.cards.some((card) => card.kind === 'vip')
  const waitForProgram = hasAffiliateCard && programPending
  const hasCards = cards.length > 0 && !waitForTier && !waitForProgram
  const onPopupPage = isPromoPopupPage(pathname)
  const decided = useRef(false)
  const [shown, setShown] = useState(false)
  const [closed, setClosed] = useState(false)

  // Decide once per visit, so a settings refetch can't reopen or recount it.
  useEffect(() => {
    if (decided.current || !hasCards || !onPopupPage) return
    decided.current = true
    const today = toPromoDay(new Date())
    if (isPromoPopupSuppressed(today, popup.dailyLimit)) return
    recordPromoPopupView(today)
    setShown(true)
  }, [hasCards, onPopupPage, popup.dailyLimit])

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
