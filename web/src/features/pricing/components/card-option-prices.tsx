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
import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

import { RollingPrice } from './rolling-price'

// VIP prices take the VIP violet, matching the VIP badge elsewhere.
export const VIP_PRICE_TEXT_CLASS = 'text-vip'

interface CardOptionPricesProps {
  /** Accessible name of the list of options. */
  label: string
  /** What one price buys, such as "/s from". */
  unit: string
  /** One row per option; a single row without a label is the only price. */
  rows: { key: string; label?: string; price: string }[]
  /** The row shown as the headline; the list below leaves it out. */
  lowestIndex: number
  showVip: boolean
  /** Beside the headline, at the right: the VIP saving or the VIP price. */
  saving: ReactNode
}

/**
 * A card's headline price and, below it, the price of every other option.
 * The headline already names the cheapest option, so the list does not
 * repeat it.
 */
export function CardOptionPrices(props: CardOptionPricesProps) {
  const lowest = props.rows[props.lowestIndex]
  const otherRows = props.rows.filter((_, index) => index !== props.lowestIndex)
  return (
    <>
      <p className='col-span-full flex min-w-0 items-end gap-x-2'>
        <span className='flex min-w-0 flex-wrap items-end gap-x-2'>
          <RollingPrice
            value={lowest.price}
            className={cn(
              'font-price text-price tabular-nums',
              props.showVip && VIP_PRICE_TEXT_CLASS
            )}
          />
          <span className='text-muted-foreground pb-0.5 text-xs'>
            {props.unit}
            {lowest.label && ` · ${lowest.label}`}
          </span>
        </span>
        {props.saving}
      </p>
      {lowest.label && otherRows.length > 0 && (
        <dl
          aria-label={props.label}
          className='col-span-full grid grid-cols-2 gap-1.5'
        >
          {otherRows.map((row) => (
            <div
              key={row.key}
              className='border-border bg-card flex min-w-0 items-baseline justify-between gap-1 rounded-lg border px-2 py-0.5'
            >
              <dt className='text-muted-foreground shrink-0 text-xs font-medium'>
                {row.label}
              </dt>
              <dd className='font-price truncate text-xs font-bold tabular-nums'>
                <RollingPrice value={row.price} />
              </dd>
            </div>
          ))}
        </dl>
      )}
    </>
  )
}
