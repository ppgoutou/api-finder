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
import { useId, type CSSProperties } from 'react'

import type { ModelCardEffect as Effect } from '../lib/model-card-art'

/** The drawing's size, and where the middle of the logo is on it. */
const WIDTH = 560
const HEIGHT = 353
const LOGO_X = 410
const LOGO_Y = 153

/** Outlines of the Gemini and Meta logos, on a 24 by 24 grid. */
const GEMINI_OUTLINE =
  'M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z'
const META_OUTLINE =
  'M6.897 4c1.915 0 3.516.932 5.43 3.376l.282-.373c.19-.246.383-.484.58-.71l.313-.35C14.588 4.788 15.792 4 17.225 4c1.273 0 2.469.557 3.491 1.516l.218.213c1.73 1.765 2.917 4.71 3.053 8.026l.011.392.002.25c0 1.501-.28 2.759-.818 3.7l-.14.23-.108.153c-.301.42-.664.758-1.086 1.009l-.265.142-.087.04a3.493 3.493 0 01-.302.118 4.117 4.117 0 01-1.33.208c-.524 0-.996-.067-1.438-.215-.614-.204-1.163-.56-1.726-1.116l-.227-.235c-.753-.812-1.534-1.976-2.493-3.586l-1.43-2.41-.544-.895-1.766 3.13-.343.592C7.597 19.156 6.227 20 4.356 20c-1.21 0-2.205-.42-2.936-1.182l-.168-.184c-.484-.573-.837-1.311-1.043-2.189l-.067-.32a8.69 8.69 0 01-.136-1.288L0 14.468c.002-.745.06-1.49.174-2.23l.1-.573c.298-1.53.828-2.958 1.536-4.157l.209-.34c1.177-1.83 2.789-3.053 4.615-3.16L6.897 4zm-.033 2.615l-.201.01c-.83.083-1.606.673-2.252 1.577l-.138.199-.01.018c-.67 1.017-1.185 2.378-1.456 3.845l-.004.022a12.591 12.591 0 00-.207 2.254l.002.188c.004.18.017.36.04.54l.043.291c.092.503.257.908.486 1.208l.117.137c.303.323.698.492 1.17.492 1.1 0 1.796-.676 3.696-3.641l2.175-3.4.454-.701-.139-.198C9.11 7.3 8.084 6.616 6.864 6.616zm10.196-.552l-.176.007c-.635.048-1.223.359-1.82.933l-.196.198c-.439.462-.887 1.064-1.367 1.807l.266.398c.18.274.362.56.55.858l.293.475 1.396 2.335.695 1.114c.583.926 1.03 1.6 1.408 2.082l.213.262c.282.326.529.54.777.673l.102.05c.227.1.457.138.718.138.176.002.35-.023.518-.073.338-.104.61-.32.813-.637l.095-.163.077-.162c.194-.459.29-1.06.29-1.785l-.006-.449c-.08-2.871-.938-5.372-2.2-6.798l-.176-.189c-.67-.683-1.444-1.074-2.27-1.074z'
/** Down the middle of the Meta ribbon, for the light that runs along it. */
const META_RIBBON =
  'M12 11.2C14 14.6 15.6 18.4 18.8 18.6C21.4 18.7 22.9 16.6 22.8 13.8C22.7 9.6 20.6 5.3 17.2 5.3C14.8 5.3 13.2 8.4 12 11.2C10.4 14.6 8.4 18.4 5.2 18.6C2.6 18.7 1.2 16.6 1.2 13.8C1.3 9.6 3.6 5.3 6.9 5.3C9.2 5.3 10.8 8.4 12 11.2'

const BYTEDANCE_COLORS = ['#325ab4', '#3c8cff', '#00c8d2', '#78e6dc']
const PIXEL_COLORS = ['#c4b5fd', '#f9a8d4', '#fdba74']

/** Evenly scattered numbers from 0 to 1, the same on every render. */
function scatter(index: number, seed: number): number {
  return (index * 0.618034 + seed * 0.324718) % 1
}

/** Starts an endless animation part way through, so that nothing is in step. */
function phase(duration: number, share: number): CSSProperties {
  return {
    animationDuration: `${duration}s`,
    animationDelay: `${(-duration * share).toFixed(2)}s`,
  }
}

