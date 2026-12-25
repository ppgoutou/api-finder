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
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { CopyButton } from '@/components/copy-button'
import {
  sideDrawerContentClassName,
  sideDrawerFormClassName,
  sideDrawerHeaderClassName,
} from '@/components/drawer-layout'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { AccountRow } from '@/features/account/components/account-row'
import { UserSubscriptionsDialog } from '@/features/subscriptions/components/dialogs/user-subscriptions-dialog'
import { BillingHistoryDialog } from '@/features/wallet/components/dialogs/billing-history-dialog'
import { useShortTime } from '@/hooks/use-short-time'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber, formatQuota } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'

import { getUser, getUserOAuthBindings } from '../api'
import {
  SIGN_IN_FIELDS,
  USER_ROLE,
  USER_ROLES,
  USER_STATUS,
} from '../constants'
import { useUserAccountActions } from '../hooks/use-user-account-actions'
import { formatRegisterCountry } from '../lib'
import type { User } from '../types'
import { UserBindingDialog } from './dialogs/user-binding-dialog'
import { useUsers } from './users-provider'

/** Everything an administrator can see and do about one account. */
export function UserDetailDrawer() {
  const { open, detailUser, setDetailUser, refreshTrigger } = useUsers()
  const detail = useQuery({
    queryKey: ['users', 'detail', detailUser?.id, refreshTrigger],
    queryFn: async () =>
      requireServerSuccess(await getUser(detailUser?.id ?? 0)).data ?? null,
    enabled: detailUser !== null,
    // Keep the last known values of this user while a change reloads them.
    placeholderData: (previous) =>
      previous?.id === detailUser?.id ? previous : undefined,
  })
  const user = detail.data ?? detailUser

  return (
    // The edit form replaces the detail and hands back to it when it closes.
    <Sheet
      open={detailUser !== null && open !== 'update'}
      onOpenChange={(isOpen) => !isOpen && setDetailUser(null)}
    >
      <SheetContent className={sideDrawerContentClassName('sm:max-w-[560px]')}>
        {user && <UserDetail user={user} loaded={detail.data != null} />}
      </SheetContent>
    </Sheet>
  )
}

function UserDetail(props: { user: User; loaded: boolean }) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const time = useShortTime()
  const { setOpen, setCurrentRow } = useUsers()
  const [paymentsOpen, setPaymentsOpen] = useState(false)
  const { user } = props

  const openFor = (dialog: 'update' | 'quota') => {
    setCurrentRow(user)
    setOpen(dialog)
  }

  return (
    <>
      <SheetHeader className={sideDrawerHeaderClassName()}>
        <SheetTitle>{user.username}</SheetTitle>
        <SheetDescription>
          {[
            `ID ${user.id}`,
            formatRegisterCountry(user.register_country ?? undefined, locale),
            user.register_ip,
            user.created_at &&
              t('Signed up {{date}}', { date: time.day(user.created_at) }),
            user.last_login_at &&
              t('Last login {{time}}', {
                time: time.moment(user.last_login_at),
              }),
          ]
            .filter(Boolean)
            .join(' · ')}
        </SheetDescription>
      </SheetHeader>
      <div className={sideDrawerFormClassName()}>
        <div className='space-y-4'>
          <dl className='grid grid-cols-3 gap-2'>
            <Figure label={t('Balance')} value={formatQuota(user.quota)} />
            <Figure
              label={t('Used amount')}
              value={formatQuota(user.used_quota)}
            />
            <Figure
              label={t('Calls')}
              value={formatNumber(user.request_count, locale)}
            />
          </dl>
          <div className='flex flex-wrap gap-2'>
            <Button onClick={() => openFor('quota')}>
              {t('Adjust balance')}
            </Button>
            <Button
              variant='outline'
              render={
                <Link
                  to='/usage-logs/$section'
                  params={{ section: 'common' }}
                  search={{ username: user.username }}
                />
              }
            >
              {t('View call records')}
            </Button>
            <Button variant='outline' onClick={() => setPaymentsOpen(true)}>
              {t('View payment records')}
            </Button>
          </div>
        </div>
        <ProfileSection user={user} onEdit={() => openFor('update')} />
        <SignInSection
          user={user}
          loaded={props.loaded}
          onEdit={() => openFor('update')}
        />
        <CloseAccountSection user={user} />
      </div>
      {paymentsOpen && (
        <BillingHistoryDialog
          open
          onOpenChange={setPaymentsOpen}
          user={{ id: user.id, username: user.username }}
        />
      )}
    </>
  )
}

