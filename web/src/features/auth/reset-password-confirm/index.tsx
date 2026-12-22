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
import { zodResolver } from '@hookform/resolvers/zod'
import { Link } from '@tanstack/react-router'
import { Loader2 } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import type { z } from 'zod'

import { PasswordInput } from '@/components/password-input'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { resetPassword } from '@/features/auth/api'
import { resetPasswordFormSchema } from '@/features/auth/constants'
import { handleServerError } from '@/lib/handle-server-error'
import { AuthOperationError } from '@/lib/secure-verification'
import { createServerError } from '@/lib/server-error-message'

import { AuthLayout } from '../auth-layout'
import { AuthPageHeader } from '../components/auth-page-header'

export type ResetPasswordSearchParams = {
  email?: string
  token?: string
}

const LINK_INVALID = 'Password reset link is invalid or has expired'

/** Where a reset mail leads: the user types their own new password. */
export function ResetPasswordConfirm(props: ResetPasswordSearchParams) {
  const { t } = useTranslation()
  const [done, setDone] = useState(false)
  const [linkInvalid, setLinkInvalid] = useState(!props.email || !props.token)
  const form = useForm<z.infer<typeof resetPasswordFormSchema>>({
    resolver: zodResolver(resetPasswordFormSchema),
    defaultValues: { password: '', confirmPassword: '' },
  })
  const saving = form.formState.isSubmitting

  async function onSubmit(values: z.infer<typeof resetPasswordFormSchema>) {
    if (!props.email || !props.token) return
    try {
      const res = await resetPassword({
        email: props.email,
        token: props.token,
        password: values.password,
      })
      if (res.success) {
        form.reset()
        setDone(true)
      } else if (res.message === LINK_INVALID) {
        setLinkInvalid(true)
      } else {
        handleServerError(createServerError(res, t('Request failed')))
      }
    } catch (error) {
      handleServerError(AuthOperationError.from(error))
    }
  }

  if (done) {
    return (
      <AuthLayout>
        <div className='w-full space-y-6'>
          <AuthPageHeader
            title={t('New password saved')}
            description={t(
              'Every device was signed out. Sign in with your new password.'
            )}
          />
          <Link
            to='/sign-in'
            replace
            className={buttonVariants({ className: 'w-full' })}
          >
            {t('Go to sign in')}
          </Link>
        </div>
      </AuthLayout>
    )
  }

  if (linkInvalid) {
    return (
      <AuthLayout>
        <div className='w-full space-y-6'>
          <AuthPageHeader
            title={t('This link no longer works')}
            description={t(
              'It may have expired or been used. Open the link in your email again, or request a new one.'
            )}
          />
          <Link
            to='/forgot-password'
            className={buttonVariants({ className: 'w-full' })}
          >
            {t('Send a new link')}
          </Link>
          <BackToSignIn />
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout>
      <div className='w-full space-y-6'>
        <AuthPageHeader
          title={t('Set a new password')}
          description={t('Resetting the password for {{email}}.', {
            email: props.email,
          })}
        />
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className='grid gap-4'
            noValidate
          >
            {/* Tells a password manager which account to update. */}
            <input
              type='text'
              name='username'
              autoComplete='username'
              value={props.email}
              readOnly
              hidden
            />
            <FormField
              control={form.control}
              name='password'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('New password')}</FormLabel>
                  <FormControl>
                    <PasswordInput
                      {...field}
                      autoComplete='new-password'
                      placeholder={t('8 to 128 characters')}
                      disabled={saving}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name='confirmPassword'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Enter it again')}</FormLabel>
                  <FormControl>
                    <PasswordInput
                      {...field}
                      autoComplete='new-password'
                      placeholder={t('Both must match')}
                      disabled={saving}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button type='submit' className='mt-1 w-full' disabled={saving}>
              {saving && <Loader2 className='animate-spin' />}
              {t('Save new password')}
            </Button>
          </form>
        </Form>
        <BackToSignIn />
      </div>
    </AuthLayout>
  )
}

function BackToSignIn() {
  const { t } = useTranslation()
  return (
    <Link
      to='/sign-in'
      replace
      className={buttonVariants({ variant: 'link', className: 'w-full' })}
    >
      {t('Back to login')}
    </Link>
  )
}
