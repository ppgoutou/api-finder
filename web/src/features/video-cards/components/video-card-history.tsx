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
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ErrorState } from '@/components/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { TitledCard } from '@/components/ui/titled-card'
import { useModelDisplayName } from '@/features/pricing/hooks'
import { AffiliatePager } from '@/features/wallet/components/affiliate-pager'
import { formatTimestampToDate } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import {
  getVideoCardLogs,
  VIDEO_CARDS_QUERY_KEY,
  type VideoCardLog,
} from '../api'
import { officialModelName } from '../lib/model-card-art'

const HISTORY_PAGE_SIZE = 10

function HistoryRow(props: { log: VideoCardLog }) {
  const { t } = useTranslation()
  const displayName = useModelDisplayName()
  const { log } = props
  const kinds: Record<VideoCardLog['kind'], string> = {
    grant: t('Cards received'),
    consume: t('Cards used'),
    refund: t('Cards returned'),
    deduct: t('Cards taken back by the site'),
  }
  const gained = log.kind === 'grant' || log.kind === 'refund'
  const video = [
    log.model_name ? officialModelName(displayName(log.model_name)) : '',
    log.resolution.toUpperCase(),
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <li className='flex items-center justify-between gap-4 py-2.5'>
      <div className='min-w-0'>
        <p className='truncate text-sm'>
          <span className='font-medium'>{kinds[log.kind]}</span>
          {video && <span className='text-muted-foreground'> · {video}</span>}
        </p>
        <p className='text-muted-foreground text-caption tabular-nums'>
          {formatTimestampToDate(log.created_at)}
        </p>
      </div>
      <span
        className={cn(
          'shrink-0 text-sm font-medium tabular-nums',
          gained && 'text-success'
        )}
      >
        {gained ? '+' : '-'}
        {t('{{count}} cards', { count: log.cards })}
      </span>
    </li>
  )
}

/** The user's card movements, newest first: received, used and returned. */
export function VideoCardHistory() {
  const { t } = useTranslation()
  const [page, setPage] = useState(1)
  const history = useQuery({
    queryKey: [...VIDEO_CARDS_QUERY_KEY, 'history', page],
    queryFn: async () => {
      const response = requireServerSuccess(
        await getVideoCardLogs(page, HISTORY_PAGE_SIZE)
      )
      return {
        items: response.data?.items ?? [],
        total: response.data?.total ?? 0,
      }
    },
    placeholderData: keepPreviousData,
    meta: { errorToast: false },
  })
  const logs = history.data?.items ?? []

  return (
    <TitledCard
      title={t('Card history')}
      description={t('Every card you received, used or got back.')}
      disableHoverEffect
      contentClassName='px-3 py-1 sm:px-5'
    >
      {history.isLoading && <Skeleton className='my-3 h-24 w-full' />}
      {history.isError && (
        <ErrorState onRetry={() => void history.refetch()} className='py-6' />
      )}
      {history.isSuccess && logs.length === 0 && (
        <p className='text-muted-foreground py-3 text-sm'>
          {t('No card has moved yet.')}
        </p>
      )}
      {logs.length > 0 && (
        <ul className='divide-y'>
          {logs.map((log) => (
            <HistoryRow key={log.id} log={log} />
          ))}
        </ul>
      )}
      <AffiliatePager
        page={page}
        totalPages={Math.ceil((history.data?.total ?? 0) / HISTORY_PAGE_SIZE)}
        onPageChange={setPage}
      />
    </TitledCard>
  )
}
