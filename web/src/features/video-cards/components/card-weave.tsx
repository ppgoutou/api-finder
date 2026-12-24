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
import { useId } from 'react'

/** Fine lines like those woven into a banknote, on a 560 by 353 drawing. */
const LINES = Array.from({ length: 13 }, (_, line) => {
  const points: string[] = []
  for (let x = -20; x <= 600; x += 14) {
    const spread = 0.35 + 0.65 * Math.sin((x + 90) / 210) ** 2
    const wave = 46 * Math.sin(x / 118 + line * 0.055)
    points.push(`${x} ${(176 + (line - 6) * 15 * spread + wave).toFixed(1)}`)
  }
  return `M${points.join('L')}`
}).join('')

/** The woven lines of a card's material, as a part of its drawing. */
export function CardWeave(props: { plain?: boolean }) {
  const id = useId()
  return (
    <>
      <linearGradient
        id={id}
        gradientUnits='userSpaceOnUse'
        x1='0'
        y1='0'
        x2='560'
        y2='0'
      >
        <stop stopColor='#8fc0ff' />
        <stop offset='0.35' stopColor='#c4b5fd' />
        <stop offset='0.65' stopColor='#f5c2fd' />
        <stop offset='1' stopColor='#8df0fb' />
      </linearGradient>
      <path
        className='card-weave'
        d={LINES}
        fill='none'
        stroke={props.plain ? '#ffffff' : `url(#${id})`}
        opacity='0.28'
      />
    </>
  )
}

/** The woven lines alone, across the whole card. */
export function CardWeaveLayer(props: { plain?: boolean }) {
  return (
    <svg
      className='pointer-events-none absolute inset-0 size-full'
      viewBox='0 0 560 353'
      preserveAspectRatio='xMidYMid slice'
      aria-hidden
    >
      <CardWeave plain={props.plain} />
    </svg>
  )
}
