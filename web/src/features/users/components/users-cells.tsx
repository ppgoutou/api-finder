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

import { GroupBadge } from '@/components/group-badge'
import { LongText } from '@/components/long-text'
import { StatusBadge } from '@/components/status-badge'
import { useShortTime } from '@/hooks/use-short-time'

import {
  USER_ROLE,
  USER_ROLES,
  USER_STATUS,
  USER_STATUSES,
  isUserDeleted,
} from '../constants'
import { formatRegisterCountry, registerCountryFlag } from '../lib'
import type { User } from '../types'

export function UserCell(props: { user: User }) {
  const { t } = useTranslation()
  const { user } = props
  const deleted = isUserDeleted(user)
  const status = deleted ? USER_STATUS.DELETED : user.status
  const statusConfig = USER_STATUSES[status as keyof typeof USER_STATUSES]
  const roleConfig = USER_ROLES[user.role as keyof typeof USER_ROLES]
  const showGroup = !!user.group && user.group !== 'default'

  return (
    <div className='flex min-w-0 flex-col gap-1'>
      <div className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1'>
        <LongText className='max-w-[180px] text-sm font-medium'>
          {user.username}
        </LongText>
        {showGroup && <GroupBadge group={user.group} className='font-normal' />}
        {user.role >= USER_ROLE.ADMIN && roleConfig && (
          <StatusBadge
            label={t(roleConfig.labelKey)}
            variant='info'
            copyable={false}
            className='font-normal'
          />
        )}
        {status !== USER_STATUS.ENABLED && statusConfig && (
          <StatusBadge
            label={t(statusConfig.labelKey)}
            variant='danger'
            copyable={false}
            className='font-normal'
          />
        )}
      </div>
      <div
        data-table-text='secondary'
        className='text-muted-foreground flex min-w-0 flex-col gap-1 text-xs font-normal'
      >
        <LongText className='max-w-[280px]'>
          {user.email || t('No email linked')}
        </LongText>
        {user.remark && (
          <LongText className='max-w-[280px]'>
            {t('Remark: {{remark}}', { remark: user.remark })}
          </LongText>
        )}
      </div>
    </div>
  )
}

export function RegisterIpCell(props: { user: User }) {
  if (!props.user.register_ip) {
    return <span className='text-muted-foreground text-sm'>—</span>
  }
  return (
    <LongText className='max-w-[220px] font-mono text-sm tabular-nums'>
      {props.user.register_ip}
    </LongText>
  )
}

/** Risk marks the second and later accounts signed up from one IP. */
export function RiskCell(props: { user: User }) {
  const { t } = useTranslation()
  const risk = props.user.register_ip_risk === true
  return (
    <StatusBadge
      label={risk ? t('Risk') : t('Normal')}
      variant={risk ? 'danger' : 'success'}
      copyable={false}
      className='font-normal'
    />
  )
}

export function SourceCell(props: { user: User; locale: string | undefined }) {
  const { t } = useTranslation()
  const { user } = props
  const inviterId = user.inviter_id ?? 0
  const inviteCount = user.invite_count ?? 0
  const flag = registerCountryFlag(user.register_country ?? undefined)
  let origin = ''
  if (inviterId > 0) {
    origin = user.inviter_username
      ? t('Invited by {{name}}', { name: user.inviter_username })
      : t('Inviter ID: {{id}}', { id: inviterId })
  }

  return (
    <div className='min-w-0 space-y-1'>
      <div className='flex min-w-0 items-center gap-2 text-sm'>
        {flag && (
          <span aria-hidden='true' className='shrink-0 text-base leading-none'>
            {flag}
          </span>
        )}
        <LongText className='min-w-0'>
          {formatRegisterCountry(
            user.register_country ?? undefined,
            props.locale
          ) || t('Unknown')}
        </LongText>
      </div>
      {(origin || inviteCount > 0) && (
        <div
          data-table-text='secondary'
          className='text-muted-foreground text-xs font-normal'
        >
          {origin && <LongText>{origin}</LongText>}
          {inviteCount > 0 && (
            <LongText>
              {t('Invited {{count}} users', { count: inviteCount })}
            </LongText>
          )}
        </div>
      )}
    </div>
  )
}

export function LoginCell(props: { user: User }) {
  const { t } = useTranslation()
  const time = useShortTime()
  const { created_at: createdAt, last_login_at: lastLoginAt } = props.user

  return (
    <div className='min-w-0 space-y-1'>
      <span className='block truncate text-sm tabular-nums'>
        {lastLoginAt ? time.moment(lastLoginAt) : t('Never signed in')}
      </span>
      {!!createdAt && (
        <span
          data-table-text='secondary'
          className='text-muted-foreground block truncate text-xs font-normal'
        >
          {t('Signed up {{date}}', { date: time.day(createdAt) })}
        </span>
      )}
    </div>
  )
}
