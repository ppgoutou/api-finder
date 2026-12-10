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
import type { CSSProperties } from 'react'

import type { GiftBoxStage } from '../types'

/*
 * Confetti that bursts out of the box when it opens: each piece flies to its
 * own spot (--x, --y), spins (--r) and takes one of the five festive colours.
 * Fixed values keep the burst the same on every render.
 */
const CONFETTI = Array.from({ length: 28 }, (_, i) => {
  const angle = (i / 28) * Math.PI * 2 + (i % 3) * 0.2
  const reach = 90 + ((i * 37) % 70)
  return {
    x: Math.round(Math.cos(angle) * reach),
    y: Math.round(Math.sin(angle) * reach * 0.8 - 60),
    r: (i * 97) % 720,
    tone: i % 5,
    delay: (i % 6) * 25,
  }
})

/** Snow drifting down the stage: left offset, size, duration and delay. */
const SNOW = Array.from({ length: 22 }, (_, i) => ({
  left: (i * 41) % 100,
  size: 2 + (i % 3),
  duration: 6 + ((i * 13) % 6),
  delay: -((i * 7) % 9),
}))

type GiftBoxSceneProps = {
  stage: GiftBoxStage
  /** The box opened on no prize: no light burst or confetti. */
  empty?: boolean
}

/** The snow, glow and light burst behind the gift box. */
export function GiftBoxBackdrop(props: GiftBoxSceneProps) {
  return (
    <div
      aria-hidden
      className='wg-backdrop'
      data-stage={props.stage}
      data-empty={props.empty || undefined}
    >
      {SNOW.map((flake) => (
        <span
          key={`${flake.left}-${flake.delay}`}
          className='wg-snow'
          style={
            {
              left: `${flake.left}%`,
              '--size': `${flake.size}px`,
              '--duration': `${flake.duration}s`,
              animationDelay: `${flake.delay}s`,
            } as CSSProperties
          }
        />
      ))}
      <span className='wg-glow' />
      <span className='wg-rays' />
    </div>
  )
}

/** The drawn gift box: it bobs while waiting, shakes, then bursts open. */
export function GiftBox(props: GiftBoxSceneProps) {
  return (
    <div
      className='wg-box'
      data-stage={props.stage}
      data-empty={props.empty || undefined}
      aria-hidden
    >
      <div className='wg-confetti'>
        {CONFETTI.map((piece) => (
          <span
            key={`${piece.x}-${piece.y}`}
            className='wg-confetti-piece'
            data-tone={piece.tone}
            style={
              {
                '--x': `${piece.x}px`,
                '--y': `${piece.y}px`,
                '--r': `${piece.r}deg`,
                animationDelay: `${piece.delay}ms`,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <svg viewBox='0 0 200 200' className='wg-box-art'>
        <defs>
          <linearGradient id='wg-red' x1='0' y1='0' x2='1' y2='1'>
            <stop offset='0' className='wg-stop-red-light' />
            <stop offset='1' className='wg-stop-red-dark' />
          </linearGradient>
          <linearGradient id='wg-gold' x1='0' y1='0' x2='1' y2='0'>
            <stop offset='0' className='wg-stop-gold-dark' />
            <stop offset='0.5' className='wg-stop-gold-light' />
            <stop offset='1' className='wg-stop-gold-dark' />
          </linearGradient>
          <pattern
            id='wg-dots'
            width='18'
            height='18'
            patternUnits='userSpaceOnUse'
          >
            <circle cx='4' cy='4' r='1.6' className='wg-dot' />
            <circle cx='13' cy='13' r='1.2' className='wg-dot' />
          </pattern>
        </defs>

        <ellipse cx='100' cy='186' rx='64' ry='8' className='wg-shadow' />

        <g className='wg-body'>
          <rect
            x='42'
            y='96'
            width='116'
            height='86'
            rx='8'
            fill='url(#wg-red)'
          />
          <rect
            x='42'
            y='96'
            width='116'
            height='86'
            rx='8'
            fill='url(#wg-dots)'
          />
          <rect x='90' y='96' width='20' height='86' fill='url(#wg-gold)' />
          <rect
            x='42'
            y='96'
            width='116'
            height='10'
            className='wg-inner-shade'
          />
        </g>

        <g className='wg-lid'>
          <rect
            x='34'
            y='76'
            width='132'
            height='26'
            rx='7'
            fill='url(#wg-red)'
          />
          <rect
            x='34'
            y='76'
            width='132'
            height='26'
            rx='7'
            fill='url(#wg-dots)'
          />
          <rect x='88' y='76' width='24' height='26' fill='url(#wg-gold)' />
          <path
            d='M100 76 C 82 50, 52 52, 60 70 C 66 80, 88 78, 100 76 Z'
            fill='url(#wg-gold)'
          />
          <path
            d='M100 76 C 118 50, 148 52, 140 70 C 134 80, 112 78, 100 76 Z'
            fill='url(#wg-gold)'
          />
          <path d='M96 78 L 84 96 L 92 94 L 94 102 Z' fill='url(#wg-gold)' />
          <path
            d='M104 78 L 116 96 L 108 94 L 106 102 Z'
            fill='url(#wg-gold)'
          />
          <circle cx='100' cy='76' r='8' className='wg-knot' />
        </g>

        <g className='wg-sparkles'>
          <path d='M30 52 l3 -9 l3 9 l9 3 l-9 3 l-3 9 l-3 -9 l-9 -3 Z' />
          <path d='M168 40 l2 -6 l2 6 l6 2 l-6 2 l-2 6 l-2 -6 l-6 -2 Z' />
          <path d='M170 128 l2 -6 l2 6 l6 2 l-6 2 l-2 6 l-2 -6 l-6 -2 Z' />
        </g>
      </svg>
    </div>
  )
}
