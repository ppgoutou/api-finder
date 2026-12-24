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
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type PricingCurrencyPreference = 'USD' | 'site'

/** What administrators read the money of video cards in. */
export type CardCurrency = 'USD' | 'CNY'

/** Which prices model cards show when a model has a VIP price. */
export type PricingVipPriceView = 'vip' | 'standard'

/** The card a viewer switched prices on; other cards follow it in a ripple. */
export interface PricingVipSwitchOrigin {
  modelName: string
  /** Center of that card in viewport pixels at the moment of the switch. */
  x: number
  y: number
}

type PricingPreferences = {
  currency: PricingCurrencyPreference
  setCurrency: (currency: PricingCurrencyPreference) => void
  cardCurrency: CardCurrency
  setCardCurrency: (cardCurrency: CardCurrency) => void
  /** Null until the viewer switches; cards then follow their membership. */
  vipPriceView: PricingVipPriceView | null
  /** The card of the last switch; not kept across visits. */
  vipSwitchOrigin: PricingVipSwitchOrigin | null
  setVipPriceView: (
    view: PricingVipPriceView,
    origin?: PricingVipSwitchOrigin
  ) => void
}

export const usePricingPreferencesStore = create<PricingPreferences>()(
  persist(
    (set) => ({
      currency: 'USD',
      setCurrency: (currency) => set({ currency }),
      cardCurrency: 'USD',
      setCardCurrency: (cardCurrency) => set({ cardCurrency }),
      vipPriceView: null,
      vipSwitchOrigin: null,
      setVipPriceView: (vipPriceView, origin) =>
        set({ vipPriceView, vipSwitchOrigin: origin ?? null }),
    }),
    {
      name: 'model-pricing-preferences',
      partialize: (state) => ({
        currency: state.currency,
        cardCurrency: state.cardCurrency,
        vipPriceView: state.vipPriceView,
      }),
    }
  )
)
