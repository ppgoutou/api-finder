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
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { getLobeIcon } from '@/lib/lobe-icon'
import { cn } from '@/lib/utils'

import type { CategoryNavItem } from '../lib/categories'

type PricingCategoryNavProps = {
  items: CategoryNavItem[]
  activeCategory: string
  onSelect: (categoryId: string) => void
  className?: string
}

/**
 * The series jump bar for screens without the sidebar: one row of chips that
 * scrolls sideways and stays under the site header.
 */
export function PricingCategoryNav(props: PricingCategoryNavProps) {
  const { t } = useTranslation()
  const listRef = useRef<HTMLUListElement>(null)

  // Keep the marked chip in sight as the page scrolls through the series.
  useEffect(() => {
    const list = listRef.current
    const chip = list?.querySelector<HTMLElement>('[aria-current]')
    if (!list || !chip) return
    const left = chip.offsetLeft - list.offsetLeft
    const right = left + chip.offsetWidth
    if (left < list.scrollLeft || right > list.scrollLeft + list.clientWidth) {
      list.scrollTo({ left: Math.max(0, left - 16), behavior: 'smooth' })
    }
  }, [props.activeCategory])

  if (props.items.length === 0) return null

  return (
    <nav
      aria-label={t('Series')}
      className={cn(
        'bg-background/90 sticky top-16 z-20 -mx-3 border-b px-3 py-2 backdrop-blur sm:-mx-6 sm:px-6',
        props.className
      )}
    >
      <ul ref={listRef} className='no-scrollbar flex gap-2 overflow-x-auto'>
        {props.items.map((item) => {
          const active = props.activeCategory === item.id
          return (
            <li key={item.id} className='shrink-0'>
              <Button
                type='button'
                variant={active ? 'default' : 'outline'}
                size='sm'
                onClick={() => props.onSelect(item.id)}
                aria-current={active ? 'location' : undefined}
                className='rounded-full'
              >
                {item.icon && (
                  <span aria-hidden='true' className='flex shrink-0'>
                    {getLobeIcon(item.icon, 14)}
                  </span>
                )}
                {item.label}
                <span className='text-caption tabular-nums opacity-70'>
                  {item.count}
                </span>
              </Button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
