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
/** The title and one-line explanation above a password recovery form. */
export function AuthPageHeader(props: { title: string; description: string }) {
  return (
    <div className='space-y-2'>
      <h1 className='text-2xl font-semibold tracking-tight'>{props.title}</h1>
      <p className='text-muted-foreground text-sm break-words sm:text-base'>
        {props.description}
      </p>
    </div>
  )
}
