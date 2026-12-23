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
import { Check, ChevronDown, CircleAlert, CircleDashed } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

import type {
  ChannelConfigurationSection,
  ChannelConfigurationStatus,
} from '../../lib/channel-configuration'

type FoldedSection = Exclude<ChannelConfigurationSection, 'connection'>

type ChannelConfigurationProps = {
  /** The section last opened; `connection` is the always visible top part. */
  section: ChannelConfigurationSection
  onSectionChange: (section: ChannelConfigurationSection) => void
  statuses: Record<ChannelConfigurationSection, ChannelConfigurationStatus>
  /** Item counts shown next to a section's title once it is configured. */
  counts?: Partial<Record<FoldedSection, number>>
  connection: ReactNode
} & Record<FoldedSection, ReactNode>

export function ChannelConfigurationStatusIndicator(props: {
  status: ChannelConfigurationStatus
  required?: boolean
}) {
  const { t } = useTranslation()
  if (props.status === 'idle' && !props.required) return null
  let label = t('Incomplete')
  let StatusIcon = CircleDashed
  let iconColor = 'text-warning'
  if (props.status === 'error') {
    label = t('Error')
    StatusIcon = CircleAlert
    iconColor = 'text-destructive'
  }
  if (props.status === 'ready') {
    label = t('Ready')
    StatusIcon = Check
    iconColor = 'text-success'
  }
  if (props.status === 'configured') {
    label = t('Configured')
    StatusIcon = Check
    iconColor = 'text-success'
  }
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            role='img'
            aria-label={label}
            className={cn('inline-flex shrink-0 items-center', iconColor)}
          />
        }
      >
        <StatusIcon className='size-3.5' aria-hidden='true' />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

/**
 * The channel form: what every channel needs stays in view, everything else is
 * folded and says whether it holds settings. `section` is the one
 * the form last asked for; people can keep several open.
 */
export function ChannelConfiguration(props: ChannelConfigurationProps) {
  const { t } = useTranslation()
  const container = useRef<HTMLDivElement>(null)
  const [opened, setOpened] = useState(() => new Set([props.section]))
  const [visited, setVisited] = useState(() => new Set([props.section]))
  useEffect(() => {
    const include = (previous: Set<ChannelConfigurationSection>) =>
      previous.has(props.section)
        ? previous
        : new Set([...previous, props.section])
    setOpened(include)
    setVisited(include)
  }, [props.section])
  const rendered = visited.has(props.section)
  useEffect(() => {
    if (props.section === 'connection' || !rendered) return
    // Wait for the unfolded content to take up its space.
    const frame = requestAnimationFrame(() => {
      const box = container.current
      const target = box?.querySelector(
        `[data-channel-section="${props.section}"]`
      )
      if (!box || !target) return
      // scrollIntoView would also move the drawer around this box.
      box.scrollTop +=
        target.getBoundingClientRect().top - box.getBoundingClientRect().top
    })
    return () => cancelAnimationFrame(frame)
  }, [props.section, rendered])
  const toggleSection = (id: FoldedSection, open: boolean) => {
    if (open) {
      props.onSectionChange(id)
      return
    }
    setOpened((previous) => new Set([...previous].filter((s) => s !== id)))
    // Asking for this section again must count as a change.
    if (props.section === id) props.onSectionChange('connection')
  }
  const sections = [
    {
      id: 'mapping',
      label: t('Model renaming'),
      description: t('For when your model name differs from the upstream name'),
    },
    {
      id: 'routing',
      label: t('Priority and weight'),
      description: t('Which channel goes first when several have the model'),
    },
    {
      id: 'request',
      label: t('Request rewriting'),
      description: t('Request parameters, headers and status codes'),
    },
    {
      id: 'other',
      label: t('Other Settings'),
      description: t('Auto-disable, proxy, tag and remark'),
    },
  ] as const

  return (
    <div
      ref={container}
      className='-m-1 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-1'
    >
      <div
        data-channel-section='connection'
        className='flex min-w-0 flex-col gap-5'
      >
        {props.connection}
      </div>
      <div className='border-border/60 divide-border/60 divide-y border-y'>
        {sections.map((section) => {
          const status = props.statuses[section.id]
          const open = opened.has(section.id)
          const count = props.counts?.[section.id] ?? 0
          return (
            <Collapsible
              key={section.id}
              open={open}
              onOpenChange={(next) => toggleSection(section.id, next)}
              data-channel-section={section.id}
            >
              <CollapsibleTrigger
                render={
                  <Button
                    type='button'
                    variant='plain'
                    size='inline'
                    className='flex w-full items-center justify-between gap-3 py-3 text-left whitespace-normal'
                  />
                }
              >
                <span className='min-w-0'>
                  <span className='flex items-center gap-2 text-sm font-medium'>
                    {section.label}{' '}
                    {status === 'configured' && (
                      <Badge variant='secondary'>
                        {count > 0
                          ? t('Set: {{total}}', { total: count })
                          : t('Configured')}
                      </Badge>
                    )}
                    {status === 'error' && (
                      <ChannelConfigurationStatusIndicator status='error' />
                    )}
                  </span>{' '}
                  <span className='text-muted-foreground block text-xs font-normal'>
                    {section.description}
                  </span>
                </span>
                <ChevronDown
                  className={cn(
                    'text-muted-foreground size-4 shrink-0 transition-transform',
                    open && 'rotate-180'
                  )}
                  aria-hidden='true'
                />
              </CollapsibleTrigger>
              <CollapsibleContent keepMounted className='space-y-5 pt-1 pb-5'>
                {visited.has(section.id) && props[section.id]}
              </CollapsibleContent>
            </Collapsible>
          )
        })}
      </div>
    </div>
  )
}
