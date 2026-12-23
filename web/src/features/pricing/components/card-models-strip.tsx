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
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { officialModelName } from '@/features/video-cards/lib/model-card-art'
import { getLobeIcon } from '@/lib/lobe-icon'

import { modelDisplayName } from '../lib/model-helpers'
import type { PricingModel } from '../types'

/**
 * The models this viewer gets for video cards alone. They have no price, so
 * the plaza names them in one row and leaves the rest to the video card page.
 */
export function CardModelsStrip(props: { models: PricingModel[] }) {
  const { t } = useTranslation()
  // An administrator also receives the ones that are not on offer.
  const offered = props.models.filter(
    (model) => model.video_card && model.video_card.resolutions.length > 0
  )
  if (offered.length === 0) return null
  return (
    <section
      aria-label={t('Models for video cards')}
      className='bg-card rounded-card flex flex-col gap-3 border p-4 sm:flex-row sm:items-center sm:justify-between'
    >
      <div className='flex min-w-0 flex-col gap-2'>
        <h2 className='text-heading-3'>{t('Models for video cards')}</h2>
        <p className='text-muted-foreground text-body-sm'>
          {t(
            'Paid for with video cards instead of balance, whatever the length of the video.'
          )}
        </p>
        <ul className='flex flex-wrap gap-x-5 gap-y-2 text-sm'>
          {offered.map((model) => (
            <li key={model.model_name} className='flex items-center gap-1.5'>
              {model.icon && (
                <span aria-hidden>{getLobeIcon(model.icon, 18)}</span>
              )}
              {officialModelName(modelDisplayName(model))}
            </li>
          ))}
        </ul>
      </div>
      <Button
        className='shrink-0 self-start sm:self-center'
        nativeButton={false}
        render={<Link to='/video-cards' />}
      >
        {t('See video cards')}
      </Button>
    </section>
  )
}
