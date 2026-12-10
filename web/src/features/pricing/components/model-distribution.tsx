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
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import {
  UNCATEGORIZED_CATEGORY,
  type PricingCategorySection,
} from '../lib/categories'

type ModelDistributionProps = {
  /** Sections built from every enabled model, not the filtered list. */
  sections: PricingCategorySection[]
  /** The search text; the chip whose name it equals shows as pressed. */
  search: string
  /** A series chip was clicked: put its name in the search box. */
  onSelect: (section: PricingCategorySection) => void
  className?: string
}

/**
 * Hero line naming every category that holds an enabled model. Clicking a
 * series fills the search with its name; clicking it again clears it.
 */
export function ModelDistribution(props: ModelDistributionProps) {
  const { t } = useTranslation()
  if (props.sections.length === 0) return null

  return (
    <ul
      aria-label={t('Model distribution')}
      className={cn('flex flex-wrap gap-2', props.className)}
    >
      {props.sections.map((section) => {
        if (section.id === UNCATEGORIZED_CATEGORY) {
          return (
            <li key={section.id}>
              <Badge
                variant='outline'
                className='bg-card text-body-sm h-7 px-3 font-medium'
              >
                {t('Other models')}
              </Badge>
            </li>
          )
        }
        const pressed =
          props.search.trim().toLowerCase() === section.name.toLowerCase()
        return (
          <li key={section.id}>
            <Button
              type='button'
              variant={pressed ? 'default' : 'outline'}
              size='sm'
              aria-pressed={pressed}
              onClick={() => props.onSelect(section)}
              className={cn(
                'text-body-sm h-7 rounded-full px-3 font-medium',
                !pressed && 'bg-card'
              )}
            >
              {section.name}
            </Button>
          </li>
        )
      })}
    </ul>
  )
}
