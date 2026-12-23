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
import { toast } from 'sonner'

import type { AdminUserManageAction } from '@/features/auth/secure-verification'
import { handleServerError } from '@/lib/handle-server-error'
import { AuthOperationError } from '@/lib/secure-verification'

import { manageUser, resetUserPasskey, resetUserTwoFA } from '../api'
import { useUsers } from '../components/users-provider'
import { ERROR_MESSAGES } from '../constants'
import { getUserActionMessage } from '../lib'
import type { ApiResponse, User } from '../types'

const MANAGE_ACTION_TITLES: Record<AdminUserManageAction, string> = {
  disable: 'Verify to disable user',
  enable: 'Verify to enable user',
  promote: 'Verify to promote user',
  demote: 'Verify to demote user',
}

/** Account changes that need the administrator to confirm their identity. */
export function useUserAccountActions(user: User) {
  const { t } = useTranslation()
  const { requestVerification, triggerRefresh } = useUsers()

  const description = t(
    'Confirm your identity before changing the account {{username}}.',
    { username: user.username }
  )

  const run = async (options: {
    verification: Parameters<typeof requestVerification>[0]
    request: (proofToken: string) => Promise<ApiResponse<unknown>>
    success: string
    failure: string
  }) => {
    try {
      const proof = await requestVerification(options.verification)
      if (!proof) return
      const result = await options.request(proof.proof_token)
      if (result.success) {
        toast.success(options.success)
        triggerRefresh()
      } else {
        handleServerError(result, options.failure)
      }
    } catch (error) {
      handleServerError(
        AuthOperationError.from(error),
        t(ERROR_MESSAGES.UNEXPECTED)
      )
    }
  }

  return {
    manage: (action: AdminUserManageAction) =>
      run({
        verification: {
          scope: 'admin.user.manage',
          context: { user_id: user.id, action },
          title: t(MANAGE_ACTION_TITLES[action]),
          description,
        },
        request: (proofToken) => manageUser(user.id, action, proofToken),
        success: t(getUserActionMessage(action)),
        failure: t('Failed to {{action}} user', { action }),
      }),
    resetPasskey: () =>
      run({
        verification: {
          scope: 'admin.user.passkey.reset',
          context: { user_id: user.id },
          title: t('Verify to reset Passkey'),
          description,
        },
        request: (proofToken) => resetUserPasskey(user.id, proofToken),
        success: t('Passkey reset successfully'),
        failure: t('Failed to reset Passkey'),
      }),
    resetTwoFA: () =>
      run({
        verification: {
          scope: 'admin.user.2fa.disable',
          context: { user_id: user.id },
          title: t('Verify to reset 2FA'),
          description,
        },
        request: (proofToken) => resetUserTwoFA(user.id, proofToken),
        success: t('Two-factor authentication reset'),
        failure: t('Failed to reset 2FA'),
      }),
  }
}
