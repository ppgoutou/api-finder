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
import { useSystemConfigStore } from '@/stores/system-config-store'

import { marginPercent, routeSpecMargin } from '../lib/route-stats'
import type { ModelRouteLineView, ModelRouteSpec } from '../types'

/**
 * A model's price and each line's cost and gross margin at every priced
 * option, such as each resolution, for one user group. A margin under the
 * floor is marked: a routed request at that option stays off the line.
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
  /** Whether the floor is enforced: the model follows a route mode. */
  routed: boolean
  /** The request the prices are for, when the plugin names one. */
  example?: string
}) {
  const { t } = useTranslation()
  useSystemConfigStore((s) => s.config.currency)
  const { meta } = getCurrencyDisplay()
  const symbol = meta.kind === 'tokens' ? '$' : meta.symbol
  const rate = meta.kind === 'tokens' ? 1 : meta.exchangeRate
  const money = (value: number | undefined) =>
    value === undefined ? '—' : `${symbol}${(value * rate).toFixed(4)}`

  const lines = props.lines.filter((line) =>
    props.specs.some(
      (spec) => spec.costs[String(line.channel_id)] !== undefined
    )
  )
  if (lines.length === 0) return null

  const columns: StaticDataTableColumn<ModelRouteSpec>[] = [
    {
      id: 'option',
      header: t('Option'),
      cellClassName: 'font-medium',
      cell: (spec) => {
        if (spec.label) return spec.label
        return props.specs.length > 1 ? t('Other options') : t('All requests')
      },
    },
    {
      id: 'price',
      header: t('Selling price'),
      cellClassName: 'font-mono',
      cell: (spec) =>
        money(
          spec.price === undefined ? undefined : spec.price * props.groupRatio
        ),
    },
    ...lines.flatMap((line): StaticDataTableColumn<ModelRouteSpec>[] => [
      {
        id: `cost-${line.channel_id}`,
        header: t('{{name}} cost', { name: line.channel_name }),
        cellClassName: 'font-mono',
        cell: (spec) => money(spec.costs[String(line.channel_id)]),
      },
      {
        id: `margin-${line.channel_id}`,
        header: t('{{name}} margin', { name: line.channel_name }),
        cell: (spec) => {
          const margin = routeSpecMargin(
            spec,
            line.channel_id,
            props.groupRatio
          )
          if (margin === undefined) return '—'
          const text = formatPercent(marginPercent(margin))
          if (margin >= props.floor) {
            return <span className='text-success font-semibold'>{text}</span>
          }
          return (
            <span className='text-destructive'>
              <span className='font-semibold'>{text}</span>{' '}
              <span className='text-xs'>
                {props.routed
                  ? t('Under {{floor}}, this option skips the line', {
                      floor: formatPercent(marginPercent(props.floor)),
                    })
                  : t('Under {{floor}}', {
                      floor: formatPercent(marginPercent(props.floor)),
                    })}
              </span>
            </span>
          )
        },
      },
    ]),
  ]

  return (
    <div className='space-y-2'>
      <p className='text-sm'>
        <span className='font-medium'>{t('Price and margin by option')}</span>{' '}
        <span className='text-muted-foreground'>
          {t('Group {{group}}', { group: props.group })} ·{' '}
          {props.example
            ? t('Reference cost is for: {{example}}', {
                example: props.example,
              })
            : t('One billing unit, without reference media')}
        </span>
      </p>
      <StaticDataTable
        tableClassName='text-sm'
        headerRowClassName='hover:bg-transparent'
        data={props.specs}
        getRowKey={(spec) => spec.label}
        columns={columns}
      />
    </div>
  )
}
