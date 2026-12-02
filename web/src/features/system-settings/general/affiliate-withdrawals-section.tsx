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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { CopyButton } from '@/components/copy-button'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AffiliatePager } from '@/features/wallet/components/affiliate-pager'
import { AFFILIATE_WITHDRAWAL_METHOD_LABELS } from '@/features/wallet/lib'
import type { AffiliateWithdrawal } from '@/features/wallet/types'
import { api } from '@/lib/api'
import { formatQuota, formatTimestampToDate } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { requireServerSuccess } from '@/lib/server-error-message'

import { SettingsSection } from '../components/settings-section'

type AdminWithdrawal = AffiliateWithdrawal & {
  user_id: number
  username: string
  email: string
}

type StatusFilter = 'pending' | 'paid' | 'rejected'

const PAGE_SIZE = 20
const QUERY_KEY = ['affiliate-withdrawals-admin']

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'pending', label: 'Waiting to pay' },
  { value: 'paid', label: 'Paid' },
  { value: 'rejected', label: 'Declined' },
]

/**
 * Cash withdrawals of commission balance. The administrator sends the money
 * outside the site, then marks the request paid; declining returns the
 * amount to the inviter's commission balance.
 */
export function AffiliateWithdrawalsSection() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<StatusFilter>('pending')
  const [page, setPage] = useState(1)
  const [acting, setActing] = useState<{
    withdrawal: AdminWithdrawal
    paid: boolean
  } | null>(null)
  const [note, setNote] = useState('')

  const list = useQuery({
    queryKey: [...QUERY_KEY, status, page],
    queryFn: async () => {
      const res = await api.get('/api/aff_withdrawal', {
        params: { status, p: page, page_size: PAGE_SIZE },
      })
      return requireServerSuccess(res.data).data as {
        items: AdminWithdrawal[]
        total: number
      }
    },
    placeholderData: (previous) => previous,
  })

  const process = useMutation({
    mutationFn: async (input: { id: number; paid: boolean; note: string }) => {
      const action = input.paid ? 'pay' : 'reject'
      const res = await api.post(`/api/aff_withdrawal/${input.id}/${action}`, {
        note: input.note,
      })
      requireServerSuccess(res.data)
    },
    onSuccess: (_data, input) => {
      toast.success(input.paid ? t('Marked as paid') : t('Withdrawal declined'))
      setActing(null)
      setNote('')
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY })
    },
    onError: (error) => handleServerError(error),
  })

  const items = list.data?.items ?? []
  const total = list.data?.total ?? 0

  return (
    <SettingsSection title={t('Cash withdrawals')}>
      <div className='space-y-3'>
        <p className='text-muted-foreground text-sm'>
          {t(
            'Send the money to the account shown, then mark the request as paid. Declining returns the amount to the inviter commission balance.'
          )}
        </p>
        <div className='flex flex-wrap gap-2'>
          {STATUS_FILTERS.map((filter) => (
            <Button
              key={filter.value}
              type='button'
              size='sm'
              variant={status === filter.value ? 'default' : 'outline'}
              aria-pressed={status === filter.value}
              onClick={() => {
                setStatus(filter.value)
                setPage(1)
              }}
            >
              {t(filter.label)}
            </Button>
          ))}
        </div>

        {items.length === 0 ? (
          <p className='text-muted-foreground text-sm'>
            {t('No withdrawals here')}
          </p>
        ) : (
          <ul className='divide-y rounded-lg border'>
            {items.map((withdrawal) => (
              <li
                key={withdrawal.id}
                className='flex flex-wrap items-center justify-between gap-3 p-3'
              >
                <div className='min-w-0 space-y-1'>
                  <div className='flex flex-wrap items-center gap-2'>
                    <span className='font-semibold tabular-nums'>
                      {formatQuota(withdrawal.quota)}
                    </span>
                    <StatusBadge
                      label={t(
                        AFFILIATE_WITHDRAWAL_METHOD_LABELS[withdrawal.method]
                      )}
                      variant='info'
                      copyable={false}
                    />
                    <span className='text-muted-foreground text-xs'>
                      {withdrawal.username || withdrawal.email} · {t('User ID')}
                      : {withdrawal.user_id} ·{' '}
                      {formatTimestampToDate(withdrawal.created_at)}
                    </span>
                  </div>
                  <div className='text-muted-foreground flex min-w-0 items-center gap-1 text-xs'>
                    <span className='shrink-0'>{t('Payout account')}:</span>
                    <span className='truncate font-mono'>
                      {withdrawal.account}
                    </span>
                    <CopyButton value={withdrawal.account} />
                    {withdrawal.account_name ? (
                      <span className='shrink-0'>
                        · {withdrawal.account_name}
                      </span>
                    ) : null}
                  </div>
                  {withdrawal.admin_note ? (
                    <div className='text-muted-foreground text-xs'>
                      {t('Note')}: {withdrawal.admin_note}
                    </div>
                  ) : null}
                </div>
                {withdrawal.status === 'pending' ? (
                  <div className='flex gap-2'>
                    <Button
                      type='button'
                      size='sm'
                      variant='outline'
                      onClick={() => setActing({ withdrawal, paid: false })}
                    >
                      {t('Decline')}
                    </Button>
                    <Button
                      type='button'
                      size='sm'
                      onClick={() => setActing({ withdrawal, paid: true })}
                    >
                      {t('Mark as paid')}
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        <AffiliatePager
          page={page}
          totalPages={Math.max(1, Math.ceil(total / PAGE_SIZE))}
          onPageChange={setPage}
        />
      </div>

      <ConfirmDialog
        open={acting !== null}
        onOpenChange={(open) => {
          if (!open) setActing(null)
        }}
        title={
          acting?.paid
            ? t('Mark this withdrawal as paid?')
            : t('Decline this withdrawal?')
        }
        desc={
          acting?.paid
            ? t('Only do this after you have sent {{quota}} to the account.', {
                quota: formatQuota(acting.withdrawal.quota),
              })
            : t('{{quota}} goes back to the inviter commission balance.', {
                quota: formatQuota(acting?.withdrawal.quota ?? 0),
              })
        }
        confirmText={acting?.paid ? t('Mark as paid') : t('Decline')}
        destructive={acting !== null && !acting.paid}
        isLoading={process.isPending}
        handleConfirm={() => {
          if (acting) {
            process.mutate({
              id: acting.withdrawal.id,
              paid: acting.paid,
              note,
            })
          }
        }}
      >
        <div className='grid gap-1.5'>
          <Label htmlFor='aff-withdrawal-note'>
            {acting?.paid
              ? t('Note, such as the transfer reference')
              : t('Reason, shown to the inviter')}
          </Label>
          <Input
            id='aff-withdrawal-note'
            maxLength={255}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </div>
      </ConfirmDialog>
    </SettingsSection>
  )
}
