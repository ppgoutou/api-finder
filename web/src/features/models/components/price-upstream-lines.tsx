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
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import type { ModelPricingEntry } from '@/features/model-pricing/api'
import { getCurrencyDisplay } from '@/lib/currency'
import { formatPercent } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useSystemConfigStore } from '@/stores/system-config-store'

import {
  lineBreakEvenSeconds,
  lineCostRows,
  markupRowCondition,
  type LineCostRow,
} from '../lib/onboarding-markup'
import type { OnboardingMarkup, UpstreamModelLine } from '../types'

type LineView = { line: UpstreamModelLine; rows: LineCostRow[] }

/**
 * Every supplier line of one model: what each costs per tier, then and now,
 * next to the one sale price customers pay, so each line's margin shows. The
 * line the price is compared with is marked; a changed line opens its review.
 * Admin only: it shows supply prices.
 */
export function PriceUpstreamLines(props: {
  entry: ModelPricingEntry
  markup: OnboardingMarkup | undefined
  lines: UpstreamModelLine[]
  /** The line the model's price is compared with. */
  comparedChannelId: number | undefined
  priceFactor: number
  busy: boolean
  onReview: (line: UpstreamModelLine) => void
}) {
  const { t, i18n } = useTranslation()
  useSystemConfigStore((s) => s.config.currency)
  const language = i18n.resolvedLanguage || i18n.language
  const { meta } = getCurrencyDisplay()
  const symbol = meta.kind === 'tokens' ? '$' : meta.symbol
  const rate = meta.kind === 'tokens' ? 1 : meta.exchangeRate
  const views: LineView[] = props.lines.map((line) => ({
    line,
    rows: lineCostRows(props.entry, props.markup, line, props.priceFactor),
  }))

  const amount = (
    usd: number | undefined,
    per: LineCostRow['row']['unit'] | undefined
  ) => {
    if (usd === undefined) return '—'
    let unit = t('s')
    if (per === 'image') unit = t('image')
    else if (per === 'video') unit = t('video')
    return `${symbol}${(usd * rate).toFixed(4)}/${unit}`
  }
  // One line per tier inside a cell, so a line's tiers read across.
  const perTier = (
    view: LineView,
    render: (row: LineCostRow) => React.ReactNode
  ) =>
    view.rows.length === 0 ? (
      '—'
    ) : (
      <div className='space-y-1'>
        {view.rows.map((row) => (
          <div key={row.row.tier}>{render(row)}</div>
        ))}
      </div>
    )

  const columns: StaticDataTableColumn<LineView>[] = [
    {
      id: 'line',
      header: t('Supplier line'),
      cell: (view) => (
        <div className='space-y-1'>
          <div className='font-medium'>{view.line.channel_name}</div>
          {view.line.channel_id === props.comparedChannelId &&
            view.line.serving && (
              <StatusBadge size='sm' variant='info' label={t('Price basis')} />
            )}
        </div>
      ),
    },
    {
      id: 'status',
      header: t('Status'),
      cell: (view) => <LineStatus line={view.line} />,
    },
    {
      id: 'condition',
      header: t('Conditions'),
      cell: (view) =>
        perTier(view, (row) =>
          markupRowCondition(
            row.row,
            view.rows.length === 1,
            props.entry.usage_schema,
            language,
            t
          )
        ),
    },
    {
      id: 'baseline',
      header: t('Current supply price'),
      cellClassName: 'font-mono',
      cell: (view) =>
        perTier(view, (row) => amount(row.baseline, row.row.unit)),
    },
    {
      id: 'latest',
      header: t('Latest supply price'),
      cellClassName: 'font-mono font-medium',
      cell: (view) =>
        perTier(view, (row) => (
          <span
            className={cn(
              row.baseline !== undefined &&
                row.latest !== undefined &&
                row.latest > row.baseline &&
                'text-destructive',
              row.baseline !== undefined &&
                row.latest !== undefined &&
                row.latest < row.baseline &&
                'text-success'
            )}
          >
            {amount(row.latest, row.row.unit)}
          </span>
        )),
    },
    {
      id: 'sale',
      header: t('Current final price'),
      cellClassName: 'font-mono',
      cell: (view) =>
        perTier(view, (row) => amount(row.sale, row.saleUnit ?? row.row.unit)),
    },
    {
      id: 'margin',
      header: t('Margin'),
      cellClassName: 'font-mono',
      cell: (view) =>
        perTier(view, (row) => {
          const breakEven = lineBreakEvenSeconds(row)
          if (breakEven !== undefined) {
            return (
              <span className='font-sans'>
                {t('Pays off from {{seconds}} s', { seconds: breakEven })}
              </span>
            )
          }
          const cost = row.latest ?? row.baseline
          if (
            cost === undefined ||
            !row.sale ||
            (row.saleUnit !== undefined && row.saleUnit !== row.row.unit)
          ) {
            return '—'
          }
          const value = Number(
            (((row.sale - cost) / row.sale) * 100).toFixed(2)
          )
          return (
            <span className={cn(value < 0 && 'text-destructive')}>
              {formatPercent(value)}
            </span>
          )
        }),
    },
    {
      id: 'actions',
      header: '',
      cell: (view) =>
        view.line.serving &&
        (view.line.latest || view.line.gone) && (
          <Button
            size='sm'
            variant={
              view.line.changed || view.line.gone ? 'default' : 'outline'
            }
            disabled={props.busy}
            onClick={() => props.onReview(view.line)}
          >
            {view.line.changed || view.line.gone
              ? t('Review change')
              : t('View')}
          </Button>
        ),
    },
  ]

  return (
    <section className='space-y-2'>
      <h4 className='text-sm font-medium'>{t('Supplier lines')}</h4>
      <StaticDataTable
        tableClassName='text-sm'
        headerRowClassName='hover:bg-transparent'
        data={views}
        getRowKey={(view) => String(view.line.channel_id)}
        columns={columns}
      />
    </section>
  )
}

function LineStatus(props: { line: UpstreamModelLine }) {
  const { t } = useTranslation()
  if (props.line.gone) {
    return (
      <StatusBadge
        size='sm'
        variant='danger'
        label={t('Gone from price list')}
      />
    )
  }
  if (props.line.error) {
    return (
      <p role='alert' className='text-destructive text-xs'>
        {t(props.line.error)}
      </p>
    )
  }
  if (!props.line.serving) {
    return (
      <StatusBadge size='sm' variant='neutral' label={t('Listed upstream')} />
    )
  }
  if (props.line.changed) {
    return (
      <StatusBadge size='sm' variant='warning' label={t('Price changed')} />
    )
  }
  return <StatusBadge size='sm' variant='success' label={t('Unchanged')} />
}
