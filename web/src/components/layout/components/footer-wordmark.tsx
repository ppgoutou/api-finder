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
import type { PointerEvent } from 'react'

function trackWordmarkLight(event: PointerEvent<HTMLElement>) {
  const rect = event.currentTarget.getBoundingClientRect()
  event.currentTarget.style.setProperty(
    '--spot-x',
    `${event.clientX - rect.left}px`
  )
  event.currentTarget.style.setProperty(
    '--spot-y',
    `${event.clientY - rect.top}px`
  )
}

/**
 * The site name set across the full footer width, faint at rest and lit in
 * brand colours where the pointer is (styles in index.css). Decorative: the
 * name is already in the footer as text.
 */
export function SiteFooterWordmark(props: { name: string }) {
  return (
    <div
      aria-hidden='true'
      data-testid='footer-wordmark'
      onPointerMove={trackWordmarkLight}
      className='footer-wordmark-group relative mt-14 overflow-hidden select-none md:mt-20'
    >
      <p className='footer-wordmark font-display text-center text-[clamp(3rem,15vw,11rem)] leading-[0.85] font-bold tracking-[-0.05em] whitespace-nowrap'>
        {props.name}
      </p>
      <p className='footer-wordmark-light font-display absolute inset-0 text-center text-[clamp(3rem,15vw,11rem)] leading-[0.85] font-bold tracking-[-0.05em] whitespace-nowrap'>
        {props.name}
      </p>
    </div>
  )
}
