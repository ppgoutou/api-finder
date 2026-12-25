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
import { cn } from '@/lib/utils'

/**
 * The video card drawn small, standing for the product beside its name. The
 * bright one is for the smallest sizes, where the dark card face with its thin
 * edge reads as a black blot.
 */
export function CardGlyph(props: { className?: string; bright?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        props.bright ? 'card-glyph card-glyph-bright' : 'card-glyph holo-edge',
        props.className
      )}
    >
      <svg viewBox='0 0 10 10' fill='currentColor'>
        <path d='M3 1.8v6.4a.5.5 0 0 0 .77.42l5-3.2a.5.5 0 0 0 0-.84l-5-3.2A.5.5 0 0 0 3 1.8Z' />
      </svg>
    </span>
  )
}
