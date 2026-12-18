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
import type { ModelPricingEntry } from '@/features/model-pricing/api'
import { getCurrencyDisplay } from '@/lib/currency'
import { useSystemConfigStore } from '@/stores/system-config-store'

import {
  lineBreakEvenSeconds,
  lineCostRows,
  markupRowCondition,
  type LineCostRow,
} from '../../lib/onboarding-markup'
import type { OnboardingMarkup, UpstreamModelLine } from '../../types'

/**
 * The review of a line whose task plugin converts usage: the supplier bills
 * by fields the model does not, so the line's own cost then and now is shown
 * in the supplier's unit, never the model price it cannot be compared with.
 */
export function ConvertedLineCosts(props: {
  entry: ModelPricingEntry
  markup: OnboardingMarkup | undefined
  line: UpstreamModelLine
  fields: string[]
  priceFactor: number
}) {
  const { t, i18n } = useTranslation()
  useSystemConfigStore((s) => s.config.currency)
  const language = i18n.resolvedLanguage || i18n.language
  const { meta } = getCurrencyDisplay()
  const symbol = meta.kind === 'tokens' ? '$' : meta.symbol
  const rate = meta.kind === 'tokens' ? 1 : meta.exchangeRate
  const rows = lineCostRows(
    props.entry,
    props.markup,
    props.line,
    props.priceFactor
  )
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
  const columns: StaticDataTableColumn<LineCostRow>[] = [
    {
      id: 'condition',
      header: t('Conditions'),
      cell: (row) =>
        markupRowCondition(
          row.row,
          rows.length === 1,
          props.entry.usage_schema,
          language,
          t
        ),
    },
    {
      id: 'baseline',
      header: t('Current supply price'),
      cellClassName: 'font-mono',
      cell: (row) => amount(row.baseline, row.row.unit),
    },
    {
      id: 'latest',
      header: t('Latest supply price'),
      cellClassName: 'font-mono font-medium',
      cell: (row) => amount(row.latest, row.row.unit),
    },
    {
      id: 'sale',
      header: t('Current final price'),
      cellClassName: 'font-mono',
      cell: (row) => amount(row.sale, row.saleUnit ?? row.row.unit),
    },
    {
      id: 'break-even',
      header: t('Margin'),
      cell: (row) => {
        const seconds = lineBreakEvenSeconds(row)
        return seconds === undefined
          ? '—'
          : t('Pays off from {{seconds}} s', { seconds })
      },
    },
  ]

  return (
    <section className='space-y-2'>
      <p role='note' className='text-muted-foreground text-sm'>
        {t(
          'This supplier bills by {{fields}}. The task plugin turns that usage into the billing fields of this model, so this line has its own cost and is not compared with the model price. Syncing would replace the model price, so it is not offered.',
          { fields: props.fields.join(', ') }
        )}
      </p>
      <StaticDataTable
        tableClassName='text-sm'
        headerRowClassName='hover:bg-transparent'
        data={rows}
        getRowKey={(row) => row.row.tier}
        columns={columns}
      />
    </section>
  )
}
