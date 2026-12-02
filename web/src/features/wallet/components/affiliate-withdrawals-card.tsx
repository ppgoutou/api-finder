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
import { Banknote } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@/components/empty-state'
import { StatusBadge } from '@/components/status-badge'
import { Skeleton } from '@/components/ui/skeleton'
import { formatQuota, formatTimestampToDate } from '@/lib/format'
import { cn } from '@/lib/utils'

import { AFFILIATE_PAGE_SIZE, useAffiliateWithdrawals } from '../hooks'
import { AFFILIATE_WITHDRAWAL_METHOD_LABELS } from '../lib'
import type { AffiliateWithdrawal } from '../types'
import { AffiliatePager } from './affiliate-pager'

/** The caller's cash withdrawals of commission balance, newest first. */
export function AffiliateWithdrawalsCard() {
  const { t } = useTranslation()
  const [page, setPage] = useState(1)
  const { data, isLoading } = useAffiliateWithdrawals(page)
  const items = data?.items ?? []
  const total = data?.total ?? 0

  const statusBadge = (withdrawal: AffiliateWithdrawal) => {
    if (withdrawal.status === 'paid') {
      return { label: t('Paid'), variant: 'success' as const }
    }
    if (withdrawal.status === 'rejected') {
      return { label: t('Declined'), variant: 'neutral' as const }
    }
    return { label: t('Processing'), variant: 'warning' as const }
  }

  let body = (
    <ul>
      {items.map((withdrawal) => {
        const badge = statusBadge(withdrawal)
        return (
          <li
            key={withdrawal.id}
            className='flex items-center justify-between gap-3 py-3'
          >
            <div className='min-w-0'>
              <div className='truncate text-sm font-medium'>
                {t(AFFILIATE_WITHDRAWAL_METHOD_LABELS[withdrawal.method])} ·{' '}
                {withdrawal.account}
              </div>
              <div className='text-muted-foreground text-body-sm mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums'>
                {formatTimestampToDate(withdrawal.created_at)}
                <StatusBadge
                  label={badge.label}
                  variant={badge.variant}
                  type='badge'
                  copyable={false}
                  className='font-normal'
                />
                {withdrawal.admin_note ? (
                  <span className='truncate'>{withdrawal.admin_note}</span>
                ) : null}
              </div>
            </div>
            <span
              className={cn(
                'shrink-0 text-body-lg font-semibold tabular-nums',
                withdrawal.status === 'rejected' &&
                  'text-muted-foreground font-normal line-through'
              )}
            >
              {formatQuota(withdrawal.quota)}
            </span>
          </li>
        )
      })}
    </ul>
  )
  if (isLoading) {
    body = (
      <div className='space-y-3 py-2'>
        <Skeleton className='h-10' />
      </div>
    )
  } else if (items.length === 0) {
    body = (
      <EmptyState
        icon={Banknote}
        title={t('No withdrawals yet')}
        className='min-h-[140px]'
      />
    )
  }

  return (
    <section className='min-w-0 p-4 sm:p-6'>
      <h3 className='mb-2 text-base font-semibold'>{t('Withdrawals')}</h3>
      {body}
      <AffiliatePager
        page={page}
        totalPages={Math.max(1, Math.ceil(total / AFFILIATE_PAGE_SIZE))}
        onPageChange={setPage}
      />
    </section>
  )
}
