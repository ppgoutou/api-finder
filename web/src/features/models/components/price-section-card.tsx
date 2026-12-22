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

import { TitledCard } from '@/components/ui/titled-card'
import { cn } from '@/lib/utils'

/**
 * One block of an open price row. The selling price has a blue title bar and
 * the supplier lines a grey one, so the two read as separate levels.
 */
export function PriceSectionCard(props: {
  title: string
  tone: 'price' | 'lines'
  /** Controls beside the title. */
  toolbar?: ReactNode
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <TitledCard
      disableHoverEffect
      title={
        <div className='flex flex-wrap items-center gap-2'>
          <h4 className='mr-2'>{props.title}</h4>
          {props.toolbar}
        </div>
      }
      action={props.action}
      headerClassName={cn(
        'px-4 py-2 !pb-2 sm:px-4 sm:py-2 sm:!pb-2',
        props.tone === 'price' ? 'bg-brand/10' : 'bg-foreground/8'
      )}
      titleClassName='text-sm font-semibold tracking-normal sm:text-sm'
      contentClassName='p-0 sm:p-0'
    >
      {props.children}
    </TitledCard>
  )
}
