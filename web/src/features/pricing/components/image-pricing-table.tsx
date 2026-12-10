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
  StaticDataTable,
  type StaticDataTableColumn,
} from '@/components/data-table'
import { GroupBadge } from '@/components/group-badge'
import { cn } from '@/lib/utils'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { formatTaskUsageUnitPrice } from '../lib/dynamic-price'
import { getConfiguredGroupRatio } from '../lib/model-helpers'
import { priceRatio } from '../lib/price-comparison'
import { taskEnumLabel, taskUsageUnitLabel } from '../lib/task-price-display'
import {
  IMAGE_COUNT_FIELD,
  IMAGE_PRICE_FRACTION_DIGITS,
  type ImagePricing,
} from '../lib/video-pricing'
import type { PricingModel } from '../types'
import { DiscountBadge, ResponsiveHeader } from './price-comparison-section'

type ImagePricingTableProps = {
  model: PricingModel
  pricing: ImagePricing
  /** Vendor's published price per image; its columns are hidden when absent. */
  officialPricing: ImagePricing | null
  /** The groups shown, each with its own table: the VIP group, or the standard groups. */
  groups: string[]
  groupRatio: Record<string, number>
  priceRate: number
  usdExchangeRate: number
  showRechargePrice: boolean
}

type ImagePricingRow = ImagePricing['rows'][number]

/** Equal-width, centered columns; a phone keeps them within the screen. */
const headClass =
  'h-auto px-1 py-2 text-center text-xs font-medium whitespace-normal sm:px-2'
const cellClass = 'px-1 py-2.5 text-center whitespace-normal sm:px-2'
const priceCellClass = 'font-mono text-xs tabular-nums sm:text-sm'

/**
 * The price of one image in each shown group beside the official price and
 * the discount, for each option such as resolution, laid out like the video
 * price comparison.
 */
export function ImagePricingTable(props: ImagePricingTableProps) {
  const { t, i18n } = useTranslation()
  // Prices follow the site currency; re-render when it changes.
  useSystemConfigStore((state) => state.config.currency)
  const siteName = useSystemConfigStore((state) => state.config.systemName)
  const schema = props.model.billing_usage_schema
  const optionField = props.pricing.optionField
  const unit = schema?.[IMAGE_COUNT_FIELD]
    ? taskUsageUnitLabel(schema[IMAGE_COUNT_FIELD], i18n.language, t('image'))
    : t('request')
  const groups = props.groups.length > 0 ? props.groups : ['default']
  const officialPrices = new Map(
    (props.officialPricing?.rows ?? []).map((row) => [
      row.option ?? '',
      row.price,
    ])
  )
  const formatPrice = (price: number, ratio: number) =>
    formatTaskUsageUnitPrice(price, {
      tokenUnit: 'M',
      showRechargePrice: props.showRechargePrice,
      priceRate: props.priceRate,
      usdExchangeRate: props.usdExchangeRate,
      groupRatioMultiplier: ratio,
      fractionDigits: IMAGE_PRICE_FRACTION_DIGITS,
    })

  function columns(ratio: number): StaticDataTableColumn<ImagePricingRow>[] {
    const list: StaticDataTableColumn<ImagePricingRow>[] = []
    if (optionField) {
      list.push({
        id: 'option',
        header: t('Resolution'),
        className: headClass,
        cellClassName: cn(cellClass, 'font-medium'),
        cell: (row) =>
          taskEnumLabel(schema?.[optionField], row.option ?? '', i18n.language),
      })
    }
    list.push({
      id: 'ours',
      header: (
        <ResponsiveHeader
          short={siteName}
          full={t('{{site}} price / {{unit}}', { site: siteName, unit })}
        />
      ),
      className: headClass,
      cellClassName: cn(cellClass, priceCellClass, 'font-semibold'),
      cell: (row) => formatPrice(row.price, ratio),
    })
    if (officialPrices.size === 0) return list
    list.push(
      {
        id: 'official',
        header: (
          <ResponsiveHeader
            short={t('Official Price')}
            full={t('Official price / {{unit}}', { unit })}
          />
        ),
        className: headClass,
        cellClassName: cn(cellClass, priceCellClass, 'text-muted-foreground'),
        cell: (row) => {
          const official = officialPrices.get(row.option ?? '')
          return official === undefined ? '-' : formatPrice(official, 1)
        },
      },
      {
        id: 'discount',
        header: t('Discount rate'),
        className: headClass,
        cellClassName: cellClass,
        cell: (row) => (
          <DiscountBadge
            ratio={priceRatio(
              row.price * ratio,
              officialPrices.get(row.option ?? '')
            )}
          />
        ),
      }
    )
    return list
  }

  return (
    <section aria-label={t('Price per image')} className='space-y-4'>
      {groups.map((group) => (
        <div key={group} className='space-y-2'>
          {/* A lone default group needs no label. */}
          {(groups.length > 1 || group !== 'default') && (
            <GroupBadge group={group} size='sm' />
          )}
          <StaticDataTable
            tableClassName='table-fixed text-sm'
            headerRowClassName='hover:bg-transparent'
            data={props.pricing.rows}
            getRowKey={(row) => row.option ?? ''}
            columns={columns(getConfiguredGroupRatio(props.groupRatio, group))}
          />
        </div>
      ))}
    </section>
  )
}
