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
import { ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

interface ChoiceMenuProps<T extends string> {
  /** Menu heading and accessible name of the trigger. */
  label: string
  value: T
  options: {
    value: T
    label: string
    icon?: ReactNode
    /** Text at the end of the row, such as what the option costs. */
    detail?: string
  }[]
  /** Text on the trigger, when the picked option's label is too long for it. */
  triggerText?: string
  /** Marks the trigger as a menu, where it stands alone. */
  chevron?: boolean
  onChange: (value: T) => void
}

/** Compact toolbar button that picks one value from a short list. */
export function ChoiceMenu<T extends string>(props: ChoiceMenuProps<T>) {
  const selected = props.options.find((option) => option.value === props.value)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type='button'
            variant='secondary'
            size='lg'
            aria-label={`${props.label}: ${selected?.label ?? props.value}`}
            className='text-foreground text-body-sm h-9 max-w-full px-3'
          />
        }
      >
        {selected?.icon}
        <span className='max-w-48 truncate'>
          {props.triggerText ?? selected?.label ?? props.value}
        </span>
        {props.chevron && (
          <ChevronDown className='size-4 opacity-60' aria-hidden />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align='start'
        className='w-auto max-w-[calc(100vw-1.5rem)] min-w-48'
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel>{props.label}</DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuRadioGroup
          value={props.value}
          onValueChange={(value) => props.onChange(value as T)}
        >
          {props.options.map((option) => (
            <DropdownMenuRadioItem
              key={option.value}
              value={option.value}
              className='whitespace-nowrap'
            >
              {option.icon}
              <span>{option.label}</span>
              {option.detail && (
                <span className='text-muted-foreground ml-auto pl-6 text-xs tabular-nums'>
                  {option.detail}
                </span>
              )}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
