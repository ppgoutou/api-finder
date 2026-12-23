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
import { IconBadge, type IconBadgeSize } from '@/components/ui/icon-badge'
import { cn } from '@/lib/utils'

import {
  findSettingsEntry,
  findSettingsGroup,
  type SettingsEntry,
} from '../catalog'

export function SettingsEntryIcon(props: {
  entry: SettingsEntry
  size?: IconBadgeSize
  className?: string
}) {
  const Icon = props.entry.icon
  return (
    <IconBadge
      className={cn('rounded-control', props.className)}
      size={props.size ?? 'title'}
      tone={props.entry.tone ?? findSettingsGroup(props.entry)?.tone}
    >
      <Icon />
    </IconBadge>
  )
}

/** The icon the settings home shows for this page, for the page's header. */
export function SettingsPageIcon(props: { path: string }) {
  const entry = findSettingsEntry(props.path)
  if (!entry) return null
  return <SettingsEntryIcon entry={entry} size='lg' />
}
