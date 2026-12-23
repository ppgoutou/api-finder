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
import { Link } from '@tanstack/react-router'
import { Check, ChevronRight, Wallet } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import { useVideoCards } from '../hooks/use-video-cards'
import { poolCardRange, type ModelProduct } from '../lib/products'
import { CardGlyph } from './card-glyph'

interface ProductSwitchProps {
  value: ModelProduct
  /** Changes the product in place; without it each tile links to its page. */
  onChange?: (product: ModelProduct) => void
  className?: string
}

/**
 * The two products side by side, each saying what pays for it, with the one
 * on screen marked. Renders nothing for an account outside the card pool,
 * which has only the standard models.
 */
export function ProductSwitch(props: ProductSwitchProps) {
  const { t } = useTranslation()
  const cards = useVideoCards()
  if (!cards.open) return null

  const range = poolCardRange(cards.pool)
  const tiles: {
    product: ModelProduct
    href: '/pricing' | '/video-cards'
    icon: ReactNode
    title: string
    note: string
  }[] = [
    {
      product: 'standard',
      href: '/pricing',
      icon: (
        <span className='bg-brand-soft text-primary rounded-control dark:bg-primary/20 hidden size-11 shrink-0 items-center justify-center sm:inline-flex'>
          <Wallet className='size-5' aria-hidden />
        </span>
      ),
      title: t('Standard models'),
      note: t('Paid from your balance, by usage'),
    },
    {
      product: 'cards',
      href: '/video-cards',
      icon: (
        <span className='hidden shrink-0 sm:inline-flex'>
          <CardGlyph className='h-8 w-12' />
        </span>
      ),
      title: t('Fun video cards'),
      note: range
        ? t('Paid with video cards, from {{count}} per video', {
            count: range.min,
          })
        : t('Paid with video cards'),
    },
  ]

  return (
    <div
      role='group'
      aria-label={t('Choose a product')}
      className={cn('grid w-full grid-cols-2 gap-2.5 sm:gap-4', props.className)}
    >
      {tiles.map((tile) => {
        const active = tile.product === props.value
        const content = (
          <>
            {tile.icon}
            <span className='flex min-w-0 flex-1 flex-col'>
              <span className='text-body-lg sm:text-heading-3 font-semibold'>
                {tile.title}
              </span>
              <span className='product-tile-note text-caption sm:text-body-sm'>
                {tile.note}
              </span>
            </span>
            {active ? (
              <span className='product-tile-check' aria-hidden>
                <Check className='size-3.5' />
              </span>
            ) : (
              <ChevronRight
                className='size-4 shrink-0 opacity-70 max-sm:hidden'
                aria-hidden
              />
            )}
          </>
        )
        if (!props.onChange) {
          return (
            <Link
              key={tile.product}
              to={tile.href}
              className='product-tile focus-visible:ring-ring/50 outline-none focus-visible:ring-3'
              data-product={tile.product}
              data-active={active}
              aria-current={active ? 'page' : undefined}
            >
              {content}
            </Link>
          )
        }
        return (
          <Button
            key={tile.product}
            variant='plain'
            size='inline'
            className='product-tile'
            data-product={tile.product}
            data-active={active}
            aria-pressed={active}
            onClick={() => {
              if (!active) props.onChange?.(tile.product)
            }}
          >
            {content}
          </Button>
        )
      })}
    </div>
  )
}
