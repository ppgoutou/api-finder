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
import { ChevronDown, Search } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@/components/empty-state'
import { SectionPageLayout } from '@/components/layout'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group'
import { useStatus } from '@/hooks/use-status'

import {
  RARE_SETTINGS,
  searchSettings,
  SETTINGS_GROUPS,
  type SettingsEntry,
  type SettingsGroup,
} from '../catalog'
import { useSystemOptions } from '../hooks/use-system-options'

const LEFT_COLUMN = new Set(['website', 'security', 'alerts'])

function SettingsEntryList(props: { entries: readonly SettingsEntry[] }) {
  const { t } = useTranslation()
  const { status } = useStatus()
  const options = useSystemOptions()
  const customSignInCount = status?.custom_oauth_providers?.length ?? 0

  const stateText = (entry: SettingsEntry): string | null => {
    if (entry.retired) return t('Page retired')
    if (!entry.enabledBy || !options.data) return null
    const enabled =
      options.data.data.some(
        (option) =>
          entry.enabledBy?.includes(option.key) && option.value === 'true'
      ) ||
      (entry.enabledBy.includes('oidc.enabled') && customSignInCount > 0)
    return enabled ? t('Turned on') : t('Turned off')
  }

  return (
    <ul className='-mx-2'>
      {props.entries.map((entry) => {
        const state = stateText(entry)
        return (
          <li key={entry.path}>
            <Link
              to={entry.path}
              className='hover:bg-muted/60 focus-visible:ring-ring/50 flex items-center justify-between gap-3 rounded-lg px-2 py-2 outline-none focus-visible:ring-3'
            >
              <span className='min-w-0'>
                <span className='block font-medium'>{t(entry.titleKey)}</span>
                <span className='text-muted-foreground block text-xs'>
                  {t(entry.descriptionKey)}
                </span>
              </span>
              {state && (
                <span className='text-muted-foreground shrink-0 text-xs'>
                  {state}
                </span>
              )}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

function SettingsGroupCard(props: { group: SettingsGroup }) {
  const { t } = useTranslation()
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h3>{t(props.group.titleKey)}</h3>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <SettingsEntryList entries={props.group.entries} />
      </CardContent>
    </Card>
  )
}

function RareSettingsCard() {
  const { t } = useTranslation()
  return (
    <Card>
      <Collapsible>
        <CollapsibleTrigger className='group/rare focus-visible:ring-ring/50 flex w-full items-center justify-between gap-3 rounded-lg px-4 text-left outline-none focus-visible:ring-3'>
          <span className='min-w-0'>
            <span className='block font-medium'>
              {t('Rarely used settings ({{count}})', {
                count: RARE_SETTINGS.length,
              })}
            </span>
            <span className='text-muted-foreground block text-xs'>
              {t('Check-in, drawing, subscription plans and more')}
            </span>
          </span>
          <ChevronDown
            aria-hidden='true'
            className='text-muted-foreground size-4 shrink-0 transition-transform group-data-[panel-open]/rare:rotate-180'
          />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <CardContent className='pt-3'>
            <SettingsEntryList entries={RARE_SETTINGS} />
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  )
}

/** Every settings page grouped by what it is for, with a search box. */
export function SettingsHome() {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const searching = query.trim() !== ''
  const matches = searching ? searchSettings(query, t) : []

  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>{t('System Settings')}</SectionPageLayout.Title>
      <SectionPageLayout.Content>
        <div className='flex flex-col gap-4 pb-4'>
          <InputGroup className='max-w-xl'>
            <InputGroupAddon>
              <Search aria-hidden='true' />
            </InputGroupAddon>
            <InputGroupInput
              type='search'
              aria-label={t('Search settings')}
              placeholder={t(
                'Search settings, such as exchange rate, Feishu or sign-up'
              )}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </InputGroup>

          {searching && matches.length > 0 && (
            <Card className='max-w-3xl'>
              <CardContent>
                <SettingsEntryList entries={matches} />
              </CardContent>
            </Card>
          )}
          {searching && matches.length === 0 && (
            <EmptyState
              icon={Search}
              title={t('No settings match your search')}
              description={t('Try another word, or clear the search box.')}
            />
          )}
          {!searching && (
            <div className='grid items-start gap-4 lg:grid-cols-2'>
              {[true, false].map((left) => (
                <div key={String(left)} className='flex min-w-0 flex-col gap-4'>
                  {SETTINGS_GROUPS.filter(
                    (group) => LEFT_COLUMN.has(group.id) === left
                  ).map((group) => (
                    <SettingsGroupCard key={group.id} group={group} />
                  ))}
                  {left && <RareSettingsCard />}
                </div>
              ))}
            </div>
          )}
        </div>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
