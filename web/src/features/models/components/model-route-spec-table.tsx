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
import { getCurrencyDisplay } from '@/lib/currency'
import { formatPercent } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useSystemConfigStore } from '@/stores/system-config-store'

import {
  groupRouteSpecs,
  marginPercent,
  routeSpecMargin,
} from '../lib/route-stats'
import type { ModelRouteLineView, ModelRouteSpec } from '../types'

/**
 * A model's price and each line's gross margin and cost at every priced
 * option, such as each resolution, for one user group. Options that cost the
 * same on every line share a row. A margin under the floor is marked: a request at that option stays off the line.
 * Admin only: it shows supply prices.
 */
export function ModelRouteSpecTable(props: {
  specs: ModelRouteSpec[]
  /** The lines to show, in route order. */
  lines: ModelRouteLineView[]
  group: string
  groupRatio: number
  /** The margin floor as a fraction. */
  floor: number
  /** The request the prices are for, when the plugin names one. */
  example?: string
  /**
   * The model is sold for video cards alone: the options the cards pay for
   * are shown, each with what its cards bring in.
   */
  cardsAlone?: boolean
}) {
  const { t } = useTranslation()
  useSystemConfigStore((s) => s.config.currency)
  const { meta } = getCurrencyDisplay()
  const symbol = meta.kind === 'tokens' ? '$' : meta.symbol
  const rate = meta.kind === 'tokens' ? 1 : meta.exchangeRate
  const money = (value: number | undefined) =>
    value === undefined ? '—' : `${symbol}${(value * rate).toFixed(4)}`

  const specs = props.cardsAlone
    ? props.specs.filter((spec) => spec.card_charge !== undefined)
    : props.specs
  const lines = props.lines.filter((line) =>
    specs.some((spec) => spec.costs[String(line.channel_id)] !== undefined)
  )
  if (lines.length === 0) return null

  type Row = { labels: string[]; spec: ModelRouteSpec }
  const rows: Row[] = groupRouteSpecs(
    specs,
    lines.map((line) => line.channel_id)
  )
  const floorText = formatPercent(marginPercent(props.floor))

  const columns: StaticDataTableColumn<Row>[] = [
    {
      id: 'option',
      header: t('Option'),
      cell: (row) => (
        <div className='space-y-0.5'>
          <div className='font-medium'>
            {row.labels
              .map((label) => {
                if (label) return label
                return specs.length > 1 ? t('Other options') : t('All requests')
              })
              .join(' · ')}
          </div>
          {row.labels.length > 1 && (
            <div className='text-muted-foreground text-xs'>
              {t('{{options}} options at the same price', {
                options: row.labels.length,
              })}
            </div>
          )}
        </div>
      ),
    },
    {
      id: 'price',
      header: props.cardsAlone ? t('Card income') : t('Selling price'),
      cellClassName: 'font-mono',
      cell: (row) => {
        if (props.cardsAlone) {
          return `${t('{{cards}} cards', { cards: row.spec.cards ?? 0 })} · ${money(row.spec.card_charge)}`
        }
        return money(
          row.spec.price === undefined
            ? undefined
            : row.spec.price * props.groupRatio
        )
      },
    },
    ...lines.map((line): StaticDataTableColumn<Row> => ({
      id: `line-${line.channel_id}`,
      header: line.channel_name,
      cellClassName: (row) => {
        const margin = routeSpecMargin(
          row.spec,
          line.channel_id,
          props.groupRatio,
          props.cardsAlone
        )
        return margin !== undefined && margin < props.floor
          ? 'bg-destructive/5'
          : undefined
      },
      cell: (row) => {
        const cost = row.spec.costs[String(line.channel_id)]
        const margin = routeSpecMargin(
          row.spec,
          line.channel_id,
          props.groupRatio,
          props.cardsAlone
        )
        if (cost === undefined) return '—'
        const under = margin !== undefined && margin < props.floor
        return (
          <div className='flex flex-col gap-0.5'>
            <span
              className={cn(
                'text-body-lg leading-tight font-bold tabular-nums',
                under ? 'text-destructive' : 'text-success'
              )}
            >
              {margin === undefined
                ? '—'
                : formatPercent(marginPercent(margin))}
            </span>
            <span className='text-muted-foreground text-xs'>
              {t('Line cost')} <span className='font-mono'>{money(cost)}</span>
            </span>
            {under && (
              <span className='text-destructive text-xs'>
                {props.cardsAlone
                  ? t('Under the {{floor}} floor', { floor: floorText })
                  : t('Under {{floor}}, this option skips the line', {
                      floor: floorText,
                    })}
              </span>
            )}
          </div>
        )
      },
    })),
  ]

  return (
    <div className='space-y-2'>
      <p className='text-sm'>
        <span className='font-medium'>{t('Price and margin by option')}</span>{' '}
        <span className='text-muted-foreground'>
          {props.cardsAlone
            ? t('Paid with video cards, the same for every group')
            : t('Group {{group}}', { group: props.group })}{' '}
          ·{' '}
          {props.example
            ? t('Reference cost is for: {{example}}', {
                example: props.example,
              })
            : t('One billing unit, without reference media')}
          {' · '}
          {t('Minimum margin')} {floorText}
        </span>
      </p>
      <StaticDataTable
        // Wide enough for its columns and no wider: figures stay together.
        containerProps={{ style: { maxWidth: `${24 + lines.length * 12}rem` } }}
        tableClassName='text-sm'
        headerRowClassName='hover:bg-transparent'
        data={rows}
        getRowKey={(row) => row.labels.join('|')}
        columns={columns}
      />
    </div>
  )
}
