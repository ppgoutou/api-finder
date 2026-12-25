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
import { cn } from '@/lib/utils'

import { formatYuan } from '../lib/format'
import type { CodeShopItem } from '../types'

/** One ticket per product of the shop; a click opens that product. */
function CodeShopTickets(props: { items: CodeShopItem[]; className?: string }) {
  const { t } = useTranslation()
  return (
    <div className={cn('@container', props.className)}>
      <ul className='grid grid-cols-2 gap-2.5 @2xl:grid-cols-4 @2xl:gap-3.5'>
        {props.items.map((item) => {
          const price = formatYuan(item.price_cny)
          return (
            <li key={`${item.cards}-${item.price_cny}-${item.url}`}>
              <a
                href={item.url}
                target='_blank'
                rel='noopener noreferrer'
                className='shop-ticket group rounded-card focus-visible:outline-ring flex h-full min-h-16 transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none @2xl:min-h-18'
              >
                <span className='shop-ticket-body bg-card flex min-w-0 flex-1 flex-col justify-center py-2 pr-2 pl-3 @2xl:pl-4.5'>
                  <span className='text-xl font-bold tabular-nums @2xl:text-2xl'>
                    {item.cards > 0
                      ? t('{{count}} cards', { count: item.cards })
                      : price}
                  </span>
                  <span className='text-muted-foreground text-body-sm'>
                    {item.cards > 0 ? price : t('Balance code')}
                  </span>
                </span>
                <span className='shop-ticket-stub text-brand-hover dark:text-brand-on-dark group-hover:bg-brand flex max-w-18 min-w-15 shrink-0 flex-wrap content-center items-center justify-center gap-1 px-1.5 text-sm font-semibold transition-colors group-hover:text-white motion-reduce:transition-none @2xl:max-w-none @2xl:min-w-22 @2xl:gap-1.5 @2xl:px-3'>
                  {t('Buy')}
                  <ExternalLink className='size-3.5' aria-hidden='true' />
                </span>
              </a>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/**
 * Where a redemption code is bought: one ticket per product of the shop, or
 * the shop's home page while the admin has listed no products.
 */
export function CodeShopLinks(props: {
  items?: CodeShopItem[]
  shopUrl?: string
  className?: string
  /** How the single link to the shop's home page looks. */
  buttonVariant?: 'default' | 'outline'
  buttonClassName?: string
}) {
  const { t } = useTranslation()

  if (props.items?.length) {
    return <CodeShopTickets items={props.items} className={props.className} />
  }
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
