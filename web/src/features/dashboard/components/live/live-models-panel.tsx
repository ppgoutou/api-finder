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

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import {
  buildLiveShareSpec,
  liveModelShares,
  type LiveShareMetric,
} from '../../lib/live'
import { formatOpsMoney } from '../../lib/ops'
import type { LiveUsage } from '../../types'
import { OpsChart } from '../ops/ops-chart'

// Models past this many are summed into one last row.
const MODEL_LIMIT = 7
const NUMBER_CELL = 'text-right font-mono tabular-nums'

/** Which models today's usage went to, by calls or by charge. */
export function LiveModelsPanel(props: {
  usage: LiveUsage | undefined
  loading: boolean
  colors: Map<string, string>
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [metric, setMetric] = useState<LiveShareMetric>('count')
  const models = props.usage?.models
  const otherLabel = t('Other models')
  const rows = useMemo(
    () => liveModelShares(models ?? [], metric, props.colors, MODEL_LIMIT),
    [models, metric, props.colors]
  )
  const spec = useMemo(
    () => buildLiveShareSpec(rows, otherLabel),
    [rows, otherLabel]
  )
  const total =
    metric === 'count'
      ? formatNumber(props.usage?.count ?? 0, locale)
      : formatOpsMoney(props.usage?.quota ?? 0)

  let body
  if (props.loading) {
    body = <Skeleton className='h-56 w-full' />
  } else if (rows.length === 0) {
    body = (
      <div className='text-muted-foreground flex h-56 items-center justify-center text-sm'>
        {t('No calls billed today yet')}
      </div>
    )
  } else {
    body = (
      <div className='flex flex-col items-center gap-4 md:flex-row md:items-start'>
        <div className='relative size-48 shrink-0'>
          <OpsChart spec={spec} label={t('Model usage share')} />
          <div className='pointer-events-none absolute inset-0 flex flex-col items-center justify-center'>
            <span className='text-muted-foreground text-xs'>
              {metric === 'count' ? t('Calls') : t('Billed')}
            </span>
            <span className='font-mono text-xl font-semibold tabular-nums'>
              {total}
            </span>
          </div>
        </div>
        <Table className='min-w-0 flex-1'>
          <TableHeader>
            <TableRow>
              <TableHead>{t('Model')}</TableHead>
              <TableHead className={NUMBER_CELL}>{t('Calls')}</TableHead>
              <TableHead className={NUMBER_CELL}>{t('Billed')}</TableHead>
              <TableHead className={NUMBER_CELL}>{t('Share')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => {
              const name = row.other ? otherLabel : row.name
              return (
                <TableRow key={row.other ? '__other__' : row.name}>
                  <TableCell className='w-full max-w-0'>
                    <span className='flex min-w-0 items-center gap-2'>
                      <span
                        className='size-2.5 shrink-0 rounded-sm'
                        style={{ backgroundColor: row.color }}
                        aria-hidden='true'
                      />
                      <span className='truncate' title={name}>
                        {name}
                      </span>
                    </span>
                  </TableCell>
                  <TableCell className={NUMBER_CELL}>
                    {formatNumber(row.count, locale)}
                  </TableCell>
                  <TableCell className={NUMBER_CELL}>
                    {formatOpsMoney(row.quota)}
                  </TableCell>
                  <TableCell className={`${NUMBER_CELL} font-semibold`}>
                    {row.share.toFixed(1)}%
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
    )
  }

  return (
    <section className='bg-card min-w-0 rounded-2xl border px-5 py-4'>
      <div className='mb-3 flex flex-wrap items-center justify-between gap-2'>
        <h2 className='text-base font-semibold'>{t('Model usage share')}</h2>
        <Tabs
          value={metric}
          onValueChange={(value) => setMetric(value as LiveShareMetric)}
        >
          <TabsList aria-label={t('Share by')}>
            <TabsTrigger value='count'>{t('Calls')}</TabsTrigger>
            <TabsTrigger value='quota'>{t('Billed amount')}</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      {body}
    </section>
  )
}
