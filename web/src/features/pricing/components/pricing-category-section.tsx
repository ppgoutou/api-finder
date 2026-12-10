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
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'

import { SECTION_PREVIEW_COUNT } from '../constants'
import {
  categorySectionId,
  UNCATEGORIZED_CATEGORY,
  type PricingCategorySection,
} from '../lib/categories'
import type { PricingModel } from '../types'
import { CategoryComparison } from './category-comparison'

type PricingCategorySectionViewProps = {
  section: PricingCategorySection
  /** Lists every model at once, as on the image tab or while a search runs. */
  showAll: boolean
  renderModels: (models: PricingModel[]) => ReactNode
}

/**
 * One category of the model list: heading, description and models. A long
 * category shows its first models until the visitor opens it.
 */
export function PricingCategorySectionView(
  props: PricingCategorySectionViewProps
) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const section = props.section
  const name =
    section.id === UNCATEGORIZED_CATEGORY ? t('Other models') : section.name
  const collapsible =
    !props.showAll && section.models.length > SECTION_PREVIEW_COUNT
  const shownModels =
    collapsible && !expanded
      ? section.models.slice(0, SECTION_PREVIEW_COUNT)
      : section.models

  return (
    <section
      id={categorySectionId(section.id)}
      aria-labelledby={`pricing-category-${section.id}`}
      className='scroll-mt-32 space-y-3 xl:scroll-mt-24'
    >
      <div className='flex flex-wrap items-baseline gap-x-3 gap-y-1 px-1'>
        <h2
          id={`pricing-category-${section.id}`}
          className='text-foreground text-lg font-semibold'
        >
          {name}
        </h2>
        <span className='text-muted-foreground text-xs'>
          {t('{{count}} models', { count: section.models.length })}
        </span>
        {(section.description || section.comparison) && (
          <div className='text-muted-foreground flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-sm'>
            {section.description && <p>{section.description}</p>}
            {section.comparison && (
              <CategoryComparison
                categoryName={name}
                comparison={section.comparison}
              />
            )}
          </div>
        )}
      </div>
      {props.renderModels(shownModels)}
      {collapsible && (
        <div className='flex justify-center'>
          <Button
            type='button'
            variant='outline'
            size='lg'
            aria-expanded={expanded}
            onClick={() => setExpanded((open) => !open)}
          >
            {expanded
              ? t('Show less')
              : t('Show all {{count}}', { count: section.models.length })}
          </Button>
        </div>
      )}
    </section>
  )
}