const RINGS = [0, 1, 2].map((id) => ({ id, style: phase(4, id / 3) }))
const SPARKS = [
  [262, 74, 1.1],
  [312, 232, 0.8],
  [500, 250, 1],
  [522, 92, 0.7],
  [226, 170, 0.6],
  [350, 40, 0.55],
].map(([x, y, size], index) => ({
  transform: `translate(${x} ${y}) scale(${size}) translate(-12 -12)`,
  style: phase(4, index / 6),
}))
const GRAINS = Array.from({ length: 60 }, (_, index) => {
  // Two draws together crowd the grains around the middle of the hourglass.
  const spread = scatter(index, 1) + scatter(index * 7, 2) - 1
  return {
    id: index,
    x: LOGO_X + spread * 110,
    size: [1.4, 2, 2.8][index % 3],
    style: {
      ...phase([2, 2.7, 4][index % 3], scatter(index, 3)),
      '--drift': `${(scatter(index, 5) * 32 - 16).toFixed(0)}px`,
    } as CSSProperties,
  }
})
const DUNES = [252, 268, 285, 303, 322, 341]
const BARS = [38, 62, 50, 78, 64, 90, 74, 98, 84, 70, 96].map(
  (height, index) => ({
    x: 296 + index * 24,
    height,
    color: BYTEDANCE_COLORS[index % 4],
    style: phase([1.3, 1, 1.6, 2][index % 4], scatter(index, 1)),
  })
)
const BEADS = Array.from({ length: 16 }, (_, index) => ({
  id: index,
  x: 296 + scatter(index, 1) * 252,
  size: [1.2, 1.8, 2.4][index % 3],
  style: phase(index % 2 ? 2.7 : 4, scatter(index, 4)),
}))
const PIXELS = Array.from({ length: 20 }, (_, index) => ({
  id: index,
  x: 290 + scatter(index, 1) * 250,
  size: [5, 7, 10][index % 3],
  style: phase(index % 2 ? 2.7 : 4, scatter(index, 4)),
}))

/** A soft round light. */
function Light(props: {
  x: number
  y: number
  size: number
  color: string
  opacity: number
  className?: string
}) {
  const id = useId()
  return (
    <>
      <radialGradient id={id}>
        <stop stopColor={props.color} stopOpacity={props.opacity} />
        <stop
          offset='0.45'
          stopColor={props.color}
          stopOpacity={props.opacity * 0.62}
        />
        <stop offset='1' stopColor={props.color} stopOpacity='0' />
      </radialGradient>
      <circle
        className={props.className}
        cx={props.x}
        cy={props.y}
        r={props.size}
        fill={`url(#${id})`}
      />
    </>
  )
}

/** Copies of a logo's outline that spread out from behind it. */
function OutlineRings(props: {
  outline: string
  scale: number
  color: string
}) {
  return RINGS.map((ring) => (
    <g key={ring.id} className='pool-fx-ring' style={ring.style}>
      <path
        d={props.outline}
        transform={`translate(${LOGO_X} ${LOGO_Y}) scale(${props.scale}) translate(-12 -12)`}
        fill='none'
        stroke={props.color}
        strokeWidth={1.4 / props.scale}
      />
    </g>
  ))
}

function Orbit() {
  return (
    <>
      <g className='pool-fx-spin'>
        <Light x={502} y={153} size={118} color='#3186ff' opacity={0.8} />
        <Light x={410} y={61} size={118} color='#f94543' opacity={0.6} />
        <Light x={318} y={153} size={118} color='#fabc12' opacity={0.5} />
        <Light x={410} y={245} size={118} color='#08b962' opacity={0.6} />
      </g>
      <OutlineRings outline={GEMINI_OUTLINE} scale={7} color='#ffffff' />
      {SPARKS.map((spark) => (
        <g key={spark.transform} transform={spark.transform}>
          <path
            className='pool-fx-spark'
            d={GEMINI_OUTLINE}
            fill='#ffffff'
            style={spark.style}
          />
        </g>
      ))}
    </>
  )
}

function Sand() {
  const id = useId()
  return (
    <>
      <Light
        className='pool-fx-pulse'
        x={LOGO_X}
        y={169}
        size={170}
        color='#c79a5b'
        opacity={0.72}
      />
      <linearGradient id={`${id}-fade`}>
        <stop offset='0.27' stopColor='#ffffff' stopOpacity='0' />
        <stop offset='0.75' stopColor='#ffffff' />
      </linearGradient>
      {/* The dunes fade out towards the text on the left. */}
      <mask id={id}>
        <rect width={WIDTH} height={HEIGHT} fill={`url(#${id}-fade)`} />
      </mask>
      <g mask={`url(#${id})`}>
        {DUNES.map((y, index) => (
          <path
            key={y}
            className='pool-fx-dune'
            data-back={index % 2 === 0}
            d={`M-300 ${y}${'q50-26 100 0t100 0'.repeat(6)}`}
            fill='none'
            stroke='#ecd0a0'
            strokeWidth='2'
            opacity={0.36 + 0.07 * index}
          />
        ))}
      </g>
      {GRAINS.map((grain) => (
        <circle
          key={grain.id}
          className='pool-fx-grain'
          cx={grain.x}
          r={grain.size}
          fill='#ffe2b0'
          style={grain.style}
        />
      ))}
    </>
  )
}

