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
import { ExternalLink } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { buttonVariants } from '@/components/ui/button'
import { toIntlLocale } from '@/i18n/languages'
import { cn } from '@/lib/utils'

import type { CodeShopItem } from '../types'

/**
 * Where a redemption code is bought: one link per product of the shop, or the
 * shop's home page while the admin has listed no products.
 */
export function CodeShopLinks(props: {
  items?: CodeShopItem[]
  shopUrl?: string
  className?: string
  /** How the single link to the shop's home page looks. */
  buttonVariant?: 'default' | 'outline'
  buttonClassName?: string
}) {
  const { t, i18n } = useTranslation()

  if (!props.items?.length) {
    if (!props.shopUrl) return null
    return (
      <a
        href={props.shopUrl}
        target='_blank'
        rel='noopener noreferrer'
        className={cn(
          buttonVariants({ variant: props.buttonVariant }),
          props.className,
          props.buttonClassName
        )}
      >
        {t('Buy redemption code')}
        <ExternalLink className='h-3.5 w-3.5' aria-hidden='true' />
      </a>
    )
  }

  // The shop charges yuan whatever currency the wallet is shown in.
  const yuan = new Intl.NumberFormat(
    toIntlLocale(i18n.resolvedLanguage || i18n.language),
    {
      style: 'currency',
      currency: 'CNY',
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }
  )
  return (
    <div className={cn('@container flex flex-col gap-2', props.className)}>
      <ul className='grid grid-cols-2 gap-2 @2xl:grid-cols-4'>
        {props.items.map((item) => (
          <li key={`${item.cards}-${item.price_cny}-${item.url}`}>
            <a
              href={item.url}
              target='_blank'
              rel='noopener noreferrer'
              className='bg-card hover:border-brand focus-visible:ring-ring rounded-control flex h-full min-h-14 items-center justify-between gap-2 border px-4 py-2.5 transition-colors outline-none focus-visible:ring-2'
            >
              <span className='flex min-w-0 flex-col'>
                {item.cards > 0 && (
                  <span className='text-sm font-semibold tabular-nums'>
                    {t('{{count}} cards', { count: item.cards })}
                  </span>
                )}
                <span
                  className={cn(
                    'tabular-nums',
                    item.cards > 0
                      ? 'text-muted-foreground text-body-sm'
                      : 'text-base font-semibold'
                  )}
                >
                  {yuan.format(item.price_cny)}
                </span>
              </span>
              <ExternalLink
                className='text-muted-foreground size-3.5 shrink-0'
                aria-hidden='true'
              />
            </a>
          </li>
        ))}
      </ul>
      <p className='text-muted-foreground text-body-sm'>
        {t('Opens the shop in a new tab, where a payment fee may be added.')}
      </p>
    </div>
  )
}
