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
import { useTranslation } from 'react-i18next'

import { useAuthStore } from '@/stores/auth-store'

import { getPromoPopup } from '../api'
import {
  parsePromoPopup,
  selectPromoAnnouncements,
  selectPromoCards,
  toPromoDay,
} from '../lib/promo-popup'

export const PROMO_POPUP_QUERY_KEY = ['promo-popup'] as const

/**
 * Today's promotion cards and the announcement bar's messages in the
 * interface language; empty on failure.
 */
export function usePromoPopup() {
  const { i18n } = useTranslation()
  const language = i18n.resolvedLanguage || i18n.language
  const { data } = useQuery({
    queryKey: PROMO_POPUP_QUERY_KEY,
    queryFn: getPromoPopup,
    staleTime: 60 * 1000,
    meta: { errorToast: false },
  })
  // Partners buy at a negotiated price, so promotions are not for them.
  const partner = useAuthStore((state) => Boolean(state.auth.user?.partner))
  const settings = parsePromoPopup(data?.success && !partner ? data.data : '')
  return {
    dailyLimit: settings.dailyLimit,
    cards: selectPromoCards(settings, language, toPromoDay(new Date())),
    announcements: selectPromoAnnouncements(settings.announcement, language),
  }
}
