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

import { Avatar, AvatarGroup, AvatarGroupCount } from '@/components/ui/avatar'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { getLobeIcon } from '@/lib/lobe-icon'
import { cn } from '@/lib/utils'

import { MODEL_TYPES, getModelTypeLabels, type ModelKind } from '../constants'

/** Logos shown on one tab before the rest fold into "+N". */
const MAX_TAB_LOGOS = 8

type PricingKindTabsProps = {
  value: string
  /** Models of each kind the current search finds. */
  counts: Record<ModelKind, number>
  /** Icon names of each kind's models, in display order. */
  logos?: Record<ModelKind, string[]>
  onChange: (value: string) => void
  className?: string
}

/**
 * Video, image or chat models: the page lists one kind at a time. Each tab is
 * an equal share of a tall segmented control, with its models' logos on the
 * right from tablet width up. The chat tab appears only on a site that offers
 * chat models.
 */
export function PricingKindTabs(props: PricingKindTabsProps) {
  const { t } = useTranslation()
  const labels = getModelTypeLabels(t)
  const hasChat =
    props.counts.chat > 0 ||
    (props.logos?.chat.length ?? 0) > 0 ||
    props.value === MODEL_TYPES.CHAT
  const shownKinds: ModelKind[] = hasChat
    ? [MODEL_TYPES.VIDEO, MODEL_TYPES.IMAGE, MODEL_TYPES.CHAT]
    : [MODEL_TYPES.VIDEO, MODEL_TYPES.IMAGE]
  const kinds = shownKinds.map((kind) => ({
    value: kind,
    count: props.counts[kind],
    logos: props.logos?.[kind] ?? [],
  }))

  return (
    <Tabs
      value={props.value}
      onValueChange={(value) => props.onChange(String(value))}
      className={props.className}
    >
      <TabsList
        aria-label={t('Model Type')}
        className='w-full gap-1 rounded-2xl p-1 group-data-horizontal/tabs:h-[4.5rem]'
      >
        {kinds.map((kind) => {
          const shown = kind.logos.slice(0, MAX_TAB_LOGOS)
          const hidden = kind.logos.length - shown.length
          return (
            <TabsTrigger
              key={kind.value}
              value={kind.value}
              className='min-w-0 justify-center gap-4 rounded-xl px-2 sm:justify-between sm:px-5'
            >
              <span className='flex min-w-0 items-center gap-1.5 sm:gap-2'>
                <span className='text-body sm:text-body-lg truncate font-semibold'>
                  {labels[kind.value]}
                </span>
                <span className='bg-muted text-muted-foreground text-caption rounded-md px-1.5 py-0.5 tabular-nums'>
                  {kind.count}
                </span>
              </span>
              {shown.length > 0 && (
                <AvatarGroup
                  aria-hidden='true'
                  // The logos take only the room the name of the kind leaves;
                  // those that do not fit wrap onto a hidden second line. The
                  // empty first item lets even the first logo wrap.
                  className='hidden h-9 min-w-0 flex-1 flex-wrap content-start justify-end -space-x-1.5 gap-y-2 overflow-hidden p-0.5 pe-2 before:h-8 before:w-0 md:flex'
                >
                  {shown.map((icon) => (
                    <Avatar
                      key={icon}
                      className={cn(
                        'bg-background items-center justify-center',
                        'after:hidden'
                      )}
                    >
                      {getLobeIcon(icon, 16)}
                    </Avatar>
                  ))}
                  {hidden > 0 && (
                    <AvatarGroupCount className='text-caption'>
                      +{hidden}
                    </AvatarGroupCount>
                  )}
                </AvatarGroup>
              )}
            </TabsTrigger>
          )
        })}
      </TabsList>
    </Tabs>
  )
}
