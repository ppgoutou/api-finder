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

import type { CodeShopItem } from '@/features/wallet/types'
import { useStatus } from '@/hooks/use-status'
import { useAuthStore } from '@/stores/auth-store'

import {
  getVideoCardOffer,
  getVideoCards,
  VIDEO_CARDS_QUERY_KEY,
  type VideoCardBatch,
  type VideoCardPack,
  type VideoCardPayMethod,
  type VideoCardPoolItem,
} from '../api'

export interface VideoCardsState {
  /**
   * Whether the account takes part in the video card pool, or a visitor who
   * is not signed in could. While the pool is in internal testing this is
   * false for everyone but testers, and nothing about cards is shown to them.
   */
  open: boolean
  /** The pool is not open to everyone yet. */
  testing: boolean
  loading: boolean
  /** Cards the user can spend on the site. */
  cards: number
  /** Cards that also pay for API requests. */
  apiCards: number
  batches: VideoCardBatch[]
  pool: VideoCardPoolItem[]
  packs: VideoCardPack[]
  payMethods: VideoCardPayMethod[]
  /** Unix seconds; 0 when the new-user cards are not for this user. */
  newUserEndsAt: number
  purchaseValidDays: number
  /** Where redemption codes are sold; empty when nowhere. */
  codeShopUrl: string
  codeShopItems: CodeShopItem[]
  codeEnabled: boolean
  refresh: () => void
}

const EMPTY_BATCHES: VideoCardBatch[] = []
const EMPTY_POOL: VideoCardPoolItem[] = []
const EMPTY_PACKS: VideoCardPack[] = []
const EMPTY_METHODS: VideoCardPayMethod[] = []
const EMPTY_SHOP_ITEMS: CodeShopItem[] = []

/**
 * The signed-in user's video cards, the pool and the packs on offer. A visitor
 * gets the pool and the packs once they are open to everyone.
 */
export function useVideoCards(): VideoCardsState {
  const userId = useAuthStore((state) => state.auth.user?.id ?? 0)
  const openToVisitors = useStatus().status?.video_cards_open === true
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: [...VIDEO_CARDS_QUERY_KEY, userId],
    enabled: userId > 0 || openToVisitors,
    queryFn: async () => {
      const response = await (userId > 0
        ? getVideoCards()
        : getVideoCardOffer())
      return response.success && response.data ? response.data : null
    },
    staleTime: 60_000,
    meta: { errorToast: false },
  })
  const data = query.data
  return {
    open: data?.open === true,
    testing: data?.testing !== false,
    loading: query.isLoading,
    cards: data?.cards ?? 0,
    apiCards: data?.api_cards ?? 0,
    batches: data?.batches ?? EMPTY_BATCHES,
    pool: data?.pool ?? EMPTY_POOL,
    packs: data?.packs ?? EMPTY_PACKS,
    payMethods: data?.pay_methods ?? EMPTY_METHODS,
    newUserEndsAt: data?.new_user_ends_at ?? 0,
    purchaseValidDays: data?.purchase_valid_days ?? 90,
    codeShopUrl: data?.code_shop_url ?? '',
    codeShopItems: data?.code_shop_items ?? EMPTY_SHOP_ITEMS,
    codeEnabled: data?.code_enabled === true,
    refresh: () => {
      void queryClient.invalidateQueries({ queryKey: VIDEO_CARDS_QUERY_KEY })
    },
  }
}
