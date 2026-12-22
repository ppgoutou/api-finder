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
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { buttonVariants } from '@/components/ui/button'

import { AuthLayout } from '../auth-layout'
import { AuthPageHeader } from '../components/auth-page-header'
import { ForgotPasswordForm } from './components/forgot-password-form'

export function ForgotPassword() {
  const { t } = useTranslation()
  const [sent, setSent] = useState(false)
  return (
    <AuthLayout>
      <div className='w-full space-y-6'>
        <AuthPageHeader
          title={sent ? t('Check your inbox') : t('Forgot password')}
          description={
            sent
              ? t(
                  'If this email has an account, a reset email will arrive within a few minutes. The link is valid for 10 minutes.'
                )
              : t(
                  'Enter the email you signed up with and we will send you a reset email.'
                )
          }
        />
        <ForgotPasswordForm sent={sent} onSentChange={setSent} />
        <Link
          to='/sign-in'
          className={buttonVariants({ variant: 'link', className: 'w-full' })}
        >
          {t('Back to login')}
        </Link>
      </div>
    </AuthLayout>
  )
}
