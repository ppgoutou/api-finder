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
import { Clock } from 'lucide-react'
import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'

import { STUDIO_MAX_COUNT, type StudioModel } from '../constants'
import { useComposerMenuClass } from '../lib/composer-night'
import type { StudioDraft, StudioRatio } from '../types'
import { DurationSlider } from './duration-picker'
import { RatioIcon, RatioTiles } from './ratio-picker'

interface OptionRowProps {
  label: string
  value: string
  /** The detail is a second line, such as what the option costs. */
  options: { value: string; label: string; detail?: string }[]
  onChange: (value: string) => void
}

function OptionRow(props: OptionRowProps) {
  return (
    <div className='flex flex-col gap-1.5'>
      <span className='text-muted-foreground text-xs font-medium'>
        {props.label}
      </span>
      <ToggleGroup
        aria-label={props.label}
        value={[props.value]}
        onValueChange={(values: string[]) => {
          if (values[0]) props.onChange(values[0])
        }}
        variant='outline'
        size='sm'
        // Equal columns, at most four per row, so labels never overlap.
        className='grid w-full'
        style={
          {
            '--gap': 1,
            gridTemplateColumns: `repeat(${Math.min(props.options.length, 4)}, minmax(0, 1fr))`,
          } as CSSProperties
        }
        spacing={1}
      >
        {props.options.map((option) => (
          <ToggleGroupItem
            key={option.value}
            value={option.value}
            className={cn(
              'data-[pressed]:bg-primary data-[pressed]:text-primary-foreground min-w-12 flex-1',
              option.detail && 'h-auto flex-col gap-0 py-1'
            )}
          >
            {option.label}
            {option.detail && (
              <span className='text-micro font-normal tabular-nums opacity-80'>
                {option.detail}
              </span>
            )}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )
}

interface ParamsPopoverProps {
  /** Draft already fitted to the model. */
  draft: StudioDraft
  model: StudioModel
  /** What a video costs in cards at a resolution, for an account paying with them. */
  cardsAt?: (resolution: string) => number | null
  onChange: (patch: Partial<StudioDraft>) => void
}

/** Ratio, resolution, duration and count behind one summary button. */
export function ParamsPopover(props: ParamsPopoverProps) {
  const { t } = useTranslation()
  const menuClass = useComposerMenuClass()
  const draft = props.draft
  const model = props.model
  const ratioLabel = (ratio: StudioRatio) =>
    ratio === 'auto' ? t('Auto') : ratio

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type='button'
            variant='ghost'
            size='sm'
            className='h-8 gap-1.5 rounded-full px-2.5 text-xs'
          />
        }
      >
        <RatioIcon ratio={draft.ratio} />
        {ratioLabel(draft.ratio)}
        <span className='text-muted-foreground'>·</span>
        {draft.resolution.toUpperCase()}
        <span className='text-muted-foreground'>·</span>
        <Clock className='size-3.5' aria-hidden />
        {t('{{seconds}}s', { seconds: draft.seconds })}
        <span className='text-muted-foreground'>·</span>
        {t('{{count}} video(s)', { count: draft.count })}
      </PopoverTrigger>
      <PopoverContent
        align='start'
        className={cn('flex w-80 flex-col gap-4', menuClass)}
      >
        <div className='flex flex-col gap-1.5'>
          <span className='text-muted-foreground text-xs font-medium'>
            {t('Aspect ratio')}
          </span>
          <RatioTiles
            label={t('Aspect ratio')}
            value={draft.ratio}
            options={model.ratios.map((ratio) => ({
              value: ratio,
              label: ratioLabel(ratio),
            }))}
            onChange={(ratio) =>
              props.onChange({ ratio: ratio as StudioRatio })
            }
          />
        </div>
        <OptionRow
          label={t('Resolution')}
          value={draft.resolution}
          options={model.resolutions.map((resolution) => {
            const cards = props.cardsAt?.(resolution)
            return {
              value: resolution,
              label: resolution.toUpperCase(),
              detail: cards
                ? t('{{count}} cards', { count: cards })
                : undefined,
            }
          })}
          onChange={(resolution) => props.onChange({ resolution })}
        />
        <DurationSlider
          model={model}
          seconds={draft.seconds}
          onChange={(seconds) => props.onChange({ seconds })}
        />
        <OptionRow
          label={t('Number of videos')}
          value={String(draft.count)}
          options={Array.from({ length: STUDIO_MAX_COUNT }, (_, index) => ({
            value: String(index + 1),
            label: String(index + 1),
          }))}
          onChange={(count) => props.onChange({ count: Number(count) })}
        />
        {draft.count > 1 && (
          <p className='text-muted-foreground -mt-2 text-xs'>
            {t('Each video is a separate task and is charged separately.')}
          </p>
        )}
      </PopoverContent>
    </Popover>
  )
}
