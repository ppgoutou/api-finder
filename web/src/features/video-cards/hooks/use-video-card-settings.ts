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
import { useCallback, useMemo } from 'react'

import { requireServerSuccess } from '@/lib/server-error-message'

import {
  getVideoCardSettings,
  updateVideoCardPool,
  VIDEO_CARD_COSTS_QUERY_KEY,
  VIDEO_CARD_SETTINGS_QUERY_KEY,
  VIDEO_CARDS_QUERY_KEY,
  type VideoCardPoolItem,
  type VideoCardSettings,
} from '../api'
import { cardSales, type CardPrices } from '../lib/card-pool'

/** The video card settings; only super administrators may read them. */
export function useVideoCardSettings(enabled: boolean) {
  return useQuery({
    queryKey: VIDEO_CARD_SETTINGS_QUERY_KEY,
    enabled,
    queryFn: async () =>
      requireServerSuccess(await getVideoCardSettings()).data ?? null,
  })
}

/** What cards are sold for with the packs saved now. */
export function useCardPrices(
  settings: VideoCardSettings | null | undefined
): CardPrices {
  return useMemo(
    () => ({
      sales: cardSales(settings?.packs ?? []),
      cnyPerUsd: settings?.cny_per_usd ?? 0,
    }),
    [settings]
  )
}

/** Loads everything that shows cards again after a change to them. */
export function useRefreshVideoCards(): () => void {
  const queryClient = useQueryClient()
  return useCallback(() => {
    for (const queryKey of [
      VIDEO_CARD_SETTINGS_QUERY_KEY,
      VIDEO_CARDS_QUERY_KEY,
      VIDEO_CARD_COSTS_QUERY_KEY,
      // The model list is split by what pays, and its counts with it.
      ['models'],
    ]) {
      void queryClient.invalidateQueries({ queryKey })
    }
  }, [queryClient])
}

/**
 * Saves the models paid with cards. The change is applied to the list the
 * server holds now, so it never undoes one made on another page.
 */
export async function saveVideoCardPool(
  change: (pool: VideoCardPoolItem[]) => VideoCardPoolItem[]
): Promise<void> {
  const current = requireServerSuccess(await getVideoCardSettings()).data
  if (!current) throw new Error('No video card settings')
  requireServerSuccess(await updateVideoCardPool(change(current.pool)))
}
