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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { AccountRow } from '@/features/account/components/account-row'

import { ChangePasswordDialog } from './dialogs/change-password-dialog'
import { DeleteAccountDialog } from './dialogs/delete-account-dialog'

type AccountActionProps = {
  action: 'password' | 'delete'
  username: string
  hasPassword?: boolean
  onUpdate?: () => void
}

export function AccountAction(props: AccountActionProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const isDelete = props.action === 'delete'
  let title = t('Delete Account')
  if (!isDelete) {
    title = t(props.hasPassword === false ? 'Set Password' : 'Change Password')
  }
  const button = (
    <Button
      type='button'
      size='sm'
      variant={isDelete ? 'destructive' : 'outline'}
      onClick={() => setOpen(true)}
    >
      {title}
    </Button>
  )
  return (
    <>
      {isDelete ? (
        <div className='py-4'>{button}</div>
      ) : (
        <AccountRow
          title={t('Password')}
          description={
            props.hasPassword === false ? t('Not set') : t('Password set')
          }
        >
          {button}
        </AccountRow>
      )}
      {props.action === 'password' && (
        <ChangePasswordDialog
          open={open}
          onOpenChange={setOpen}
          username={props.username}
          hasPassword={props.hasPassword}
          onSuccess={props.onUpdate}
        />
      )}
      {props.action === 'delete' && (
        <DeleteAccountDialog
          open={open}
          onOpenChange={setOpen}
          username={props.username}
        />
      )}
    </>
  )
}