function Figure(props: { label: string; value: string }) {
  return (
    <div className='bg-muted/60 min-w-0 rounded-lg px-3 py-2.5'>
      <dt className='text-muted-foreground truncate text-xs'>{props.label}</dt>
      <dd className='mt-1 text-base font-semibold break-words tabular-nums'>
        {props.value}
      </dd>
    </div>
  )
}

function DetailSection(props: {
  title: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section>
      <div className='border-border flex min-h-9 items-center justify-between gap-3 border-b pb-2'>
        <h3 className='text-sm font-semibold'>{props.title}</h3>
        {props.action}
      </div>
      {props.children}
    </section>
  )
}

function ProfileSection(props: { user: User; onEdit: () => void }) {
  const { t } = useTranslation()
  const { triggerRefresh } = useUsers()
  const actions = useUserAccountActions(props.user)
  const [subscriptionsOpen, setSubscriptionsOpen] = useState(false)
  const { user } = props
  const roleConfig = USER_ROLES[user.role as keyof typeof USER_ROLES]
  const invited = t('Invited {{count}} users', {
    count: user.invite_count ?? 0,
  })
  const earned = t('Earned {{amount}} in rebates', {
    amount: formatQuota(user.aff_history_quota ?? 0),
  })
  let inviter = t('Signed up directly')
  if (user.inviter_id) {
    inviter = user.inviter_username
      ? t('Invited by {{name}}', { name: user.inviter_username })
      : t('Inviter ID: {{id}}', { id: user.inviter_id })
  }

  return (
    <DetailSection
      title={t('Profile')}
      action={
        <Button variant='outline' size='sm' onClick={props.onEdit}>
          {t('Edit')}
        </Button>
      }
    >
      <AccountRow
        title={t('Email')}
        description={user.email || t('No email linked')}
      >
        {user.email ? (
          <CopyButton
            value={user.email}
            variant='outline'
            size='sm'
            aria-label={`${t('Copy')}: ${t('Email')}`}
          >
            {t('Copy')}
          </CopyButton>
        ) : null}
      </AccountRow>
      <AccountRow
        title={t('Display Name')}
        description={user.display_name || user.username}
      />
      <AccountRow title={t('User Group')} description={user.group} />
      <AccountRow title={t('Remark')} description={user.remark || t('None')} />
      <AccountRow
        title={t('Invitations')}
        description={[inviter, invited, earned].join(' · ')}
      />
      <AccountRow
        title={t('Role')}
        description={roleConfig ? t(roleConfig.labelKey) : null}
      >
        {user.role < USER_ROLE.ADMIN && (
          <Button
            variant='outline'
            size='sm'
            onClick={() => actions.manage('promote')}
          >
            {t('Make admin')}
          </Button>
        )}
        {user.role === USER_ROLE.ADMIN && (
          <Button
            variant='outline'
            size='sm'
            onClick={() => actions.manage('demote')}
          >
            {t('Remove admin')}
          </Button>
        )}
      </AccountRow>
      <AccountRow
        title={t('Subscriptions')}
        description={t('Plans given to or bought by this user')}
      >
        <Button
          variant='outline'
          size='sm'
          aria-label={`${t('Manage')}: ${t('Subscriptions')}`}
          onClick={() => setSubscriptionsOpen(true)}
        >
          {t('Manage')}
        </Button>
      </AccountRow>
      <UserSubscriptionsDialog
        open={subscriptionsOpen}
        onOpenChange={setSubscriptionsOpen}
        user={{ id: user.id, username: user.username }}
        onSuccess={triggerRefresh}
      />
    </DetailSection>
  )
}

