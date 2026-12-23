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
import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import type { StudioModel } from '@/features/video-studio/constants'
import { getLobeIcon } from '@/lib/lobe-icon'
import { useSystemConfigStore } from '@/stores/system-config-store'

import type { VideoCardPoolItem } from '../api'
import { cardsForVideo, lowestCardsForModel } from '../lib/cards'
import { modelCardLook, officialModelName } from '../lib/model-card-art'

interface PoolModelCardProps {
  item: VideoCardPoolItem
  /** The model as the studio offers it; missing while it is not on sale. */
  studio?: StudioModel
  /** The model's animated cover from the model plaza. */
  coverUrl?: string
}

/**
 * A model of the pool as a bank card: its model plaza cover with the name and
 * limits printed on it, and the cards each resolution takes underneath.
 */
export function PoolModelCard(props: PoolModelCardProps) {
  const { t } = useTranslation()
  const systemName = useSystemConfigStore((state) => state.config.systemName)
  const { item, studio } = props
  const name = officialModelName(studio?.label ?? item.model)
  const look = modelCardLook(props.coverUrl)

  const prices: { resolution: string; cards: number }[] = []
  for (const resolution of studio?.resolutions ?? []) {
    const cards = cardsForVideo([item], item.model, resolution)
    if (cards !== null) prices.push({ resolution, cards })
  }
  const lowest = lowestCardsForModel(item, studio?.resolutions ?? [])
  if (prices.length === 0 && lowest !== null) {
    prices.push({ resolution: '', cards: lowest })
  }

  let closed = ''
  if (!studio || lowest === null) closed = t('Not on offer right now')
  else if (studio.unavailable) closed = t('Under maintenance')

  const specs: { label: string; value: string }[] = []
  if (studio) {
    const [min, max] = studio.duration
    specs.push({
      label: t('Clip length'),
      value: t('{{min}}–{{max}} s', { min, max }),
    })
  }
  if (studio?.referenceLimits?.image) {
    specs.push({
      label: t('Reference images'),
      value: t('Up to {{count}} images', {
        count: studio.referenceLimits.image,
      }),
    })
  }

  return (
    <article className='pool-card' aria-label={name}>
      <div className='pool-card-stage'>
        <div
          className='pool-card-face'
          data-closed={closed !== ''}
          style={look.colors as CSSProperties}
        >
          {props.coverUrl && (
            <img
              className='pool-card-art'
              src={props.coverUrl}
              alt=''
              loading='lazy'
              style={look.image}
            />
          )}
          <div className='pool-card-scrim' />
          <div className='pool-card-shine' />
          <div className='pool-card-body'>
            <div className='pool-card-head'>
              {studio?.icon && (
                <span className='pool-card-logo' aria-hidden>
                  {/* The plain icon name selects the one-colour drawing. */}
                  {getLobeIcon(studio.icon.split('.')[0], 24)}
                </span>
              )}
              <h3 className='pool-card-name'>{name}</h3>
              <span className='pool-card-brand'>{systemName}</span>
            </div>
            <dl className='pool-card-specs'>
              {specs.map((spec) => (
                <div key={spec.label}>
                  <dt>{spec.label}</dt>
                  <dd>{spec.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>
      {/* Stands in for the print on the card where the card is too small. */}
      <div className='pool-card-caption' aria-hidden>
        <p className='font-semibold'>{name}</p>
        {specs[0] && <p className='text-muted-foreground'>{specs[0].value}</p>}
      </div>
      <ul className='pool-card-prices'>
        {prices.map((price) => (
          <li
            key={price.resolution}
            className='pool-card-price bg-card rounded-control border'
          >
            {price.resolution && (
              <span className='text-muted-foreground'>
                {price.resolution.toUpperCase()}
              </span>
            )}
            <span className='font-semibold tabular-nums'>
              {t('{{count}} cards', { count: price.cards })}
            </span>
          </li>
        ))}
      </ul>
      {closed ? (
        <Button variant='secondary' className='pool-card-action' disabled>
          {closed}
        </Button>
      ) : (
        <Button
          className='pool-card-action text-night bg-white font-semibold hover:bg-white/90'
          nativeButton={false}
          render={<Link to='/video-studio' search={{ model: item.model }} />}
        >
          {t('Generate with it')}
        </Button>
      )}
    </article>
  )
}
