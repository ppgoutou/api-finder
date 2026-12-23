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
import { Invoice01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { formatCurrencyFromUSD } from '@/lib/currency'
import { formatQuota, formatTimestampToDate } from '@/lib/format'
import { cn } from '@/lib/utils'

import { getUserBillingHistory, isApiSuccess } from '../api'
import {
  RECENT_TOPUPS_QUERY_KEY,
  WALLET_HEADER_ACTION_CLASS,
  WALLET_SURFACE_CLASS,
} from '../constants'
import { getPaymentMethodName, getStatusConfig } from '../lib/billing'
import { getPaymentIcon } from '../lib/ui'
import type { TopupRecord } from '../types'

/** Stripe and USDT orders credit their USD money; others their amount. */
function getRecordCredit(record: TopupRecord) {
  if (record.payment_method === 'stripe' || record.payment_method === 'usdt') {
    return formatCurrencyFromUSD(record.money, {
      digitsLarge: 2,
      digitsSmall: 2,
      abbreviate: false,
    })
  }
  return formatQuota(record.amount)
}

interface RecentTopupsCardProps {
  onOpenBilling: () => void
}

/**
 * The viewer's last three orders in one row, with the full history a click
 * away. Hidden until there is at least one order.
 */
export function RecentTopupsCard(props: RecentTopupsCardProps) {
  const { t } = useTranslation()
  const { data } = useQuery({
    queryKey: RECENT_TOPUPS_QUERY_KEY,
    queryFn: async () => {
      const response = await getUserBillingHistory(1, 3)
      return isApiSuccess(response) ? (response.data?.items ?? []) : []
    },
    staleTime: 60 * 1000,
    meta: { errorToast: false },
  })
  const records = data ?? []
  if (records.length === 0) return null

  return (
    <section
      aria-labelledby='wallet-recent-topups'
      className={cn(
        'bg-card rounded-card border p-4 sm:p-5',
        WALLET_SURFACE_CLASS
      )}
    >
      <div className='flex items-center justify-between gap-3'>
        <h2
          id='wallet-recent-topups'
          className='flex items-center gap-2.5 text-base font-semibold'
        >
          <span className='bg-muted rounded-control flex size-8 items-center justify-center'>
            <HugeiconsIcon
              icon={Invoice01Icon}
              className='size-4'
              aria-hidden
            />
          </span>
          {t('Recent top-ups')}
        </h2>
        <Button
          variant='ghost'
          size='sm'
          onClick={props.onOpenBilling}
          className={WALLET_HEADER_ACTION_CLASS}
        >
          {t('View all')}
        </Button>
      </div>
      <ul className='mt-3 grid gap-2.5 md:grid-cols-3'>
        {records.map((record) => {
          const status = getStatusConfig(record.status)
          return (
            <li
              key={record.id}
              className='bg-muted/50 rounded-control flex min-w-0 items-center gap-3 border px-3 py-2.5'
            >
              <span className='bg-card flex size-8 shrink-0 items-center justify-center rounded-full border'>
                {getPaymentIcon(record.payment_method, 'h-4 w-4')}
              </span>
              <span className='min-w-0 flex-1'>
                <span className='block truncate text-sm font-semibold tabular-nums'>
                  {record.video_cards
                    ? t('{{count}} video cards', { count: record.video_cards })
                    : getRecordCredit(record)}
                </span>
                <span className='text-muted-foreground block truncate text-xs'>
                  {getPaymentMethodName(record.payment_method, t)} ·{' '}
                  {formatTimestampToDate(record.create_time).slice(0, 16)}
                </span>
              </span>
              <StatusBadge
                label={t(status.label)}
                variant={status.variant}
                size='sm'
                copyable={false}
              />
            </li>
          )
        })}
      </ul>
    </section>
  )
}
