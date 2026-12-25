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
import { Clock, Image } from 'lucide-react'
import { useEffect, useRef, type CSSProperties, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { SiteLogoMark } from '@/components/site-name-mark'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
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

/** The one card that plays its whole effect; on the others only logos move. */
let playing: HTMLElement | null = null

function play(card: HTMLElement | null) {
  if (playing === card) return
  if (playing) playing.dataset.active = 'false'
  if (card) card.dataset.active = 'true'
  playing = card
}

/**
 * Keeps the card still while it is off the screen, and plays its whole effect
 * while the pointer is on it, or from a touch until another card is touched.
 */
function useCardPlay() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const card = ref.current
    if (!card) return
    const stop = () => {
      if (playing === card) play(null)
    }
    if (typeof IntersectionObserver === 'undefined') return stop
    const observer = new IntersectionObserver(([entry]) => {
      card.dataset.playing = String(entry.isIntersecting)
      if (!entry.isIntersecting) stop()
    })
    observer.observe(card)
    return () => {
      observer.disconnect()
      stop()
    }
  }, [])
  return {
    ref,
    onPointerEnter: () => play(ref.current),
    onPointerLeave: (event: PointerEvent) => {
      if (event.pointerType === 'mouse') play(null)
    },
  }
}

/** The place of a model card while the model behind it is still loading. */
export function PoolModelCardSkeleton() {
  return (
    <div className='pool-card' aria-hidden>
      <div className='pool-card-stage'>
        <Skeleton className='rounded-card size-full' />
      </div>
      <div className='pool-card-caption'>
        <Skeleton className='h-7' />
      </div>
      <Skeleton className='rounded-control h-10.5' />
      <Skeleton className='pool-card-action rounded-control' />
    </div>
  )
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
  const face = useCardPlay()

  // Resolutions that take the same number of cards share one cell.
  const offered = studio?.resolutions ?? []
  const groups: { cards: number; at: number[] }[] = []
  offered.forEach((resolution, at) => {
    const cards = cardsForVideo([item], item.model, resolution)
    if (cards === null) return
    const group = groups.find((entry) => entry.cards === cards)
    if (group) group.at.push(at)
    else groups.push({ cards, at: [at] })
  })
  const prices = groups.map((group) => {
    const names = group.at.map((at) => offered[at].toUpperCase())
    const span = (group.at.at(-1) ?? 0) - group.at[0] + 1
    // Three or more in a row read as a range.
    const inARow = names.length >= 3 && span === names.length
    return {
      cards: group.cards,
      resolution: inARow ? `${names[0]}–${names.at(-1)}` : names.join(' / '),
    }
  })
  const lowest = lowestCardsForModel(item, offered)
  if (prices.length === 0 && lowest !== null) {
    prices.push({ resolution: '', cards: lowest })
  }

  let closed = ''
  if (!studio || lowest === null) closed = t('Not on offer right now')
  else if (studio.unavailable) closed = t('Under maintenance')

  const [min, max] = studio?.duration ?? []
  const images = studio?.referenceLimits?.image

  return (
    <article className='pool-card' aria-label={name}>
      <div
        className='pool-card-stage'
        onPointerEnter={face.onPointerEnter}
        onPointerLeave={face.onPointerLeave}
      >
        <div
          ref={face.ref}
          className='pool-card-face'
          data-closed={closed !== ''}
          style={{ '--card-logo': brand.logoSize } as CSSProperties}
        >
          <ModelCardScene effect={brand.effect} />
          {brand.logo && (
            <div className='pool-card-logo' data-effect={brand.effect}>
              <div className='pool-card-logo-motion'>
                {getLobeIcon(brand.logo, 160)}
                {brand.effect === 'ribbon' && <RibbonLight />}
              </div>
            </div>
          )}
          <div className='pool-card-scrim' />
          <div className='card-shine' />
          {/* The print is English in every language, like a bank card's. */}
          <div className='pool-card-body' lang='en'>
            <div className='pool-card-head'>
              <span className='pool-card-company card-foil'>
                {brand.company}
              </span>
              <span className='pool-card-brand'>
                <SiteLogoMark
                  name={systemName}
                  variant='symbol'
                  className='pool-card-symbol'
                />
              </span>
            </div>
            <div>
              <h3 className='pool-card-name card-foil card-emboss'>{name}</h3>
              <p className='pool-card-specs'>
                {studio && (
                  <span>
                    <Clock aria-hidden />
                    {t('{{min}}–{{max}} s', { min, max, lng: 'en' })}
                  </span>
                )}
                {!!images && (
                  <span>
                    <Image aria-hidden />
                    <span aria-hidden>{images}</span>
                    <span className='sr-only'>
                      {t('Up to {{count}} images', { count: images })}
                    </span>
                  </span>
                )}
              </p>
            </div>
          </div>
        </div>
      </div>
      {/* Stands in for the print on the card where the card is too small. */}
      <div className='pool-card-caption' aria-hidden>
        <p className='font-semibold'>{name}</p>
        {studio && (
          <p className='text-muted-foreground'>
            {t('{{min}}–{{max}} s', { min, max })}
          </p>
        )}
      </div>
      <ul className='pool-card-prices'>
        {prices.map((price) => (
          <li
            key={price.resolution}
            className='pool-card-price bg-card rounded-control border'
          >
            {price.resolution && (
              <span className='text-muted-foreground'>{price.resolution}</span>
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
          {t('Generate')}
        </Button>
      )}
    </article>
  )
}
