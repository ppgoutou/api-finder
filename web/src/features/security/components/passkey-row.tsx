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
import { Loader2 } from 'lucide-react'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { AccountRow } from '@/features/account/components/account-row'
import { usePasskeyManagement } from '@/features/auth/passkey'
import {
  SecureVerificationDialog,
  useSecureVerification,
} from '@/features/auth/secure-verification'
import { toIntlLocale } from '@/i18n/languages'
import { formatTimestampRelative } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { AuthOperationError } from '@/lib/secure-verification'

export function PasskeyRow() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const {
    status,
    statusError,
    fetchStatus,
    loading,
    registering,
    removing,
    supported,
    enabled,
    lastUsed,
    register,
    remove,
  } = usePasskeyManagement()

  const verification = useSecureVerification()

  const handleRegister = useCallback(async () => {
    if (registering || removing || verification.isActive) return
    const proof = await verification.requestVerification({
      scope: 'passkey.register',
    })
    if (!proof) return
    try {
      await register(proof.proof_token)
      toast.success(t('Passkey registered successfully'))
    } catch (error) {
      const failure = AuthOperationError.from(error)
      if (failure.code !== 'AUTH_CANCELLED') handleServerError(failure)
    }
  }, [register, registering, removing, t, verification])

  const handleRemove = useCallback(async () => {
    if (registering || removing || verification.isActive) return
    setConfirmOpen(false)
    const proof = await verification.requestVerification({
      scope: 'passkey.delete',
    })
    if (!proof) return
    try {
      await remove(proof.proof_token)
      toast.success(t('Passkey removed successfully'))
    } catch (error) {
      const failure = AuthOperationError.from(error)
      if (failure.code !== 'AUTH_CANCELLED') handleServerError(failure)
    }
  }, [registering, remove, removing, t, verification])

  if (loading) {
    return (
      <AccountRow title={t('Passkey')} description={t('Loading...')}>
        <Skeleton className='h-8 w-20' />
      </AccountRow>
    )
  }

  if (statusError) {
    return (
      <AccountRow
        title={t('Passkey')}
        description={<span role='alert'>{t(statusError)}</span>}
      >
        <Button
          size='sm'
          variant='outline'
          aria-label={`${t('Retry')}: ${t('Passkey')}`}
          onClick={() => void fetchStatus()}
        >
          {t('Retry')}
        </Button>
      </AccountRow>
    )
  }

  const formattedLastUsed =
    lastUsed && !Number.isNaN(Date.parse(lastUsed))
      ? formatTimestampRelative(Date.parse(lastUsed), 'milliseconds', locale)
      : t('Not used yet')

  let description = t(
    'Sign in with your fingerprint, face or device passcode, no password needed'
  )
  if (enabled) {
    description = `${t('Enabled')} · ${t('Last used:')} ${formattedLastUsed}`
    if (status?.backup_eligible && !status.backup_state) {
      description += ` · ${t('Not backed up')}`
    }
  } else if (!supported) {
    description = t(
      'This browser or device cannot add a passkey. Try a phone or computer with a fingerprint, face or device passcode.'
    )
  }

  return (
    <>
      <AccountRow title={t('Passkey')} description={description}>
        {enabled ? (
          <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
            <AlertDialogTrigger
              render={
                <Button size='sm' variant='outline' disabled={removing} />
              }
            >
              {removing && <Loader2 className='size-4 animate-spin' />}
              {t('Remove Passkey')}
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t('Remove Passkey?')}</AlertDialogTitle>
                <AlertDialogDescription>
                  {t(
                    'Removing Passkey will require you to sign in with your password next time. You can re-register anytime.'
                  )}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={removing}>
                  {t('Cancel')}
                </AlertDialogCancel>
                <AlertDialogAction
                  variant='destructive'
                  disabled={removing}
                  onClick={(event) => {
                    event.preventDefault()
                    handleRemove()
                  }}
                >
                  {t('Remove')}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ) : (
          <Button
            size='sm'
            variant='outline'
            onClick={handleRegister}
            disabled={!supported || registering || verification.isActive}
          >
            {registering && <Loader2 className='size-4 animate-spin' />}
            {t('Enable Passkey')}
          </Button>
        )}
      </AccountRow>

      <SecureVerificationDialog {...verification.dialogProps} />
    </>
  )
}
