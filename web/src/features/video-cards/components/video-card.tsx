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
import { Clock, Scaling, Undo2, Wallet, type LucideIcon } from 'lucide-react'
import { useReducedMotion } from 'motion/react'
import { useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'

import { SiteLogoMark, SiteNameMark } from '@/components/site-name-mark'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { formatCardDate } from '../lib/cards'
import {
  cardCompanies,
  modelCardBrand,
  modelFamily,
} from '../lib/model-card-art'
import { CardWeaveLayer } from './card-weave'
import { FoilMark } from './foil-mark'

const CARD_LOOP = '/video-card/card-loop.mp4'
const CARD_POSTER = '/video-card/card-poster.jpg'
/** Company logos that fit across the card's front. */
const FRONT_LOGOS = 6
/** Model series that fit in the two columns of the card's back. */
const BACK_SERIES = 8
/** The site's logo again and again on the stripe across the back. */
const STRIPE = [0, 1, 2, 3, 4]

/** A pool model as the card names it. */
export interface VideoCardModel {
  name: string
  label: string
  /** Model plaza icon, such as "Doubao.Color". */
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

/** How long the title is in Latin letters; an ideograph takes nearly two. */
function titleLength(title: string): number {
  let length = 0
  for (const letter of title) length += letter >= '\u2e80' ? 1.8 : 1
  return length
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
  const title = t('Fun video card')
  const companies = cardCompanies(props.models.map((model) => model.icon))
  const series = new Map(
    props.models.map((model) => [modelFamily(model.label), model.icon])
  )
  const rules: { icon: LucideIcon; text: string; struck?: boolean }[] = [
    { icon: Scaling, text: t('Charged by resolution') },
    { icon: Clock, text: t('Any length, same cards') },
    { icon: Undo2, text: t('Failed videos return cards') },
    { icon: Wallet, text: t('No exchange for balance'), struck: true },
  ]

  return (
    <div className={cn('video-card', props.className)}>
      <div className='video-card-flip' data-flipped={flipped}>
        <div className='video-card-face' aria-hidden={flipped}>
          <CardMedia still={Boolean(reduceMotion)} />
          <div className='video-card-scrim' />
          <CardWeaveLayer />
          <div className='video-card-body'>
            <div className='video-card-row items-start'>
              <span className='video-card-brand'>
                <SiteLogoMark
                  name={systemName}
                  variant='lockup'
                  className='video-card-lockup'
                />
              </span>
              <span className='flex flex-col items-end'>
                <span className='video-card-held card-foil'>{held}</span>
                <span className='video-card-until'>{validUntil}</span>
              </span>
            </div>
            <div>
              <div
                className='video-card-title card-foil card-emboss'
                style={
                  { '--title-length': titleLength(title) } as CSSProperties
                }
              >
                {title}
              </div>
              <div className='video-card-tagline'>
                {t('One card for every model · from {{count}} per video', {
                  count: props.fewestCards ?? 1,
                })}
              </div>
            </div>
          </div>
          <div
            className='video-card-strip'
            role='img'
            aria-label={`${t('Models it works with')}: ${[...series.keys()].join(', ')}`}
          >
            {companies.slice(0, FRONT_LOGOS).map((brand) => (
              <FoilMark key={brand.logo} brand={brand} />
            ))}
          </div>
          <div className='card-shine' />
        </div>

        <div className='video-card-face video-card-back' aria-hidden={!flipped}>
          <CardMedia still />
          <div className='video-card-scrim' />
          <CardWeaveLayer />
          <div className='video-card-stripe' aria-hidden>
            {STRIPE.map((copy) => (
              <span key={copy} className='contents'>
                <SiteNameMark
                  name={systemName}
                  className='video-card-stripe-name'
                />
                <SiteLogoMark
                  name={systemName}
                  variant='symbol'
                  className='video-card-stripe-symbol'
                />
              </span>
            ))}
          </div>
          <div className='video-card-body'>
            <div className='video-card-columns'>
              <div className='min-w-0'>
                <div className='video-card-label card-foil'>
                  {t('Card rules')}
                </div>
                <ul className='video-card-list'>
                  {rules.map((rule) => (
                    <li key={rule.text}>
                      <span className={cn(rule.struck && 'struck-icon')}>
                        <rule.icon aria-hidden />
                      </span>
                      <span>{rule.text}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <div className='video-card-label card-foil'>
                  {t('Models it works with')}
                </div>
                <ul className='video-card-list video-card-series'>
                  {[...series].slice(0, BACK_SERIES).map(([name, icon]) => (
                    <li key={name}>
                      {icon && <FoilMark brand={modelCardBrand(icon)} />}
                      <span>{name}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <div className='video-card-row video-card-foot'>
              <span className='font-semibold'>{held}</span>
              <span>{validUntil}</span>
            </div>
          </div>
          <div className='card-shine' />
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
