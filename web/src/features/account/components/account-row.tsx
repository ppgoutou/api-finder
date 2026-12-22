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

import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from '@/components/ui/item'

interface AccountRowProps {
  title: ReactNode
  /** The current value or state, or what the setting does. */
  description?: ReactNode
  /** Set when the control on the right needs the title as its label. */
  htmlFor?: string
  children?: ReactNode
}

/** One line of the account page: what it is, its current state, one action. */
export function AccountRow(props: AccountRowProps) {
  return (
    <Item className='border-border rounded-none border-0 border-b px-0 py-3.5 last:border-b-0'>
      <ItemContent className='min-w-48'>
        <ItemTitle>
          {props.htmlFor ? (
            <label htmlFor={props.htmlFor}>{props.title}</label>
          ) : (
            props.title
          )}
        </ItemTitle>
        {props.description != null && (
          <ItemDescription className='break-words'>
            {props.description}
          </ItemDescription>
        )}
      </ItemContent>
      {props.children != null && (
        <ItemActions className='flex-wrap'>{props.children}</ItemActions>
      )}
    </Item>
  )
}
