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
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import {
  buildLiveTrendSpec,
  LIVE_TREND_WINDOWS,
  liveTrendTotal,
  type LiveTrendWindow,
} from '../../lib/live'
import { formatOpsMoney } from '../../lib/ops'
import type { LiveUsage } from '../../types'
import { OpsChart } from '../ops/ops-chart'

/** Today's billed usage and the calls of the last hours. */
export function LiveUsagePanel(props: {
  usage: LiveUsage | undefined
  loading: boolean
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [window, setWindow] = useState<LiveTrendWindow>(24)
  const usage = props.usage
  const yesterday = t('Yesterday')
  const today = t('Today')
  const spec = useMemo(
    () =>
      buildLiveTrendSpec(usage?.hours ?? [], window, {
        yesterday,
        today,
        formatHour: (start) =>
          new Date(start * 1000).toLocaleTimeString(locale, {
            hour: '2-digit',
            minute: '2-digit',
          }),
      }),
    [usage?.hours, window, yesterday, today, locale]
  )
  const figures = [
    { key: 'count', label: t('Calls'), value: usage?.count },
    { key: 'rpm', label: 'RPM', value: usage?.rpm },
    { key: 'tpm', label: 'TPM', value: usage?.tpm },
  ]

  return (
    <section className='bg-card min-w-0 rounded-2xl border px-5 py-4'>
      <h2 className='text-base font-semibold'>{t('Usage today')}</h2>
      {props.loading ? (
        <Skeleton className='mt-3 h-10 w-40' />
      ) : (
        <div className='mt-3 flex flex-wrap items-baseline gap-x-2'>
          <span className='font-mono text-3xl font-semibold tabular-nums'>
            {formatOpsMoney(usage?.quota ?? 0)}
          </span>
          <span className='text-muted-foreground text-xs'>
            {t('Billed today, net of refunds')}
          </span>
        </div>
      )}
      <dl className='mt-3 grid grid-cols-3 divide-x border-b pb-4'>
        {figures.map((figure) => (
          <div key={figure.key} className='min-w-0 px-3 first:pl-0'>
            <dt className='text-muted-foreground text-xs'>{figure.label}</dt>
            <dd className='truncate font-mono text-lg font-semibold tabular-nums'>
              {props.loading ? '—' : formatNumber(figure.value ?? 0, locale)}
            </dd>
          </div>
        ))}
      </dl>
      <div className='mt-4 flex flex-wrap items-center justify-between gap-2'>
        <h3 className='text-sm font-semibold'>{t('Call trend')}</h3>
        <Tabs
          value={String(window)}
          onValueChange={(value) => setWindow(Number(value) as LiveTrendWindow)}
        >
          <TabsList aria-label={t('Trend window')}>
            {LIVE_TREND_WINDOWS.map((hours) => (
              <TabsTrigger key={hours} value={String(hours)}>
                {t('{{count}} h', { count: hours })}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>
      <p className='text-muted-foreground mt-2 text-xs'>
        {t('{{count}} calls in this window', {
          count: liveTrendTotal(usage?.hours ?? [], window),
        })}
      </p>
      <div className='mt-1 h-52'>
        {props.loading ? (
          <Skeleton className='h-full w-full' />
        ) : (
          <OpsChart spec={spec} label={t('Calls per hour')} />
        )}
      </div>
    </section>
  )
}
