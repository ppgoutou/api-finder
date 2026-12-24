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
import {
  ArrowDownNarrowWide,
  ChevronDown,
  Clock,
  Hourglass,
  Image as ImageIcon,
  Maximize,
  Star,
  type LucideIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { getLobeIcon } from '@/lib/lobe-icon'
import { cn } from '@/lib/utils'

const SPEC_ICONS = {
  resolution: Maximize,
  duration: Clock,
  references: ImageIcon,
  typical: Hourglass,
} satisfies Record<string, LucideIcon>

export interface ModelMenuSpec {
  kind: keyof typeof SPEC_ICONS
  /** What the icon stands for, read out before the value. */
  label: string
  value: string
}

export interface ModelMenuOption {
  value: string
  label: string
  /** Icon of the model plaza, such as "Doubao.Color". */
  icon?: string
  recommended?: boolean
  /** What the model can do, each a short value beside its icon. */
  specs?: ModelMenuSpec[]
  /** What a video or image costs, at the end of the row. */
  cost?: ReactNode
  /** An option with this label can't be picked and shows it for the cost. */
  unavailableLabel?: string
}

interface ModelMenuProps {
  /** Accessible name of the trigger, before the picked model. */
  label: string
  value: string
  options: ModelMenuOption[]
  /** Stands in for a model without an icon of its own. */
  fallbackIcon: LucideIcon
  /** Opens the menu when it first shows, to pick another model. */
  defaultOpen?: boolean
  /** Lists the cheapest models first; without it the menu can't be sorted. */
  cheapestFirst?: {
    checked: boolean
    onChange: (checked: boolean) => void
  }
  onChange: (value: string) => void
}

/**
 * Picks the model: a row per model with its logo, name and cost, and what it
 * can do as icons with short values.
 */
export function ModelMenu(props: ModelMenuProps) {
  const { t } = useTranslation()
  const selected = props.options.find((option) => option.value === props.value)
  // A mark on every row recommends nothing.
  const marksRecommended = props.options.some((option) => !option.recommended)
  const FallbackIcon = props.fallbackIcon
  const logo = (option: ModelMenuOption, size: number) =>
    option.icon ? (
      getLobeIcon(option.icon, size)
    ) : (
      <FallbackIcon className='size-4' aria-hidden />
    )

  return (
    <DropdownMenu defaultOpen={props.defaultOpen}>
      <DropdownMenuTrigger
        render={
          <Button
            type='button'
            variant='secondary'
            size='lg'
            aria-label={`${props.label}: ${selected?.label ?? props.value}`}
            className={cn(
              'text-foreground text-body h-9 max-w-full gap-2 px-3 font-semibold',
              selected?.unavailableLabel && 'text-warning hover:text-warning'
            )}
          />
        }
      >
        {selected && (
          <span className='flex size-4.5 shrink-0 items-center justify-center'>
            {logo(selected, 18)}
          </span>
        )}
        <span className='max-w-48 truncate'>
          {selected?.label ?? props.value}
        </span>
        <ChevronDown className='size-4 opacity-60' aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align='start'
        className='w-115 max-w-[calc(100vw-1.5rem)] rounded-2xl p-1.5'
      >
        {props.cheapestFirst && props.options.length > 1 && (
          <DropdownMenuGroup className='flex items-center justify-between'>
            <DropdownMenuLabel className='text-muted-foreground text-caption'>
              {t('Model')}
            </DropdownMenuLabel>
            <DropdownMenuCheckboxItem
              checked={props.cheapestFirst.checked}
              onCheckedChange={props.cheapestFirst.onChange}
              className={cn(
                'text-body-sm w-fit',
                props.cheapestFirst.checked
                  ? 'text-primary'
                  : 'text-muted-foreground'
              )}
            >
              <ArrowDownNarrowWide aria-hidden />
              {t('Cheapest first')}
            </DropdownMenuCheckboxItem>
          </DropdownMenuGroup>
        )}
        <DropdownMenuRadioGroup
          value={props.value}
          onValueChange={(value) => props.onChange(value as string)}
          className='flex flex-col gap-0.5'
        >
          {props.options.map((option) => (
            <DropdownMenuRadioItem
              key={option.value}
              value={option.value}
              disabled={Boolean(option.unavailableLabel)}
              className='data-checked:bg-brand-soft dark:data-checked:bg-primary/20 gap-3 rounded-xl py-2 pr-9 pl-2 whitespace-nowrap'
            >
              <span className='bg-background text-foreground flex size-9 shrink-0 items-center justify-center rounded-lg border'>
                {logo(option, 20)}
              </span>
              <span className='flex min-w-0 flex-1 flex-col gap-0.5'>
                <span className='text-body flex items-center gap-1.5 font-semibold'>
                  <span className='truncate'>{option.label}</span>
                  {marksRecommended && option.recommended && (
                    <span title={t('Recommended')} className='flex shrink-0'>
                      <Star
                        className='text-warning! fill-warning size-3.5'
                        aria-hidden
                      />
                      <span className='sr-only'>{t('Recommended')}</span>
                    </span>
                  )}
                </span>
                {option.specs && option.specs.length > 0 && (
                  <span className='text-muted-foreground text-caption flex flex-wrap gap-x-3 gap-y-0.5 tabular-nums'>
                    {option.specs.map((spec) => {
                      const SpecIcon = SPEC_ICONS[spec.kind]
                      return (
                        <span
                          key={spec.kind}
                          title={spec.label}
                          className={cn(
                            'inline-flex items-center gap-1',
                            // Keeps the row at two lines on a phone.
                            spec.kind === 'references' && 'max-sm:hidden'
                          )}
                        >
                          <SpecIcon className='size-3.5' aria-hidden />
                          <span className='sr-only'>{spec.label} </span>
                          {spec.value}
                        </span>
                      )
                    })}
                  </span>
                )}
              </span>
              {option.unavailableLabel ? (
                <span className='bg-warning/15 text-warning text-micro shrink-0 rounded-md px-1.5 py-0.5 leading-4'>
                  {option.unavailableLabel}
                </span>
              ) : (
                option.cost && (
                  <span className='text-body inline-flex shrink-0 items-center gap-1.5 font-semibold tabular-nums'>
                    {option.cost}
                  </span>
                )
              )}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
