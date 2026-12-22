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

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'

import type { CardSpecTag } from '../lib/card-specs'

const TAG_CLASS =
  'inline-flex h-6 max-w-full min-w-0 items-center gap-1 rounded-full px-2 text-xs font-medium'

const TONE_CLASSES: Record<CardSpecTag['tone'], string> = {
  neutral: 'bg-muted text-foreground/80',
  mode: 'bg-brand-soft text-brand-hover dark:text-brand-on-dark',
  charge:
    'bg-warning/10 text-warning ring-warning/30 ring-1 ring-inset hover:bg-warning/15',
}

/**
 * A model card's facts as a row of tags that wraps. A tag for an input that
 * costs extra carries a "!" and opens what it costs, on hover or on click
 * (touch screens have no hover).
 *
 * The list always keeps the height of two rows of tags (2 × 24px + 6px gap),
 * so the price and the data under it line up across the cards of a row.
 */
export function CardSpecTags(props: { tags: CardSpecTag[] }) {
  const { t } = useTranslation()
  return (
    <ul
      aria-label={t('Model specs')}
      className='flex min-h-13.5 flex-wrap content-start gap-1.5'
    >
      {props.tags.map((tag) => (
        <li key={tag.key} className='flex min-w-0'>
          {tag.tip ? (
            <Popover>
              <PopoverTrigger
                openOnHover
                delay={100}
                className={cn(
                  TAG_CLASS,
                  TONE_CLASSES.charge,
                  'cursor-help transition-colors'
                )}
              >
                <span className='truncate'>{tag.label}</span>
                <span
                  aria-hidden='true'
                  className='bg-warning text-warning-foreground text-micro flex size-3.5 shrink-0 items-center justify-center rounded-full leading-none font-bold'
                >
                  !
                </span>
                <span className='sr-only'>{t('Costs extra')}</span>
              </PopoverTrigger>
              <PopoverContent
                side='top'
                align='start'
                className='w-64 text-xs leading-5'
              >
                {tag.tip}
              </PopoverContent>
            </Popover>
          ) : (
            <span
              title={tag.title}
              className={cn(TAG_CLASS, TONE_CLASSES[tag.tone])}
            >
              <span className='truncate'>{tag.label}</span>
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}
