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
import { useMutation } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { AccountRow } from '@/features/account/components/account-row'
import { getCurrencyDisplay } from '@/lib/currency'
import {
  getEditableQuotaStep,
  parseQuotaFromDollars,
  quotaUnitsToEditableAmount,
} from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { ROLE } from '@/lib/roles'
import { createServerError } from '@/lib/server-error-message'

import { updateUserSettings } from '../api'
import { normalizeUserSettings } from '../lib/user-settings'
import type { UpdateUserSettingsRequest, UserProfile } from '../types'

interface NotificationRowsProps {
  profile: UserProfile
  onUpdate: () => void
}

/** Low-balance reminder settings. Each one saves when the user leaves it. */
export function NotificationRows(props: NotificationRowsProps) {
  const { t } = useTranslation()
  const isAdmin = props.profile.role >= ROLE.ADMIN
  const saved = normalizeUserSettings(
    props.profile.setting,
    props.profile.default_quota_warning_threshold
  )
  const savedAmount = String(
    quotaUnitsToEditableAmount(saved.quota_warning_threshold)
  )
  const [amount, setAmount] = useState(savedAmount)
  const [email, setEmail] = useState(saved.notification_email)
  const [error, setError] = useState<'amount' | 'email' | null>(null)
  const { meta } = getCurrencyDisplay()

  useEffect(() => setAmount(savedAmount), [savedAmount])
  useEffect(
    () => setEmail(saved.notification_email),
    [saved.notification_email]
  )

  const save = useMutation({
    mutationFn: async (change: UpdateUserSettingsRequest) => {
      const response = await updateUserSettings({
        ...change,
        // Email is the only reminder method offered to users.
        notify_type: 'email',
      })
      if (!response.success) {
        throw createServerError(response, t('Failed to update settings'))
      }
    },
    onSuccess: () => {
      toast.success(t('Settings updated successfully'))
      props.onUpdate()
    },
    onError: (failure) =>
      handleServerError(failure, t('Failed to update settings')),
  })

  function saveAmount() {
    if (amount === savedAmount) {
      setError(null)
      return
    }
    const threshold = parseQuotaFromDollars(Number(amount))
    if (!amount.trim() || threshold <= 0) {
      setError('amount')
      return
    }
    setError(null)
    save.mutate({ quota_warning_threshold: threshold })
  }

  function saveEmail(input: HTMLInputElement) {
    if (!input.validity.valid) {
      setError('email')
      return
    }
    setError(null)
    if (email.trim() !== saved.notification_email) {
      save.mutate({ notification_email: email.trim() })
    }
  }

  return (
    <>
      <AccountRow
        htmlFor='balance-reminder'
        title={t('Balance reminder')}
        description={
          error === 'amount' ? (
            <span role='alert' className='text-destructive'>
              {t('Enter an amount above 0')}
            </span>
          ) : (
            t('Emails you when your balance drops below this amount')
          )
        }
      >
        {meta.kind !== 'tokens' && (
          <span className='text-muted-foreground text-sm'>{meta.symbol}</span>
        )}
        <Input
          id='balance-reminder'
          type='number'
          min={0}
          step={getEditableQuotaStep()}
          className='w-28'
          value={amount}
          aria-invalid={error === 'amount'}
          disabled={save.isPending}
          onChange={(event) => setAmount(event.target.value)}
          onBlur={saveAmount}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur()
          }}
        />
      </AccountRow>
      <AccountRow
        htmlFor='reminder-email'
        title={t('Reminder email')}
        description={
          error === 'email' ? (
            <span role='alert' className='text-destructive'>
              {t('Please enter a valid email address')}
            </span>
          ) : (
            t('Leave empty to use your account email')
          )
        }
      >
        <Input
          id='reminder-email'
          type='email'
          className='w-60 max-w-full'
          value={email}
          placeholder={props.profile.email || 'name@example.com'}
          aria-invalid={error === 'email'}
          disabled={save.isPending}
          onChange={(event) => setEmail(event.target.value)}
          onBlur={(event) => saveEmail(event.currentTarget)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur()
          }}
        />
      </AccountRow>
      {isAdmin && (
        <AccountRow
          htmlFor='upstream-model-updates'
          title={t('Receive Upstream Model Update Notifications')}
          description={t(
            'Admins only. Emails you a summary when the scheduled check finds changed models or fails.'
          )}
        >
          <Switch
            id='upstream-model-updates'
            checked={saved.upstream_model_update_notify_enabled}
            disabled={save.isPending}
            onCheckedChange={(checked) =>
              save.mutate({ upstream_model_update_notify_enabled: checked })
            }
          />
        </AccountRow>
      )}
    </>
  )
}
