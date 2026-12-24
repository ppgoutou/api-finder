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
import { useId, type CSSProperties } from 'react'

import { getLobeIcon } from '@/lib/lobe-icon'

import type { ModelCardBrand } from '../lib/model-card-art'

/** A company's own logo printed in the card's foil instead of its colours. */
export function FoilMark(props: { brand: ModelCardBrand }) {
  const id = useId()
  return (
    <span
      aria-hidden
      className='foil-mark'
      style={
        {
          '--mark-size': props.brand.logoSize,
          fill: `url(#${id})`,
        } as CSSProperties
      }
    >
      <svg width='0' height='0' className='absolute'>
        {/* Across the 24 by 24 grid the logos are drawn on. */}
        <linearGradient
          id={id}
          gradientUnits='userSpaceOnUse'
          x1='0'
          y1='0'
          x2='24'
          y2='24'
        >
          <stop offset='0.08' stopColor='#8fc0ff' />
          <stop offset='0.38' stopColor='#c4b5fd' />
          <stop offset='0.62' stopColor='#f5c2fd' />
          <stop offset='0.92' stopColor='#8df0fb' />
        </linearGradient>
      </svg>
      {/* The plain icon name selects the one-colour drawing. */}
      {getLobeIcon(props.brand.logo.split('.')[0], 24)}
    </span>
  )
}
