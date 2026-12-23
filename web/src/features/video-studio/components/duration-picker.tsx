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
import { ChevronDown, Clock } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Slider } from '@/components/ui/slider'
import { cn } from '@/lib/utils'

import type { StudioModel } from '../constants'
import { useComposerMenuClass } from '../lib/composer-night'
import { fitStudioSeconds } from '../lib/draft'

interface DurationSliderProps {
  model: StudioModel
  seconds: number
  onChange: (seconds: number) => void
}

/** Drag to set the video length; snaps to the lengths the model takes. */
export function DurationSlider(props: DurationSliderProps) {
  const { t } = useTranslation()
  const [shortest, longest] = props.model.duration
  return (
    <div className='flex flex-col gap-2'>
      <div className='flex items-center justify-between text-xs'>
        <span className='text-muted-foreground font-medium'>
          {t('Video duration')}
        </span>
        <span className='font-semibold tabular-nums'>
          {t('{{seconds}}s', { seconds: props.seconds })}
        </span>
      </div>
      <Slider
        aria-label={t('Video duration')}
        min={shortest}
        max={longest}
        step={1}
        value={[props.seconds]}
        onValueChange={(value) => {
          const seconds = Array.isArray(value) ? value[0] : value
          const fitted = fitStudioSeconds(props.model, seconds)
          if (fitted !== props.seconds) props.onChange(fitted)
        }}
      />
      <div className='text-muted-foreground text-caption flex justify-between tabular-nums'>
        <span>{t('{{seconds}}s', { seconds: shortest })}</span>
        <span>{t('{{seconds}}s', { seconds: longest })}</span>
      </div>
    </div>
  )
}

/** Toolbar button that opens the duration slider. */
export function DurationPicker(props: DurationSliderProps) {
  const { t } = useTranslation()
  const menuClass = useComposerMenuClass()
  const label = t('{{seconds}}s', { seconds: props.seconds })
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type='button'
            variant='ghost'
            size='sm'
            aria-label={`${t('Video duration')}: ${label}`}
            className='h-8 gap-1.5 rounded-full px-2.5 text-xs'
          />
        }
      >
        <Clock className='size-3.5' aria-hidden />
        <span className='tabular-nums'>{label}</span>
        <ChevronDown className='size-3.5 opacity-60' aria-hidden />
      </PopoverTrigger>
      <PopoverContent align='start' className={cn('w-72', menuClass)}>
        <DurationSlider {...props} />
      </PopoverContent>
    </Popover>
  )
}
