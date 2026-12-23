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
import { useReducedMotion } from 'motion/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { getLobeIcon } from '@/lib/lobe-icon'
import { cn } from '@/lib/utils'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { formatCardDate } from '../lib/cards'

const CARD_LOOP = '/video-card/card-loop.mp4'
const CARD_POSTER = '/video-card/card-poster.jpg'
/** Logos that fit on the card's front beside the label. */
const FRONT_LOGOS = 6
/** Model names that fit on the card's back. */
const BACK_MODELS = 4

/** A pool model as the card names it. */
export interface VideoCardModel {
  name: string
  label: string
  /** Model plaza icon, such as "Doubao.Color"; drawn in one colour here. */
  icon?: string
}

interface VideoCardProps {
  /** Cards the viewer holds; left out on a card shown as a picture only. */
  count?: number
  /** Unix seconds the next cards run out; left out when there are none. */
  expiresAt?: number
  models: readonly VideoCardModel[]
  /** The fewest cards a video takes; 1 when the pool is not known. */
  fewestCards?: number
  /** Lets a click turn the card over to its back. */
  flippable?: boolean
  className?: string
}

function modelLogo(model: VideoCardModel) {
  if (!model.icon) return null
  // The plain icon name selects the one-colour drawing of the logo.
  return getLobeIcon(model.icon.split('.')[0], 22)
}

function CardMedia(props: { still: boolean }) {
  if (props.still) {
    return <img className='video-card-media' src={CARD_POSTER} alt='' />
  }
  return (
    <video
      className='video-card-media'
      src={CARD_LOOP}
      poster={CARD_POSTER}
      autoPlay
      muted
      loop
      playsInline
      preload='metadata'
      aria-hidden
    />
  )
}

/**
 * The video card: footage under a holographic edge, with the logos of the
 * models it pays for printed on the front and the rules on the back.
 */
export function VideoCard(props: VideoCardProps) {
  const { t } = useTranslation()
  const reduceMotion = useReducedMotion()
  const systemName = useSystemConfigStore((state) => state.config.systemName)
  const [flipped, setFlipped] = useState(false)

  const validUntil = props.expiresAt
    ? t('Valid until {{date}}', { date: formatCardDate(props.expiresAt) })
    : ''
  const held =
    props.count === undefined
      ? ''
      : t('{{count}} cards', { count: props.count })
  const withLogo = props.models.filter((model) => model.icon)
  const rules = [
    t('Each video takes the cards shown for its resolution'),
    t('The length of the video does not change the number'),
    t('A failed video returns its cards automatically'),
    t('Cards cannot be turned back into balance'),
  ]

  return (
    <div className={cn('video-card', props.className)}>
      <div className='video-card-flip' data-flipped={flipped}>
        <div className='video-card-face' aria-hidden={flipped}>
          <CardMedia still={Boolean(reduceMotion)} />
          <div className='video-card-scrim' />
          <div className='video-card-sheen' />
          <div className='video-card-body'>
            <div className='video-card-row'>
              <span className='inline-flex items-center'>
                <span className='video-card-brand'>{systemName}</span>
                <span className='video-card-pill'>VIDEO CARD</span>
              </span>
              <span className='video-card-meta'>{validUntil}</span>
            </div>
            <div>
              <div className='video-card-title'>{t('Fun video card')}</div>
              <div className='video-card-tagline'>
                {t('One card for every model · from {{count}} per video', {
                  count: props.fewestCards ?? 1,
                })}
              </div>
            </div>
            <div className='video-card-row video-card-foot'>
              <span className='inline-flex min-w-0 items-center'>
                <span className='video-card-label'>
                  {t('Models it works with')}
                </span>
                <span className='video-card-logos'>
                  {withLogo.slice(0, FRONT_LOGOS).map((model) => (
                    <span
                      key={model.name}
                      role='img'
                      aria-label={model.label}
                      className='inline-flex'
                    >
                      {modelLogo(model)}
                    </span>
                  ))}
                </span>
              </span>
              <span className='video-card-meta'>{held}</span>
            </div>
          </div>
        </div>

        <div className='video-card-face video-card-back' aria-hidden={!flipped}>
          <CardMedia still />
          <div className='video-card-scrim' />
          <div className='video-card-foil' aria-hidden>
            {Array.from({ length: 4 }, () => `VIDEO CARD · ${systemName}`)
              .join(' · ')
              .toUpperCase()}
          </div>
          <div className='video-card-body'>
            <div className='video-card-columns'>
              <div className='min-w-0'>
                <div className='video-card-label'>{t('Card rules')}</div>
                <ul className='video-card-list'>
                  {rules.map((rule) => (
                    <li key={rule}>
                      <span>{rule}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className='min-w-0'>
                <div className='video-card-label'>
                  {t('Models it works with')}
                </div>
                <ul className='video-card-list'>
                  {props.models.slice(0, BACK_MODELS).map((model) => (
                    <li key={model.name}>
                      {modelLogo(model)}
                      <span>{model.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <div className='video-card-row video-card-foot'>
              <span className='video-card-meta'>{held}</span>
              <span className='video-card-meta'>{validUntil}</span>
            </div>
          </div>
        </div>
      </div>
      {props.flippable && (
        <Button
          variant='plain'
          size='inline'
          className='video-card-hit'
          aria-label={t('Flip the video card')}
          aria-pressed={flipped}
          onClick={() => setFlipped((current) => !current)}
        />
      )}
    </div>
  )
}
