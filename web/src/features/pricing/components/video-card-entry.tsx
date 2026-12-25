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
import { ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { NavTag } from '@/components/layout/components/nav-group'
import { CardGlyph } from '@/features/video-cards/components/card-glyph'
import { useVideoCards } from '@/features/video-cards/hooks/use-video-cards'

import type { PricingModel } from '../types'

/**
 * The way from the plaza to the models sold for video cards, beside the kinds
 * of model. Renders nothing while none of them is on offer to this viewer.
 */
export function VideoCardEntry(props: { models: PricingModel[] }) {
  const { t } = useTranslation()
  const { testing } = useVideoCards()
  // An administrator also receives the ones that are not on offer.
  const onOffer = props.models.some(
    (model) => model.video_card && model.video_card.resolutions.length > 0
  )
  if (!onOffer) return null
  return (
    <Link
      to='/video-cards'
      className='video-card-entry group/entry focus-visible:ring-ring/50 flex h-14 shrink-0 items-center gap-3 rounded-2xl px-4 outline-none focus-visible:ring-3 xl:h-[4.5rem]'
    >
      <CardGlyph className='h-7 w-10.5' />
      <span className='flex min-w-0 flex-1 flex-col'>
        <span className='text-body flex items-center gap-1.5 font-semibold'>
          {t('Video cards')}
          {testing && (
            <NavTag className='border-white/35 bg-transparent text-white'>
              {t('Beta')}
            </NavTag>
          )}
        </span>
        <span className='text-body-sm text-white/80'>
          {t('Uses cards, not your balance')}
        </span>
      </span>
      <ArrowRight
        aria-hidden
        className='size-4 shrink-0 transition-transform group-hover/entry:translate-x-0.5'
      />
    </Link>
  )
}
