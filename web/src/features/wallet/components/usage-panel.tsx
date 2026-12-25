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
import { ChartColumn } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { toIntlLocale } from '@/i18n/languages'
import { formatNumber, formatQuota } from '@/lib/format'
import { cn } from '@/lib/utils'

import { WALLET_SURFACE_CLASS } from '../constants'
import type { DailySpend } from '../lib/spend'
import { SpendChart } from './spend-chart'

interface UsagePanelProps {
  usedQuota: number
  requestCount: number
  days: DailySpend[] | null
  totalQuota: number
  averageQuota: number
}

/** What was spent, in figures and day by day, on a panel of its own. */
export function UsagePanel(props: UsagePanelProps) {
  const { t, i18n } = useTranslation()
  const spent = props.days !== null && props.totalQuota > 0
  const figures = [
    { label: t('Last 30 days'), quota: props.totalQuota },
    { label: t('Daily average'), quota: props.averageQuota },
    { label: t('Total'), quota: props.usedQuota },
  ]

  return (
    <section
      aria-labelledby='wallet-usage'
      className={cn(
        'bg-card rounded-panel flex flex-col gap-4 border p-5 sm:p-6',
        WALLET_SURFACE_CLASS
      )}
    >
      <div className='flex items-center justify-between gap-3'>
        <h2
          id='wallet-usage'
          className='text-body-sm flex items-center gap-2 font-semibold'
        >
          <ChartColumn className='size-5' aria-hidden />
          {t('Usage')}
        </h2>
        <p className='text-muted-foreground text-body-sm tabular-nums'>
          {t('API Requests')}{' '}
          <b className='text-foreground font-semibold'>
            {formatNumber(props.requestCount, toIntlLocale(i18n.language))}
          </b>
        </p>
      </div>
      <dl className='flex flex-wrap gap-x-8 gap-y-2 sm:gap-x-10'>
        {figures.map((figure) => (
          <div key={figure.label}>
            <dt className='text-muted-foreground text-xs'>{figure.label}</dt>
            <dd className='text-body-lg font-semibold tabular-nums'>
              {formatQuota(figure.quota)}
            </dd>
          </div>
        ))}
      </dl>
      {spent && props.days ? (
        <SpendChart
          plain
          days={props.days}
          totalQuota={props.totalQuota}
          averageQuota={props.averageQuota}
          className='flex-1'
        />
      ) : (
        <p className='text-muted-foreground text-body-sm flex flex-1 items-center justify-center py-6'>
          {t('No recent usage')}
        </p>
      )}
    </section>
  )
}
