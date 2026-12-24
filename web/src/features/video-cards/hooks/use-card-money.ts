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
import { useMemo } from 'react'

import { usePricingPreferencesStore } from '@/stores/pricing-preferences-store'

/** Writes amounts in the currency the administrator picked for video cards. */
export interface CardMoney {
  /** An amount held in dollars, such as a pack's price. */
  fromUsd: (usd: number) => string
  /** An amount held in yuan, such as a supply cost. */
  fromCny: (cny: number) => string
}

/**
 * Without an exchange rate nothing can be converted, so each amount is then
 * written in the currency it is held in.
 */
export function useCardMoney(cnyPerUsd: number): CardMoney {
  const currency = usePricingPreferencesStore((state) => state.cardCurrency)
  return useMemo(() => {
    const convertible = cnyPerUsd > 0
    return {
      fromUsd: (usd) =>
        currency === 'CNY' && convertible
          ? `¥${(usd * cnyPerUsd).toFixed(2)}`
          : `$${usd.toFixed(2)}`,
      fromCny: (cny) =>
        currency === 'USD' && convertible
          ? `$${(cny / cnyPerUsd).toFixed(2)}`
          : `¥${cny.toFixed(2)}`,
    }
  }, [currency, cnyPerUsd])
}
