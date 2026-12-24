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
import { useState } from 'react'

import { useCanEditModelPricing } from '@/features/model-pricing/api'
import type { VideoCardPoolItem } from '@/features/video-cards/api'
import { useVideoCardSettings } from '@/features/video-cards/hooks/use-video-card-settings'

import type { OnboardingModel, UpstreamModelPrice } from '../types'

/** How a model priced per video is sold: from the balance or for video cards. */
export type OnboardingProduct = {
  /** Whether there is a choice to make: other models are always standard. */
  applies: boolean
  choice?: 'standard' | 'cards'
  chooseStandard: (standard: boolean) => void
  /** The model's place among those paid with cards. */
  joined?: VideoCardPoolItem
  openToAll: boolean
  /** A model on sale already is moved in the list of video card models. */
  serving: boolean
  loading: boolean
  /** The dialog that sets its cards per video is open. */
  settingCards: boolean
  setSettingCards: (open: boolean) => void
}

export function useOnboardingProduct(
  item: OnboardingModel,
  upstreamPrice: UpstreamModelPrice | undefined
): OnboardingProduct {
  const [standard, setStandard] = useState(false)
  const [settingCards, setSettingCards] = useState(false)
  const query = useVideoCardSettings(useCanEditModelPricing())
  const joined = query.data?.pool.find(
    (candidate) => candidate.model === item.model_name
  )
  const serving = item.channels.length > 0
  let choice: OnboardingProduct['choice']
  if (joined) choice = 'cards'
  else if (standard) choice = 'standard'
  return {
    applies:
      joined !== undefined || (!serving && upstreamPrice?.per_video === true),
    choice,
    chooseStandard: setStandard,
    joined,
    openToAll: query.data?.open_to_all === true,
    serving,
    loading: query.isPending,
    settingCards,
    setSettingCards,
  }
}
