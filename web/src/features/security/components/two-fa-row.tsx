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
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { AccountRow } from '@/features/account/components/account-row'
import { SecureVerificationDialog } from '@/features/auth/secure-verification'
import { useDialogs } from '@/hooks/use-dialog'

import { useTwoFA } from '../hooks/use-two-fa'
import { useTwoFASetup } from '../hooks/use-two-fa-setup'
import { TwoFABackupDialog } from './dialogs/two-fa-backup-dialog'
import { TwoFADisableDialog } from './dialogs/two-fa-disable-dialog'
import { TwoFASetupDialog } from './dialogs/two-fa-setup-dialog'

// ============================================================================
// Two-Factor Authentication Row
// ============================================================================

type DialogKey = 'disable' | 'backup'

export function TwoFARow() {
  const { t } = useTranslation()
  const { status, loading, error, refetch } = useTwoFA(true)
  const dialogs = useDialogs<DialogKey>()
  const setup = useTwoFASetup(refetch)

  const title = t('Two-Factor Authentication')
  if (loading) {
    return (
      <AccountRow title={title} description={t('Loading...')}>
        <Skeleton className='h-8 w-20' />
      </AccountRow>
    )
  }

  if (error) {
    return (
      <AccountRow
        title={title}
        description={<span role='alert'>{t(error)}</span>}
      >
        <Button
          size='sm'
          variant='outline'
          aria-label={`${t('Retry')}: ${title}`}
          onClick={() => void refetch()}
        >
          {t('Retry')}
        </Button>
      </AccountRow>
    )
  }

  let description = t('Asks for a code from your phone each time you sign in')
  if (status.enabled) {
    description = `${t('Enabled')} · ${t('Backup codes remaining: {{count}}', {
      count: status.backup_codes_remaining,
    })}`
  }
  if (status.locked) description = `${t('Locked')} · ${description}`

  return (
    <>
      <AccountRow title={title} description={description}>
        {status.enabled ? (
          <>
            <Button
              size='sm'
              variant='outline'
              onClick={() => dialogs.open('backup')}
            >
              {t('Regenerate Backup Codes')}
            </Button>
            <Button
              size='sm'
              variant='outline'
              onClick={() => dialogs.open('disable')}
            >
              {t('Disable 2FA')}
            </Button>
          </>
        ) : (
          <Button
            size='sm'
            variant='outline'
            aria-label={`${t('Enable')}: ${title}`}
            onClick={setup.start}
            disabled={setup.active}
          >
            {t('Enable')}
          </Button>
        )}
      </AccountRow>

      {/* Dialogs */}
      <SecureVerificationDialog {...setup.verificationDialogProps} />
      <TwoFASetupDialog
        key={setup.setupDialogProps.setupData?.flow_token ?? 'initializing'}
        {...setup.setupDialogProps}
      />

      <TwoFADisableDialog
        open={dialogs.isOpen('disable')}
        onOpenChange={(open) =>
          open ? dialogs.open('disable') : dialogs.close('disable')
        }
        onSuccess={refetch}
      />

      <TwoFABackupDialog
        open={dialogs.isOpen('backup')}
        onOpenChange={(open) =>
          open ? dialogs.open('backup') : dialogs.close('backup')
        }
        onSuccess={refetch}
      />
    </>
  )
}