function SignInSection(props: {
  user: User
  loaded: boolean
  onEdit: () => void
}) {
  const { t } = useTranslation()
  const { triggerRefresh, refreshTrigger, verificationActive } = useUsers()
  const actions = useUserAccountActions(props.user)
  const [bindingsOpen, setBindingsOpen] = useState(false)
  const [confirming, setConfirming] = useState<'passkey' | '2fa' | null>(null)
  const { user } = props
  const isRoot = user.role === USER_ROLE.ROOT
  const custom = useQuery({
    queryKey: ['users', 'bindings', user.id, refreshTrigger],
    queryFn: async () =>
      requireServerSuccess(await getUserOAuthBindings(user.id)).data ?? [],
  })
  const methods = [
    ...SIGN_IN_FIELDS.filter((field) => user[field.key]).map((field) =>
      t(field.label)
    ),
    ...(custom.data ?? []).map((binding) => binding.provider_name),
  ]

  // The list row does not carry these; wait for the detail before claiming one.
  const describe = (enabled: boolean | undefined, on: string, off: string) => {
    if (!props.loaded) return t('Loading...')
    return enabled ? on : off
  }

  const resetPasskey = confirming === 'passkey'

  return (
    <DetailSection title={t('Sign-in and security')}>
      <AccountRow
        title={t('Sign-in methods')}
        description={methods.join(' · ') || t('Username and password only')}
      >
        <Button
          variant='outline'
          size='sm'
          aria-label={`${t('Manage')}: ${t('Sign-in methods')}`}
          onClick={() => setBindingsOpen(true)}
        >
          {t('Manage')}
        </Button>
      </AccountRow>
      <AccountRow
        title={t('Password')}
        description={t('Set a new password for the user')}
      >
        <Button variant='outline' size='sm' onClick={props.onEdit}>
          {t('Change password')}
        </Button>
      </AccountRow>
      <AccountRow
        title={t('Two-factor Authentication')}
        description={describe(
          user.two_fa_enabled,
          t('Turned on'),
          t('Not turned on')
        )}
      >
        {user.two_fa_enabled && !isRoot ? (
          <Button
            variant='outline'
            size='sm'
            onClick={() => setConfirming('2fa')}
          >
            {t('Reset 2FA')}
          </Button>
        ) : null}
      </AccountRow>
      <AccountRow
        title={t('Passkey')}
        description={describe(
          user.passkey_enabled,
          t('Passkey added'),
          t('No passkey')
        )}
      >
        {user.passkey_enabled && !isRoot ? (
          <Button
            variant='outline'
            size='sm'
            onClick={() => setConfirming('passkey')}
          >
            {t('Reset Passkey')}
          </Button>
        ) : null}
      </AccountRow>
      <ConfirmDialog
        open={confirming !== null && !verificationActive}
        onOpenChange={(isOpen) => !isOpen && setConfirming(null)}
        title={
          resetPasskey
            ? t('Reset Passkey')
            : t('Reset Two-Factor Authentication')
        }
        desc={
          resetPasskey
            ? t(
                'Reset Passkey for {{username}}? The user will need to register a new Passkey before using passwordless login.',
                { username: user.username }
              )
            : t(
                'Reset 2FA for {{username}}? The user must set up 2FA again to continue using it.',
                { username: user.username }
              )
        }
        confirmText={resetPasskey ? t('Reset Passkey') : t('Reset 2FA')}
        handleConfirm={async () => {
          await (resetPasskey ? actions.resetPasskey() : actions.resetTwoFA())
          setConfirming(null)
        }}
      />
      <UserBindingDialog
        open={bindingsOpen}
        onOpenChange={setBindingsOpen}
        userId={user.id}
        onUnbindSuccess={triggerRefresh}
      />
    </DetailSection>
  )
}

function CloseAccountSection(props: { user: User }) {
  const { t } = useTranslation()
  const { setOpen, setCurrentRow } = useUsers()
  const actions = useUserAccountActions(props.user)
  const { user } = props
  const disabled = user.status === USER_STATUS.DISABLED

  if (user.role === USER_ROLE.ROOT) {
    return null
  }

  return (
    <DetailSection title={t('Disable or delete')}>
      <p className='text-muted-foreground mt-3 text-sm'>
        {t(
          'A disabled user cannot sign in or make calls, and can be enabled again at any time. Deleting cannot be undone.'
        )}
      </p>
      <div className='mt-3 flex flex-wrap gap-2'>
        <Button
          variant='outline'
          onClick={() => actions.manage(disabled ? 'enable' : 'disable')}
        >
          {disabled ? t('Enable account') : t('Disable account')}
        </Button>
        <Button
          variant='destructive'
          onClick={() => {
            setCurrentRow(user)
            setOpen('delete')
          }}
        >
          {t('Delete account')}
        </Button>
      </div>
    </DetailSection>
  )
}
