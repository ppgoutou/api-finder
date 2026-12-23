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

import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber, formatPercent } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'

import { getLiveFailures } from '../../api'
import { LIVE_FAILURE_CATEGORY_LABELS } from '../../lib/live-labels'
import type { LiveFailureGroup } from '../../types'

function LiveFailureList(props: {
  title: string
  rows: { key: string; label: string; count: number }[]
  total: number
}) {
  const { i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  return (
    <section className='space-y-2'>
      <h3 className='text-sm font-semibold'>{props.title}</h3>
      <ul className='space-y-2.5'>
        {props.rows.map((row) => {
          const share = props.total > 0 ? (row.count / props.total) * 100 : 0
          return (
            <li key={row.key}>
              <div className='flex justify-between gap-3 text-sm'>
                <span className='truncate' title={row.label}>
                  {row.label}
                </span>
                <span className='shrink-0 font-mono tabular-nums'>
                  {formatNumber(row.count, locale)}
                  <span className='text-muted-foreground ml-2'>
                    {formatPercent(share)}
                  </span>
                </span>
              </div>
              <Progress value={share} aria-label={row.label} className='mt-1' />
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** Today's failed tasks, summed by cause and by channel. */
export function LiveFailuresDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation()
  const query = useQuery({
    queryKey: ['dashboard', 'live', 'failures'],
    queryFn: async () => requireServerSuccess(await getLiveFailures()),
    select: (res) => res.data,
    enabled: props.open,
  })
  const data = query.data
  const categoryLabel = (row: LiveFailureGroup) => {
    const key = LIVE_FAILURE_CATEGORY_LABELS[row.category ?? '']
    return key ? t(key) : (row.category ?? '')
  }

  let content
  if (query.isLoading) {
    content = <Skeleton className='h-48 w-full' />
  } else if (query.isError) {
    content = <p className='text-destructive text-sm'>{query.error.message}</p>
  } else if (!data || data.total === 0) {
    content = (
      <p className='text-muted-foreground py-8 text-center text-sm'>
        {t('No task has failed today')}
      </p>
    )
  } else {
    content = (
      <div className='space-y-6'>
        <LiveFailureList
          title={t('By cause')}
          total={data.total}
          rows={data.categories.map((row) => ({
            key: row.category ?? '',
            label: categoryLabel(row),
            count: row.count,
          }))}
        />
        <LiveFailureList
          title={t('By channel')}
          total={data.total}
          rows={data.channels.map((row) => ({
            key: String(row.channel_id ?? 0),
            label: row.name ?? '',
            count: row.count,
          }))}
        />
      </div>
    )
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('Failed today')}
      description={
        data && data.total > 0
          ? t('{{count}} failed tasks created today', { count: data.total })
          : undefined
      }
      contentClassName='sm:max-w-lg'
    >
      {content}
    </Dialog>
  )
}
