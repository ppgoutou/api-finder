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
  entryMarkupRows,
  lineBreakEvenSeconds,
  lineCostRows,
  markupRowCondition,
  type LineCostRow,
  type MarkupRow,
} from '../lib/onboarding-markup'
import type { OnboardingMarkup, UpstreamModelLine } from '../types'
import { PriceSectionCard } from './price-section-card'

type LineView = { line: UpstreamModelLine; rows: Map<string, LineCostRow> }

/**
 * Every supplier line of one model side by side: what each costs per tier,
 * with the cost before a change, and the margin at the one sale price
 * customers pay. The line the price is compared with is marked; a changed
 * line opens its review. A single line that costs what the price table above
 * already shows is one short row instead.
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
    rows: new Map(
      lineCostRows(props.entry, props.markup, line, props.priceFactor).map(
        (row) => [row.row.tier, row]
      )
    ),
  }))
  // Every tier some line has a cost for, in the order the lines list them.
  const tiers = new Map<string, MarkupRow>()
  for (const view of views) {
    for (const [tier, item] of view.rows) {
      if (!tiers.has(tier)) tiers.set(tier, item.row)
    }
  }
  const supplies = new Map(
    entryMarkupRows(props.entry, props.markup).map((row) => [row.tier, row])
  )
  const repeatsPriceTable =
    views.length === 1 &&
    !views[0].line.changed &&
    [...views[0].rows].every(([tier, item]) => {
      const shown = supplies.get(tier)
      return (
        shown?.unit === item.row.unit &&
        [item.latest, item.baseline].every(
          (cost) =>
            cost === undefined || cost.toFixed(6) === shown.supply.toFixed(6)
        )
      )
    })

  const amount = (usd: number, unit: MarkupRow['unit']) => {
    let label = t('s')
    if (unit === 'image') label = t('image')
    else if (unit === 'video') label = t('video')
    return `${symbol}${(usd * rate).toFixed(4)}/${label}`
  }
  const lineTitle = (view: LineView) => (
    <>
      <span className='text-foreground font-medium'>
        {view.line.channel_name}
      </span>
      {view.line.channel_id === props.comparedChannelId &&
        view.line.serving && (
          <StatusBadge
            size='sm'
            variant='info'
            className='bg-info/10'
            label={t('Price basis')}
          />
        )}
      <LineStatus line={view.line} />
    </>
  )
  const reviewButton = (view: LineView) => {
    const pending = view.line.changed || view.line.gone
    if (!view.line.serving || !(view.line.latest || view.line.gone)) return null
    return (
      <Button
        size='sm'
        className='ml-auto'
        variant={pending ? 'default' : 'outline'}
        disabled={props.busy}
        aria-label={`${pending ? t('Review change') : t('View')} ${view.line.channel_name}`}
        onClick={() => props.onReview(view.line)}
      >
        {pending ? t('Review change') : t('View')}
      </Button>
    )
  }

  if (tiers.size === 0 || repeatsPriceTable) {
    return (
      <PriceSectionCard tone='lines' title={t('Supplier lines')}>
        <ul className='divide-y'>
          {views.map((view) => (
            <li
              key={view.line.channel_id}
              className='flex min-h-11 flex-wrap items-center gap-2 px-4 py-2 text-sm'
            >
              {lineTitle(view)}
              {reviewButton(view)}
            </li>
          ))}
        </ul>
      </PriceSectionCard>
    )
  }

  const columns: StaticDataTableColumn<[string, MarkupRow]>[] = [
    {
      id: 'condition',
      header: t('Conditions'),
      className: 'min-w-40 pl-4',
      cellClassName: 'pl-4 font-medium whitespace-normal',
      cell: ([, row]) =>
        markupRowCondition(
          row,
          tiers.size === 1,
          props.entry.usage_schema,
          language,
          t
        ),
    },
    ...views.map((view) => ({
      id: String(view.line.channel_id),
      header: (
        <div className='flex flex-wrap items-center gap-2 py-2 whitespace-normal'>
          {lineTitle(view)}
          {reviewButton(view)}
        </div>
      ),
      className: 'h-auto min-w-64 border-l px-4',
      cellClassName: 'border-l px-4 tabular-nums',
      cell: ([tier]: [string, MarkupRow]) => (
        <LineCost row={view.rows.get(tier)} amount={amount} />
      ),
    })),
  ]

  return (
    <PriceSectionCard tone='lines' title={t('Supplier lines')}>
      <StaticDataTable
        className='rounded-none border-0'
        tableClassName='text-sm'
        headerRowClassName='bg-muted/40 hover:bg-muted/40'
        data={[...tiers]}
        getRowKey={([tier]) => tier}
        columns={columns}
      />
      <p className='text-muted-foreground border-t px-4 py-2 text-xs'>
        {t(
          'Each cell shows the supply price on the left and the margin at the current final price on the right.'
        )}
      </p>
    </PriceSectionCard>
  )
}

/** One line's cost of a tier, the cost it replaced, and its margin. */
function LineCost(props: {
  row: LineCostRow | undefined
  amount: (usd: number, unit: MarkupRow['unit']) => string
}) {
  const { t } = useTranslation()
  const row = props.row
  const cost = row?.latest ?? row?.baseline
  if (!row || cost === undefined) {
    return <span className='text-muted-foreground'>—</span>
  }
  const unit = row.row.unit
  const previous =
    row.latest !== undefined &&
    row.baseline !== undefined &&
    row.latest !== row.baseline
      ? row.baseline
      : undefined
  const breakEven = lineBreakEvenSeconds(row)
  let margin: number | undefined
  if (row.sale && (row.saleUnit === undefined || row.saleUnit === unit)) {
    margin = Number((((row.sale - cost) / row.sale) * 100).toFixed(2))
  }
  return (
    <div className='flex flex-wrap items-baseline gap-2'>
      {previous !== undefined && (
        <span className='text-muted-foreground'>
          {props.amount(previous, unit)} →
        </span>
      )}
      <span
        className={cn(
          'font-medium',
          previous !== undefined &&
            (cost > previous ? 'text-destructive' : 'text-success')
        )}
      >
        {props.amount(cost, unit)}
      </span>
      <span
        className={cn(
          'text-muted-foreground ml-auto',
          margin !== undefined && margin < 0 && 'text-destructive'
        )}
      >
        {breakEven !== undefined &&
          t('Pays off from {{seconds}} s', { seconds: breakEven })}
        {breakEven === undefined &&
          (margin === undefined ? '—' : formatPercent(margin))}
      </span>
    </div>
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