function Equalizer() {
  return (
    <>
      <Light
        className='pool-fx-pulse'
        x={LOGO_X}
        y={173}
        size={180}
        color='#00c8d2'
        opacity={0.6}
      />
      <Light x={520} y={330} size={130} color='#3c8cff' opacity={0.5} />
      {BARS.map((bar) => (
        <rect
          key={bar.x}
          className='pool-fx-bar'
          x={bar.x}
          y={HEIGHT - bar.height}
          width='13'
          height={bar.height + 8}
          rx='3'
          fill={bar.color}
          opacity='0.5'
          style={bar.style}
        />
      ))}
      {BEADS.map((bead, index) => (
        <circle
          key={bead.id}
          className='pool-fx-rise'
          cx={bead.x}
          cy={HEIGHT}
          r={bead.size}
          fill={BYTEDANCE_COLORS[1 + (index % 3)]}
          style={bead.style}
        />
      ))}
    </>
  )
}

function Pixels() {
  return (
    <>
      <Light
        className='pool-fx-pulse'
        x={360}
        y={113}
        size={140}
        color='#a78bfa'
        opacity={0.62}
      />
      <Light x={470} y={223} size={130} color='#f472b6' opacity={0.5} />
      {PIXELS.map((pixel, index) => (
        <rect
          key={pixel.id}
          className='pool-fx-rise'
          x={pixel.x}
          y={HEIGHT}
          width={pixel.size}
          height={pixel.size}
          rx='1.5'
          fill={PIXEL_COLORS[index % 3]}
          style={pixel.style}
        />
      ))}
    </>
  )
}

function Scene(props: { effect: Effect; glow: string }) {
  switch (props.effect) {
    case 'orbit':
      return <Orbit />
    case 'sand':
      return <Sand />
    case 'equalizer':
      return <Equalizer />
    case 'pixels':
      return <Pixels />
    case 'ribbon':
      return (
        <>
          <Light
            className='pool-fx-pulse'
            x={LOGO_X}
            y={LOGO_Y}
            size={190}
            color='#0082fb'
            opacity={0.78}
          />
          <OutlineRings outline={META_OUTLINE} scale={9.4} color='#6db8ff' />
        </>
      )
    case 'swirl':
      return (
        <g className='pool-fx-spin'>
          <Light x={330} y={183} size={120} color='#04a6f0' opacity={0.7} />
          <Light x={490} y={113} size={120} color='#0df35e' opacity={0.55} />
          <Light x={420} y={243} size={100} color='#0bf2f9' opacity={0.45} />
          <Light x={390} y={63} size={80} color='#fff959' opacity={0.35} />
        </g>
      )
    case 'ripple':
      return (
        <>
          <Light
            className='pool-fx-pulse'
            x={LOGO_X}
            y={LOGO_Y}
            size={180}
            color='#ff6003'
            opacity={0.72}
          />
          {RINGS.map((ring) => (
            <circle
              key={ring.id}
              className='pool-fx-ring'
              cx={LOGO_X}
              cy={LOGO_Y}
              r='84'
              fill='none'
              stroke='#ffb27d'
              strokeWidth='1.6'
              style={ring.style}
            />
          ))}
        </>
      )
    default:
      return (
        <Light
          className='pool-fx-pulse'
          x={LOGO_X}
          y={LOGO_Y}
          size={180}
          color={props.glow}
          opacity={0.6}
        />
      )
  }
}

/** The moving scene behind the logo of a pool model's card. */
export function ModelCardScene(props: { effect: Effect; glow: string }) {
  return (
    <svg
      className='pool-card-scene'
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio='xMidYMid slice'
      aria-hidden
    >
      <Scene effect={props.effect} glow={`rgb(${props.glow})`} />
    </svg>
  )
}

/** The light that runs along the ribbon of the Meta logo, drawn over it. */
export function RibbonLight() {
  const id = useId()
  return (
    <svg className='pool-fx-ribbon' viewBox='0 0 24 24' aria-hidden>
      <clipPath id={id}>
        <path d={META_OUTLINE} clipRule='evenodd' />
      </clipPath>
      <filter id={`${id}-soft`} x='-1' y='-1' width='3' height='3'>
        <feGaussianBlur stdDeviation='0.75' />
      </filter>
      <g clipPath={`url(#${id})`}>
        <g filter={`url(#${id}-soft)`}>
          {[1, 0.7, 0.5, 0.34, 0.2].map((opacity, index) => (
            <circle
              key={opacity}
              className='pool-fx-runner'
              r={2.2 - index * 0.17}
              fill='#ffffff'
              opacity={opacity}
              style={{
                offsetPath: `path('${META_RIBBON}')`,
                // Each trails the one before it.
                animationDelay: `${(index * 0.14 - 4).toFixed(2)}s`,
              }}
            />
          ))}
        </g>
      </g>
    </svg>
  )
}
