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
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { SectionPageLayout } from '@/components/layout/components/section-page-layout'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import { TitledCard } from '@/components/ui/titled-card'
import { CheckinCalendarCard } from '@/features/profile/components/checkin-calendar-card'
import { LanguageRow } from '@/features/profile/components/language-row'
import { NotificationRows } from '@/features/profile/components/notification-rows'
import { useProfile } from '@/features/profile/hooks/use-profile'
import type { UserProfile } from '@/features/profile/types'
import { AccessTokensCard } from '@/features/security/components/access-tokens-card'
import { AccountAction } from '@/features/security/components/account-action'
import { AccountBindings } from '@/features/security/components/account-bindings'
import { LoginSessionsCard } from '@/features/security/components/login-sessions-card'
import { PasskeyRow } from '@/features/security/components/passkey-row'
import { RecordIpRow } from '@/features/security/components/record-ip-row'
import { TwoFARow } from '@/features/security/components/two-fa-row'
import { useIsSidebarModuleVisible } from '@/hooks/use-sidebar-config'
import { useStatus } from '@/hooks/use-status'

import { AccountRow } from './components/account-row'

interface AccountSection {
  id: string
  title: string
  content: ReactNode
}

/** Everything about the account itself: details, sign-in, reminders, tokens. */
export function Account() {
  const { t } = useTranslation()
  const { profile, loading, refreshProfile, fetchProfile } = useProfile()

  let content: ReactNode
  if (loading) {
    content = (
      <div role='status' aria-label={t('Loading...')} className='space-y-4'>
        <Skeleton className='h-52 w-full' />
        <Skeleton className='h-52 w-full' />
        <Skeleton className='h-52 w-full' />
      </div>
    )
  } else if (profile) {
    content = <AccountSections profile={profile} onUpdate={refreshProfile} />
  } else {
    content = (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{t('Failed to load profile')}</EmptyTitle>
          <EmptyDescription>
            {t('Refresh the list and try again.')}
          </EmptyDescription>
        </EmptyHeader>
        <Button
          type='button'
          variant='outline'
          onClick={() => void fetchProfile()}
        >
          {t('Retry')}
        </Button>
      </Empty>
    )
  }

  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>{t('Account settings')}</SectionPageLayout.Title>
      <SectionPageLayout.Content>
        <div className='mx-auto w-full max-w-5xl'>{content}</div>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}

function AccountSections(props: {
  profile: UserProfile
  onUpdate: () => void
}) {
  const { t } = useTranslation()
  const { status } = useStatus()
  // Administrators can switch the sign-in and access controls off.
  const securityVisible = useIsSidebarModuleVisible('/security')
  const { profile, onUpdate } = props

  const sections: AccountSection[] = [
    {
      id: 'details',
      title: t('Account details'),
      content: (
        <RowCard
          title={t('Account details')}
          description={t('Give support your user ID when you contact them.')}
        >
          <AccountRow title={t('Username')} description={profile.username} />
          <AccountRow title={t('User ID')} description={profile.id}>
            <CopyButton
              value={String(profile.id)}
              variant='outline'
              size='sm'
              aria-label={`${t('Copy')}: ${t('User ID')}`}
            >
              {t('Copy')}
            </CopyButton>
          </AccountRow>
          {securityVisible && (
            <AccountBindings
              only='email'
              profile={profile}
              onUpdate={onUpdate}
            />
          )}
          <LanguageRow profile={profile} onProfileUpdate={onUpdate} />
        </RowCard>
      ),
    },
    {
      id: 'reminders',
      title: t('Reminders and privacy'),
      content: (
        <RowCard
          title={t('Reminders and privacy')}
          description={t('Changes are saved automatically.')}
        >
          <NotificationRows profile={profile} onUpdate={onUpdate} />
          {securityVisible && (
            <RecordIpRow profile={profile} onUpdate={onUpdate} />
          )}
        </RowCard>
      ),
    },
  ]
  if (securityVisible) {
    sections.splice(
      1,
      0,
      {
        id: 'sign-in',
        title: t('Sign-in methods'),
        content: (
          <RowCard
            title={t('Sign-in methods')}
            description={t(
              'Turn on a passkey or two-factor authentication to keep your account safe.'
            )}
          >
            <AccountAction
              action='password'
              username={profile.username}
              hasPassword={profile.has_password}
              onUpdate={onUpdate}
            />
            <PasskeyRow />
            <TwoFARow />
            <AccountBindings
              only='providers'
              profile={profile}
              onUpdate={onUpdate}
            />
          </RowCard>
        ),
      },
      {
        id: 'devices',
        title: t('Signed-in devices'),
        content: <LoginSessionsCard />,
      }
    )
    sections.push(
      {
        id: 'tokens',
        title: t('Access tokens'),
        content: <AccessTokensCard />,
      },
      {
        id: 'delete',
        title: t('Delete Account'),
        content: (
          <RowCard
            title={t('Delete Account')}
            description={t(
              'Your account, balance and works cannot be recovered afterwards.'
            )}
          >
            <AccountAction action='delete' username={profile.username} />
          </RowCard>
        ),
      }
    )
  }
  if (status?.checkin_enabled === true) {
    sections.splice(1, 0, {
      id: 'check-in',
      title: t('Daily Check-in'),
      content: (
        <CheckinCalendarCard
          checkinEnabled
          turnstileEnabled={Boolean(
            status.turnstile_check && status.turnstile_site_key
          )}
          turnstileSiteKey={status.turnstile_site_key || ''}
        />
      ),
    })
  }

  return (
    <div className='grid gap-6 lg:grid-cols-[11rem_minmax(0,1fr)] lg:items-start'>
      <nav
        aria-label={t('Account settings')}
        className='sticky top-0 hidden flex-col gap-1 lg:flex'
      >
        {sections.map((section) => (
          <Button
            key={section.id}
            type='button'
            variant='ghost'
            className='justify-start font-normal'
            onClick={() =>
              document
                .getElementById(section.id)
                ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }
          >
            {section.title}
          </Button>
        ))}
      </nav>
      <div className='min-w-0 space-y-4'>
        {sections.map((section) => (
          <section
            key={section.id}
            id={section.id}
            aria-label={section.title}
            className='scroll-mt-1'
          >
            {section.content}
          </section>
        ))}
      </div>
    </div>
  )
}

function RowCard(props: {
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <TitledCard
      title={props.title}
      description={props.description}
      titleClassName='text-base sm:text-base'
      headerClassName='sm:p-4 sm:!pb-4'
      contentClassName='px-3 py-0 sm:px-4 sm:py-0'
      disableHoverEffect
    >
      {props.children}
    </TitledCard>
  )
}
