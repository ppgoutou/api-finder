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
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'
import { getStartOfDay } from '@/lib/time'

import { getRegistrationCount } from './api'
import { UserDetailDrawer } from './components/user-detail-drawer'
import { UserQuotaDialog } from './components/user-quota-dialog'
import { UsersDeleteDialog } from './components/users-delete-dialog'
import { UsersMutateDrawer } from './components/users-mutate-drawer'
import { UsersPrimaryButtons } from './components/users-primary-buttons'
import { UsersProvider, useUsers } from './components/users-provider'
import { UsersTable } from './components/users-table'

/** How many people signed up today, by this browser's clock. */
function RegistrationSummary() {
  const { t, i18n } = useTranslation()
  const { refreshTrigger } = useUsers()
  const since = Math.floor(getStartOfDay().getTime() / 1000)
  const { data } = useQuery({
    queryKey: ['users', 'registrations', since, refreshTrigger],
    queryFn: async () =>
      requireServerSuccess(await getRegistrationCount(since)).data ?? null,
  })
  if (!data) return null
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  return t('New sign-ups today: {{total}}', {
    total: formatNumber(data.count, locale),
  })
}

function UsersContent() {
  const { t } = useTranslation()
  const { open, setOpen, currentRow, triggerRefresh } = useUsers()

  return (
    <>
      <SectionPageLayout fixedContent>
        <SectionPageLayout.Title>{t('Users')}</SectionPageLayout.Title>
        <SectionPageLayout.Description>
          <RegistrationSummary />
        </SectionPageLayout.Description>
        <SectionPageLayout.Actions>
          <UsersPrimaryButtons />
        </SectionPageLayout.Actions>
        <SectionPageLayout.Content>
          <UsersTable />
        </SectionPageLayout.Content>
      </SectionPageLayout>

      <UserDetailDrawer />
      {currentRow && (
        <UserQuotaDialog
          open={open === 'quota'}
          onOpenChange={(isOpen) => !isOpen && setOpen(null)}
          userId={currentRow.id}
          username={currentRow.username}
          currentQuota={currentRow.quota}
          onSuccess={triggerRefresh}
        />
      )}
      <UsersMutateDrawer
        open={open === 'create' || open === 'update'}
        onOpenChange={(isOpen) => !isOpen && setOpen(null)}
        currentRow={open === 'update' ? currentRow || undefined : undefined}
      />
      <UsersDeleteDialog />
    </>
  )
}

export function Users() {
  return (
    <UsersProvider>
      <UsersContent />
    </UsersProvider>
  )
}
