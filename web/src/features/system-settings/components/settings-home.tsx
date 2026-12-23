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
import { Archive, ChevronDown, Search } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@/components/empty-state'
import { SectionPageLayout } from '@/components/layout'
import { StatusBadge } from '@/components/status-badge'
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { IconBadge, type IconBadgeTone } from '@/components/ui/icon-badge'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group'
import { useStatus } from '@/hooks/use-status'
import { cn } from '@/lib/utils'

import {
  findSettingsGroup,
  RARE_SETTINGS,
  searchSettings,
  SETTINGS_GROUPS,
  type SettingsEntry,
  type SettingsGroup,
} from '../catalog'
import { useSystemOptions } from '../hooks/use-system-options'
import { SettingsEntryIcon } from './settings-entry-icon'

const LEFT_COLUMN = new Set(['website', 'security', 'alerts'])

/** Filled group icons, in the colour the entries of the group are tinted with. */
const GROUP_ICON_FILL: Partial<Record<IconBadgeTone, string>> = {
  primary: 'bg-primary text-primary-foreground',
  success: 'bg-success text-success-foreground',
  warning: 'bg-warning text-warning-foreground',
  'chart-2': 'bg-chart-2-ink text-background',
  'chart-7': 'bg-chart-7-ink text-background',
  'chart-8': 'bg-chart-8-ink text-background',
}

/** Entries sit at most this many to a row, however wide the card is. */
const MAX_ENTRIES_PER_ROW = 3

type SettingsEntryListProps = {
  entries: readonly SettingsEntry[]
  /** One entry per row with its group on the right, for search results. */
  showGroup?: boolean
}

function SettingsEntryList(props: SettingsEntryListProps) {
  const { t } = useTranslation()
  const { status } = useStatus()
  const options = useSystemOptions()
  const customSignInCount = status?.custom_oauth_providers?.length ?? 0

  const isEnabled = (entry: SettingsEntry): boolean | null => {
    if (!entry.enabledBy || !options.data) return null
    return (
      options.data.data.some(
        (option) =>
          entry.enabledBy?.includes(option.key) && option.value === 'true'
      ) ||
      (entry.enabledBy.includes('oidc.enabled') && customSignInCount > 0)
    )
  }

  return (
    <ul
      className={cn(
        '-mx-2 grid grow gap-x-1',
        !props.showGroup &&
          'grid-cols-[repeat(auto-fill,minmax(max(min(100%,16rem),26%),1fr))]'
      )}
    >
      {props.entries.map((entry) => {
        const enabled = isEnabled(entry)
        const offText = entry.retired ? t('Page retired') : t('Turned off')
        const group = findSettingsGroup(entry)
        return (
          <li key={entry.path}>
            <Link
              to={entry.path}
              className='hover:bg-muted/60 focus-visible:ring-ring/50 flex h-full items-center gap-3 rounded-lg px-2 py-2 outline-none focus-visible:ring-3 min-[140rem]:gap-4'
            >
              <SettingsEntryIcon
                entry={entry}
                className='min-[140rem]:size-11 min-[140rem]:[&_svg]:size-5'
              />
              <span className='min-w-0 flex-1'>
                <span className='flex flex-wrap items-center gap-x-2 gap-y-0.5'>
                  <span className='font-medium min-[140rem]:text-base'>
                    {t(entry.titleKey)}
                  </span>
                  {(entry.retired || enabled !== null) && (
                    <StatusBadge
                      showDot
                      copyable={false}
                      variant={enabled ? 'success' : 'neutral'}
                      className={cn(
                        'text-xs',
                        enabled ? 'bg-success/10' : 'bg-muted'
                      )}
                      label={enabled ? t('Turned on') : offText}
                    />
                  )}
                </span>
                <span className='text-muted-foreground block text-xs min-[140rem]:mt-0.5 min-[140rem]:text-sm'>
                  {t(entry.descriptionKey)}
                </span>
              </span>
              {props.showGroup && (
                <span className='text-muted-foreground shrink-0 text-xs max-sm:hidden'>
                  {t(group?.titleKey ?? 'Rarely used')}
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
  const Icon = props.group.icon
  return (
    <Card
      className='gap-2'
      // Spare height is shared out by row, so rows are evenly spaced.
      style={{
        flexGrow: Math.ceil(props.group.entries.length / MAX_ENTRIES_PER_ROW),
      }}
    >
      <CardHeader className='items-center'>
        <CardTitle className='flex min-w-0 items-center gap-3'>
          <IconBadge
            className={cn('rounded-control', GROUP_ICON_FILL[props.group.tone])}
          >
            <Icon />
          </IconBadge>
          <h3 className='min-w-0 font-semibold'>{t(props.group.titleKey)}</h3>
        </CardTitle>
        <CardAction className='text-muted-foreground self-center text-xs'>
          {t('{{count}} settings', { count: props.group.entries.length })}
        </CardAction>
      </CardHeader>
      <CardContent className='flex grow flex-col'>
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
          <IconBadge className='rounded-control bg-muted-foreground text-background'>
            <Archive />
          </IconBadge>
          <span className='min-w-0 flex-1'>
            <span className='block text-base font-semibold'>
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
        <div className='flex flex-col gap-4 lg:landscape:min-h-full'>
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
                <SettingsEntryList entries={matches} showGroup />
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
            <div className='grid grow gap-4 lg:grid-cols-2 min-[140rem]:gap-6'>
              {[true, false].map((left) => (
                <div
                  key={String(left)}
                  className='flex min-w-0 flex-col gap-4 min-[140rem]:gap-6'
                >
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
