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

import { TriangleAlert } from 'lucide-react'
import { useMemo } from 'react'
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
import { toIntlLocale } from '@/i18n/languages'
import { getCurrencyDisplay } from '@/lib/currency'
import { formatCurrencyUSD, formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  LIVE_RUNWAY_FULL_DAYS,
  LIVE_RUNWAY_WARNING_DAYS,
  liveWalletRows,
  type LiveWalletRow,
} from '../../lib/live'
import { formatOpsMoney } from '../../lib/ops'
import type { LiveUsageRow, OpsSupplierBalance, OpsUpstream } from '../../types'

const NUMBER_CELL = 'text-right font-mono tabular-nums'
const WARNING_MARK = (LIVE_RUNWAY_WARNING_DAYS / LIVE_RUNWAY_FULL_DAYS) * 100

/** A wallet's days left as a bar that is full at two weeks, marked at one. */
function LiveRunwayMeter(props: { row: LiveWalletRow }) {
  const { t } = useTranslation()
  const days = props.row.days
  if (props.row.balanceUSD == null) {
    return (
      <span className='text-destructive text-xs' title={props.row.error}>
        {t('Balance unavailable')}
      </span>
    )
  }
  if (days == null) {
    return (
      <span className='text-muted-foreground text-xs'>
        {t('No recent usage')}
      </span>
    )
  }
  const shown = days >= 100 ? '99+' : days.toFixed(days < 10 ? 1 : 0)
  return (
    <div className='flex items-center gap-2'>
      <div
        role='meter'
        aria-valuemin={0}
        aria-valuemax={LIVE_RUNWAY_FULL_DAYS}
        aria-valuenow={Math.min(days, LIVE_RUNWAY_FULL_DAYS)}
        aria-label={t('Days left')}
        className='bg-muted relative h-2 w-20 rounded-full'
      >
        <span
          className={cn(
            'absolute inset-y-0 left-0 rounded-full',
            props.row.low ? 'bg-warning' : 'bg-success'
          )}
          style={{
            width: `${Math.min((days / LIVE_RUNWAY_FULL_DAYS) * 100, 100)}%`,
          }}
        />
        <span
          className='bg-foreground/40 absolute -inset-y-0.5 w-px'
          style={{ left: `${WARNING_MARK}%` }}
          aria-hidden='true'
        />
      </div>
      <span
        className={cn(
          'font-mono text-sm tabular-nums',
          props.row.low && 'text-warning font-semibold'
        )}
      >
        {t('{{days}} d', { days: shown })}
      </span>
    </div>
  )
}

/** Every supplier wallet: how long it lasts and what it served today. */
export function LiveBalancePanel(props: {
  suppliers: OpsSupplierBalance[] | undefined
  upstream: OpsUpstream[] | undefined
  channels: LiveUsageRow[] | undefined
  loading: boolean
  error: string | null
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const quotaPerUnit = getCurrencyDisplay().config.quotaPerUnit
  const rows = useMemo(
    () =>
      liveWalletRows(
        props.suppliers ?? [],
        props.upstream ?? [],
        props.channels ?? [],
        quotaPerUnit
      ),
    [props.suppliers, props.upstream, props.channels, quotaPerUnit]
  )
  const low = rows.filter((row) => row.low).length
  const totalUSD = rows.reduce((sum, row) => sum + (row.balanceUSD ?? 0), 0)

  let body
  if (props.loading) {
    body = (
      <div className='px-5 pb-4'>
        <Skeleton className='h-56 w-full' />
      </div>
    )
  } else if (props.error) {
    body = <p className='text-destructive px-5 pb-4 text-sm'>{props.error}</p>
  } else if (rows.length === 0) {
    body = (
      <div className='text-muted-foreground flex h-40 items-center justify-center px-4 text-sm'>
        {t('No supplier has an enabled channel')}
      </div>
    )
  } else {
    body = (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className='pl-5'>{t('Supplier')}</TableHead>
            <TableHead>{t('Estimated days left')}</TableHead>
            <TableHead className={NUMBER_CELL}>{t('Balance')}</TableHead>
            <TableHead className={NUMBER_CELL}>{t('Calls today')}</TableHead>
            <TableHead className={`${NUMBER_CELL} pr-5`}>
              {t('Billed today')}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.host}>
              <TableCell className='pl-5'>
                <span
                  className='block max-w-40 truncate font-medium'
                  title={row.name}
                >
                  {row.name}
                </span>
              </TableCell>
              <TableCell>
                <LiveRunwayMeter row={row} />
              </TableCell>
              <TableCell className={NUMBER_CELL}>
                {row.balanceUSD == null
                  ? '—'
                  : formatCurrencyUSD(row.balanceUSD)}
              </TableCell>
              <TableCell className={NUMBER_CELL}>
                {formatNumber(row.count, locale)}
              </TableCell>
              <TableCell className={`${NUMBER_CELL} pr-5`}>
                {formatOpsMoney(row.quota)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    )
  }

  return (
    <section className='bg-card flex min-w-0 flex-col overflow-hidden rounded-2xl border'>
      <div className='flex flex-wrap items-center justify-between gap-2 px-5 py-4'>
        <h2 className='text-base font-semibold'>
          {t('Supplier balance and usage')}
        </h2>
        {low > 0 && (
          <span className='text-warning inline-flex items-center gap-1 text-xs font-semibold'>
            <TriangleAlert className='size-3.5' aria-hidden='true' />
            {t('{{count}} running low', { count: low })}
          </span>
        )}
      </div>
      {body}
      {rows.length > 0 && !props.loading && (
        <div className='text-muted-foreground mt-auto flex flex-wrap justify-between gap-2 border-t px-5 py-3 text-xs'>
          <span>
            {t('The mark is {{days}} days; the bar is full at {{full}}', {
              days: LIVE_RUNWAY_WARNING_DAYS,
              full: LIVE_RUNWAY_FULL_DAYS,
            })}
          </span>
          <span>
            {t('Total balance')}{' '}
            <b className='text-foreground font-mono tabular-nums'>
              {formatCurrencyUSD(totalUSD)}
            </b>
          </span>
        </div>
      )}
    </section>
  )
}
