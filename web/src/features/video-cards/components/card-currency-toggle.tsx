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
import { useTranslation } from 'react-i18next'

import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import {
  type CardCurrency,
  usePricingPreferencesStore,
} from '@/stores/pricing-preferences-store'

/**
 * Switches the money of video cards between dollars and yuan. The choice is
 * kept and shared by every page that shows it; no price changes with it.
 */
export function CardCurrencyToggle(props: { cnyPerUsd: number }) {
  const { t } = useTranslation()
  const currency = usePricingPreferencesStore((state) => state.cardCurrency)
  const setCurrency = usePricingPreferencesStore(
    (state) => state.setCardCurrency
  )
  if (!(props.cnyPerUsd > 0)) return null

  const items: Array<{ value: CardCurrency; label: string }> = [
    { value: 'USD', label: t('Dollars ($)') },
    { value: 'CNY', label: t('Yuan (¥)') },
  ]
  return (
    <div className='flex items-center gap-3'>
      <span className='text-muted-foreground text-xs tabular-nums'>
        {`$1 = ¥${props.cnyPerUsd}`}
      </span>
      <ToggleGroup
        variant='outline'
        size='sm'
        aria-label={t('Show amounts in')}
        value={[currency]}
        onValueChange={(value) => {
          const next = value.find((item) => item !== currency)
          if (next) setCurrency(next as CardCurrency)
        }}
      >
        {items.map((item) => (
          <ToggleGroupItem key={item.value} value={item.value}>
            {item.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )
}
