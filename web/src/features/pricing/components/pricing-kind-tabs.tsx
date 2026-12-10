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

import { MODEL_TYPES, getModelTypeLabels } from '../constants'

/** Logos shown on one tab before the rest fold into "+N". */
const MAX_TAB_LOGOS = 8

type PricingKindTabsProps = {
  value: string
  /** Models of each kind the current search finds. */
  counts: { video: number; image: number }
  /** Icon names of each kind's models, in display order. */
  logos?: { video: string[]; image: string[] }
  onChange: (value: string) => void
  className?: string
}

/**
 * Video or image models: the page lists one kind at a time. Each tab is a
 * full-width half of a tall segmented control, with its models' logos on the
 * right from tablet width up.
 */
export function PricingKindTabs(props: PricingKindTabsProps) {
  const { t } = useTranslation()
  const labels = getModelTypeLabels(t)
  const kinds = [
    {
      value: MODEL_TYPES.VIDEO,
      count: props.counts.video,
      logos: props.logos?.video ?? [],
    },
    {
      value: MODEL_TYPES.IMAGE,
      count: props.counts.image,
      logos: props.logos?.image ?? [],
    },
  ]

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
              className='min-w-0 justify-between gap-4 rounded-xl px-4 sm:px-5'
            >
              <span className='flex items-center gap-2'>
                <span className='text-body-lg font-semibold'>
                  {labels[kind.value]}
                </span>
                <span className='bg-muted text-muted-foreground text-caption rounded-md px-1.5 py-0.5 tabular-nums'>
                  {kind.count}
                </span>
              </span>
              {shown.length > 0 && (
                <AvatarGroup
                  aria-hidden='true'
                  className='hidden -space-x-1.5 md:flex'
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
