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
import { ChevronDown } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'

import { useComposerMenuClass } from '../lib/composer-night'

interface RatioIconProps {
  /** A "width:height" ratio such as "16:9", or "auto". */
  ratio: string
  /** Edge of the square box the shape fits in, in pixels. */
  size?: number
  className?: string
}

/**
 * Outline drawn in the ratio's own proportions, so "9:16" reads as a tall
 * frame and "21:9" as a wide one. "auto" and unknown values get a dashed
 * square.
 */
export function RatioIcon(props: RatioIconProps) {
  const size = props.size ?? 14
  const [width, height] = props.ratio.split(':').map(Number)
  const known = width > 0 && height > 0
  const longest = Math.max(width, height)
  const style: CSSProperties = known
    ? {
        width: Math.max(Math.round((size * width) / longest), 4),
        height: Math.max(Math.round((size * height) / longest), 4),
      }
    : { width: size * 0.86, height: size * 0.86 }
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center',
        props.className
      )}
      style={{ width: size, height: size }}
    >
      <span
        className={cn(
          'rounded-[3px] border-[1.5px] border-current',
          !known && 'border-dashed'
        )}
        style={style}
      />
    </span>
  )
}

interface RatioTilesProps {
  label: string
  value: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
  className?: string
}

/** One row of ratio tiles: the shape above its name. */
export function RatioTiles(props: RatioTilesProps) {
  return (
    <ToggleGroup
      aria-label={props.label}
      value={[props.value]}
      onValueChange={(values: string[]) => {
        if (values[0]) props.onChange(values[0])
      }}
      spacing={1}
      className={cn('flex flex-wrap', props.className)}
    >
      {props.options.map((option) => (
        <ToggleGroupItem
          key={option.value}
          value={option.value}
          aria-label={option.label}
          className='text-muted-foreground hover:text-foreground data-[pressed]:bg-muted data-[pressed]:text-foreground h-auto min-w-11 flex-col gap-1.5 rounded-lg px-1.5 py-2 text-xs font-medium'
        >
          <RatioIcon ratio={option.value} size={18} />
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

interface RatioPickerProps {
  value: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
}

/** Toolbar button that opens the ratio tiles. */
export function RatioPicker(props: RatioPickerProps) {
  const { t } = useTranslation()
  const menuClass = useComposerMenuClass()
  const [open, setOpen] = useState(false)
  const selected = props.options.find((option) => option.value === props.value)
  const label = selected?.label ?? props.value
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type='button'
            variant='ghost'
            size='sm'
            aria-label={`${t('Aspect ratio')}: ${label}`}
            className='h-8 gap-1.5 rounded-full px-2.5 text-xs'
          />
        }
      >
        <RatioIcon ratio={props.value} />
        {label}
        <ChevronDown className='size-3.5 opacity-60' aria-hidden />
      </PopoverTrigger>
      <PopoverContent
        align='start'
        className={cn('flex w-auto flex-col gap-2 p-2', menuClass)}
      >
        <span className='text-muted-foreground px-1 text-xs font-medium'>
          {t('Aspect ratio')}
        </span>
        <RatioTiles
          label={t('Aspect ratio')}
          value={props.value}
          options={props.options}
          onChange={(value) => {
            props.onChange(value)
            setOpen(false)
          }}
          className='flex-nowrap'
        />
      </PopoverContent>
    </Popover>
  )
}
