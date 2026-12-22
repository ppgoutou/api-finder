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
import { getRouteApi } from '@tanstack/react-router'
import { ReceiptText } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { SectionPageLayout } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { getUserSpend } from '@/features/usage-logs/api'
import { useUnixNow } from '@/features/video-studio/hooks/use-expiring-works'
import { formatWorkCost } from '@/features/video-studio/lib/work-cost'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import { CALLS_PAGE_SIZE, callTimeRange, getCalls, getCallSummary } from './api'
import { CallDetails } from './components/call-details'
import { CallExport } from './components/call-export'
import { CallFilters } from './components/call-filters'
import { CallList } from './components/call-list'
import { CALL_STATUS_LABELS, callStatus } from './lib/call'
import {
  CALL_STATUSES,
  type CallRecord,
  type CallSearch,
  type CallStatus,
} from './types'

const route = getRouteApi('/_authenticated/usage-logs/calls')
const RUNNING_REFRESH_MS = 10_000

/** Every request the user made: videos, images and chats in one list. */
export function CallRecords() {
  const { t } = useTranslation()
  const search = route.useSearch()
  const navigate = route.useNavigate()
  const userId = useAuthStore((state) => state.auth.user?.id ?? 0)
  const [opened, setOpened] = useState<CallRecord | null>(null)

  const calls = useQuery({
    queryKey: ['call-records', 'list', userId, search],
    queryFn: async () => requireServerSuccess(await getCalls(search)).data,
    placeholderData: keepPreviousData,
    refetchInterval: (query) =>
      query.state.data?.items?.some((call) => callStatus(call) === 'running')
        ? RUNNING_REFRESH_MS
        : false,
  })
  const records = calls.data?.items ?? []
  const hasRunning = records.some((call) => callStatus(call) === 'running')
  const { page: _page, status: _status, ...scope } = search
  const summary = useQuery({
    queryKey: ['call-records', 'summary', userId, scope],
    queryFn: async () => requireServerSuccess(await getCallSummary(scope)).data,
    placeholderData: keepPreviousData,
    refetchInterval: hasRunning ? RUNNING_REFRESH_MS : false,
  })
  const narrowed = Boolean(
    search.kind || search.model || search.token || search.studio || search.id
  )
  const spend = useQuery({
    queryKey: [
      'call-records',
      'spend',
      userId,
      search.startTime,
      search.endTime,
    ],
    queryFn: async () => {
      const range = callTimeRange(search)
      const response = await getUserSpend({
        start_timestamp: Math.floor(range.start.getTime() / 1000),
        end_timestamp: Math.floor(range.end.getTime() / 1000),
      })
      return requireServerSuccess(response).data
    },
    // The amount covers the whole period, so it is left out of a narrower one.
    enabled: !narrowed,
  })
  const now = useUnixNow(hasRunning ? 1000 : undefined)
  // Shows a running call's progress while its details stay open.
  const shown =
    records.find((call) => call.request_id === opened?.request_id) ?? opened

  const change = (next: Partial<CallSearch>) =>
    void navigate({
      search: (current) => ({ ...current, page: undefined, ...next }),
      replace: true,
    })

  const page = search.page ?? 1
  const pages = Math.max(
    1,
    Math.ceil((calls.data?.total ?? 0) / CALLS_PAGE_SIZE)
  )
  const filtered = narrowed || Boolean(search.status)
  const counts = summary.data

  let content: ReactNode
  if (calls.isPending) {
    content = (
      <div role='status' aria-label={t('Loading...')} className='space-y-2'>
        {['a', 'b', 'c', 'd', 'e'].map((key) => (
          <Skeleton key={key} className='h-16 w-full' />
        ))}
      </div>
    )
  } else if (calls.isError) {
    content = (
      <ErrorState
        title={t('Failed to load the records')}
        onRetry={() => void calls.refetch()}
      />
    )
  } else if (records.length === 0) {
    content = (
      <EmptyState
        icon={ReceiptText}
        title={filtered ? t('No matching calls') : t('No calls yet')}
        description={
          filtered
            ? t('Try a longer time range or fewer filters.')
            : t('Videos, images and chats you make will show up here.')
        }
        action={
          filtered ? (
            <Button
              type='button'
              variant='outline'
              onClick={() => void navigate({ search: {}, replace: true })}
            >
              {t('Clear filters')}
            </Button>
          ) : undefined
        }
      />
    )
  } else {
    content = (
      <>
        <CallList records={records} now={now} onOpen={setOpened} />
        {pages > 1 && (
          <nav
            aria-label={t('Page')}
            className='flex items-center justify-between gap-3'
          >
            <span className='text-muted-foreground text-sm'>
              {t('Page {{current}} of {{total}}', {
                current: page,
                total: pages,
              })}
            </span>
            <span className='flex gap-2'>
              <Button
                type='button'
                variant='outline'
                disabled={page <= 1}
                onClick={() => change({ page: page - 1 })}
              >
                {t('Previous page')}
              </Button>
              <Button
                type='button'
                variant='outline'
                disabled={page >= pages}
                onClick={() => change({ page: page + 1 })}
              >
                {t('Next page')}
              </Button>
            </span>
          </nav>
        )}
      </>
    )
  }

  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>{t('Call records')}</SectionPageLayout.Title>
      <SectionPageLayout.Actions>
        <CallExport search={search} />
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        <div className='space-y-4'>
          {counts && (
            <p className='text-muted-foreground text-sm'>
              {[
                t('{{count}} calls', { count: counts.total }),
                t('{{count}} succeeded', { count: counts.success }),
                !narrowed &&
                  spend.data &&
                  t('{{amount}} spent', {
                    amount: formatWorkCost(spend.data.quota),
                  }),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
          <Tabs
            value={search.status ?? 'all'}
            onValueChange={(value) =>
              change({
                status: value === 'all' ? undefined : (value as CallStatus),
              })
            }
          >
            <TabsList className='max-w-full justify-start overflow-x-auto'>
              <TabsTrigger value='all'>
                {t('All')} {counts?.total}
              </TabsTrigger>
              {CALL_STATUSES.map((status) => (
                <TabsTrigger key={status} value={status}>
                  {t(CALL_STATUS_LABELS[status])} {counts?.[status]}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <CallFilters search={search} summary={counts} onChange={change} />
          {content}
        </div>
        <CallDetails record={shown} now={now} onClose={() => setOpened(null)} />
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
