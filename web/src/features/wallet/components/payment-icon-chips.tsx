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
import { getPaymentIcon } from '../lib/ui'

/**
 * The ways to pay as brand icons on white discs. Decoration only: the button
 * they sit on names them.
 */
export function PaymentIconChips(props: { methods: readonly string[] }) {
  return (
    <span className='flex shrink-0 items-center gap-1.5' aria-hidden='true'>
      {props.methods.map((method) => (
        <span
          key={method}
          className='ring-foreground/10 flex size-7.5 items-center justify-center rounded-full bg-white shadow-xs ring-1 transition-transform group-hover/button:scale-108 motion-reduce:transition-none [&_svg]:size-4.5'
        >
          {getPaymentIcon(method)}
        </span>
      ))}
    </span>
  )
}
