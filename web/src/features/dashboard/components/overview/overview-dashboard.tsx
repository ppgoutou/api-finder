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

import { SectionPageLayout } from '@/components/layout'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import { AnnouncementLine } from './announcement-line'
import { CreationPanel } from './creation-panel'
import { DeveloperOverview } from './developer-overview'
import { PerformanceHealthPanel } from './performance-health-panel'
import { QuickStartPanel } from './quick-start-panel'
import { RunningStrip } from './running-strip'

const OVERVIEW_VIEW_STORAGE_KEY = 'overview:view'

type OverviewView = 'creator' | 'developer'

/** The view picked last in this browser; creators come first by default. */
function readOverviewView(): OverviewView {
  try {
    return window.localStorage.getItem(OVERVIEW_VIEW_STORAGE_KEY) ===
      'developer'
      ? 'developer'
      : 'creator'
  } catch {
    return 'creator'
  }
}

/** The signed-in start page, for making videos here or through the API. */
export function OverviewDashboard() {
  const { t } = useTranslation()
  const role = useAuthStore((state) => state.auth.user?.role ?? 0)
  const [view, setView] = useState<OverviewView>(readOverviewView)
  const changeView = (next: OverviewView) => {
    setView(next)
    try {
      window.localStorage.setItem(OVERVIEW_VIEW_STORAGE_KEY, next)
    } catch {
      // The choice lasts for this visit.
    }
  }

  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>{t('Overview')}</SectionPageLayout.Title>
      <SectionPageLayout.Actions>
        <Tabs
          value={view}
          onValueChange={(value) => changeView(value as OverviewView)}
        >
          <TabsList aria-label={t('Overview for')}>
            <TabsTrigger value='creator'>{t('Creating')}</TabsTrigger>
            <TabsTrigger value='developer'>{t('API development')}</TabsTrigger>
          </TabsList>
        </Tabs>
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        <div className='flex flex-col gap-4'>
          <AnnouncementLine />
          {view === 'creator' ? (
            <>
              <QuickStartPanel />
              <RunningStrip />
              <CreationPanel />
            </>
          ) : (
            <>
              <DeveloperOverview />
              {role >= ROLE.ADMIN && <PerformanceHealthPanel />}
            </>
          )}
        </div>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
