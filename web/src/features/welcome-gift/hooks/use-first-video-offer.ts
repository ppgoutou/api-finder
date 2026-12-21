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
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { trackEvent } from '@/lib/analytics'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'
import { useStudioHandoff } from '@/stores/studio-handoff-store'

import { WELCOME_GIFT_QUERY_KEY, getWelcomeGift } from '../api'
import { firstVideoHandoff } from '../lib/first-video'

/** sessionStorage key: the first-video offer was used or closed this visit. */
function offerClosedKey(userId: number): string {
  return `first-video-offer-closed:${userId}`
}

function readClosed(userId: number): boolean {
  try {
    return window.sessionStorage.getItem(offerClosedKey(userId)) !== null
  } catch {
    return false
  }
}

/** Where a first video was offered, for analytics. */
export type FirstVideoPlacement = 'gift_box' | 'reminder' | 'studio'

/**
 * The sample first video offered to a user who has not been charged for
 * anything yet, gift or not. Using or closing the offer hides it
 * for the rest of the visit; it comes back on the next one.
 */
export function useFirstVideoOffer() {
  const { i18n } = useTranslation()
  const userId = useAuthStore((state) => state.auth.user?.id ?? 0)
  const setHandoff = useStudioHandoff((state) => state.set)
  const navigate = useNavigate()
  // Read on every render, so closing it on one page hides it on the others.
  const [closedHere, setClosedHere] = useState(false)
  const closed = closedHere || readClosed(userId)
  const status = useQuery({
    queryKey: [...WELCOME_GIFT_QUERY_KEY, userId],
    enabled: userId > 0,
    queryFn: async () => requireServerSuccess(await getWelcomeGift()).data,
    staleTime: 5 * 60_000,
    meta: { errorToast: false },
  })

  const close = () => {
    setClosedHere(true)
    try {
      window.sessionStorage.setItem(offerClosedKey(userId), '1')
    } catch {
      // It shows again on the next page load; harmless.
    }
  }

  /** Fills the sample into the composer, to change before generating. */
  const edit = (placement: FirstVideoPlacement) => {
    close()
    trackEvent('first_video_edit', { placement })
    setHandoff(firstVideoHandoff(i18n.resolvedLanguage || i18n.language))
    void navigate({ to: '/video-studio', search: { kind: 'video' } })
  }

  /** Opens the creation page, where the offer shows its price and button. */
  const visit = (placement: FirstVideoPlacement) => {
    trackEvent('first_video_visit', { placement })
    void navigate({ to: '/video-studio', search: { kind: 'video' } })
  }

  return {
    pending: userId > 0 && !closed && status.data?.first_video_pending === true,
    edit,
    visit,
    close,
  }
}
