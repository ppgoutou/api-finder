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
import { useEffect, useRef, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import type { StudioModel } from '@/features/video-studio/constants'
import { getLobeIcon } from '@/lib/lobe-icon'
import { useSystemConfigStore } from '@/stores/system-config-store'

import type { VideoCardPoolItem } from '../api'
import { cardsForVideo, lowestCardsForModel } from '../lib/cards'
import { modelCardBrand, officialModelName } from '../lib/model-card-art'
import { ModelCardScene, RibbonLight } from './model-card-effect'

interface PoolModelCardProps {
  item: VideoCardPoolItem
  /** The model as the studio offers it; missing while it is not on sale. */
  studio?: StudioModel
}

/** Lets the card's effects run only while the card is on the screen. */
function usePlaysInView() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = ref.current
    if (!element || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => {
      element.dataset.playing = String(entry.isIntersecting)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return ref
}

/**
 * A model of the pool as a bank card: the logo of the company behind it with
 * an effect of its own, the name and limits printed on it, and the cards each
 * resolution takes underneath.
 */
export function PoolModelCard(props: PoolModelCardProps) {
  const { t } = useTranslation()
  const systemName = useSystemConfigStore((state) => state.config.systemName)
  const { item, studio } = props
  const name = officialModelName(studio?.label ?? item.model)
  const brand = modelCardBrand(studio?.icon)
  const face = usePlaysInView()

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

  // The print on the card is English in every language, like a bank card's.
  const print: string[] = []
  let length = ''
  if (studio) {
    const [min, max] = studio.duration
    length = t('{{min}}–{{max}} s', { min, max })
    print.push(t('{{min}}–{{max}} s', { min, max, lng: 'en' }))
  }
  if (studio?.referenceLimits?.image) {
    print.push(
      t('Up to {{count}} images', {
        count: studio.referenceLimits.image,
        lng: 'en',
      })
    )
  }

  return (
    <article className='pool-card' aria-label={name}>
      <div className='pool-card-stage'>
        <div
          ref={face}
          className='pool-card-face'
          data-closed={closed !== ''}
          style={
            {
              '--card-edge': brand.edge,
              '--card-glow': brand.glow,
              '--card-logo': brand.logoSize,
            } as CSSProperties
          }
        >
          <ModelCardScene effect={brand.effect} glow={brand.glow} />
          {brand.logo && (
            <div className='pool-card-logo' data-effect={brand.effect}>
              <div className='pool-card-logo-motion'>
                {getLobeIcon(brand.logo, 160)}
                {brand.effect === 'ribbon' && <RibbonLight />}
              </div>
            </div>
          )}
          <div className='pool-card-scrim' />
          <div className='pool-card-shine' />
          <div className='pool-card-body' lang='en'>
            <div className='pool-card-head'>
              <span className='pool-card-company'>{brand.company}</span>
              <span className='pool-card-brand'>{systemName}</span>
            </div>
            <div>
              <h3 className='pool-card-name'>{name}</h3>
              <p className='pool-card-specs'>{print.join(' · ')}</p>
            </div>
          </div>
        </div>
      </div>
      {/* Stands in for the print on the card where the card is too small. */}
      <div className='pool-card-caption' aria-hidden>
        <p className='font-semibold'>{name}</p>
        {length && <p className='text-muted-foreground'>{length}</p>}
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
