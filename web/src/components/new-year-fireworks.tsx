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
import { useEffect, useRef, useState } from 'react'

import { cn } from '@/lib/utils'

/*
 * New Year decorations, shown only while the holiday theme is on: particle
 * fireworks and falling gold confetti drawn on two canvases over the hero.
 * They are decoration: hidden from assistive technology, never take pointer
 * events, stop drawing while off screen or in a background tab, and are left
 * out entirely for visitors who ask their system for less motion.
 */

type Rgb = readonly [number, number, number]

// Colours of real pyrotechnic salts, warm-biased for New Year.
const SHELLS: readonly { core: Rgb; tip: Rgb }[] = [
  { core: [255, 214, 140], tip: [255, 170, 60] }, // charcoal gold
  { core: [255, 236, 200], tip: [255, 196, 110] }, // champagne
  { core: [255, 250, 240], tip: [210, 225, 255] }, // magnesium silver
  { core: [255, 120, 90], tip: [255, 60, 50] }, // strontium red
  { core: [190, 160, 255], tip: [140, 100, 255] }, // violet
  { core: [140, 190, 255], tip: [70, 130, 255] }, // copper blue
]
const SHELL_KINDS = [
  'peony',
  'peony',
  'chrysanthemum',
  'willow',
  'willow',
  'ring',
  'crackle',
] as const
type ShellKind = (typeof SHELL_KINDS)[number]

const CONFETTI_COLOURS: readonly Rgb[] = [
  [246, 196, 83],
  [255, 224, 140],
  [214, 160, 50],
  [250, 240, 215],
  [190, 150, 255],
]

const TAU = Math.PI * 2
const ROCKET_GRAVITY = 0.14

type Spark = {
  x: number
  y: number
  px: number
  py: number
  vx: number
  vy: number
  drag: number
  gravity: number
  life: number
  decay: number
  width: number
  core: Rgb
  tip: Rgb
  trail: boolean
  crackle: boolean
  age: number
}

type Rocket = { x: number; y: number; vx: number; vy: number; wobble: number }
type Flash = { x: number; y: number; alpha: number; radius: number }

function random(min: number, max: number): number {
  return min + Math.random() * (max - min)
}

function pick<T>(list: readonly T[]): T {
  return list[Math.floor(Math.random() * list.length)]
}

function rgba(colour: Rgb, alpha: number): string {
  return `rgba(${colour[0]},${colour[1]},${colour[2]},${alpha.toFixed(3)})`
}

/** The first minutes of 1 January, when the show turns into a finale. */
function isNewYearFinale(now: Date): boolean {
  return (
    now.getMonth() === 0 &&
    now.getDate() === 1 &&
    now.getHours() === 0 &&
    now.getMinutes() < 2
  )
}

/** Sizes a canvas to its box at the screen's pixel density. */
function fitCanvas(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d')
  const width = canvas.offsetWidth
  const height = canvas.offsetHeight
  const ratio = Math.min(2, window.devicePixelRatio || 1)
  canvas.width = Math.round(width * ratio)
  canvas.height = Math.round(height * ratio)
  context?.setTransform(ratio, 0, 0, ratio, 0, 0)
  return { context, width, height }
}

/**
 * Starts the fireworks on `canvas` and returns a function that draws one
 * frame. Shells rise from below, burst at their apex as a sphere seen from
 * the side, start white-hot, take their colour, fall under gravity and
 * flicker out, lighting the sky for a moment.
 */
function createFireworks(canvas: HTMLCanvasElement) {
  let { context, width, height } = fitCanvas(canvas)
  const rockets: Rocket[] = []
  const sparks: Spark[] = []
  const flashes: Flash[] = []
  let nextLaunch = 0

  const layout = () => {
    // Phones get smaller, fewer shells high above the copy; wide screens
    // keep them right of the headline.
    const narrow = width < 640
    return {
      scale: narrow ? 0.7 : 1,
      zone: narrow ? [0.15, 0.85] : [0.52, 0.95],
      apex: narrow ? [0.14, 0.34] : [0.18, 0.44],
      gap: narrow ? [1100, 2000] : [900, 1700],
    }
  }

  const launch = () => {
    const shape = layout()
    const apexY = height * random(shape.apex[0], shape.apex[1])
    rockets.push({
      x: width * random(shape.zone[0], shape.zone[1]),
      y: height + 6,
      vx: random(-0.4, 0.4),
      vy: -Math.sqrt(2 * ROCKET_GRAVITY * (height - apexY)),
      wobble: random(0, TAU),
    })
  }

  const burst = (rocket: Rocket) => {
    const scale = layout().scale
    const kind: ShellKind = pick(SHELL_KINDS)
    const shell = kind === 'willow' ? SHELLS[0] : pick(SHELLS)
    let count = 110
    if (kind === 'willow') count = 150
    if (kind === 'ring') count = 54
    count = Math.round(count * (0.6 + 0.4 * scale))
    const speed = (kind === 'willow' ? 4.4 : 5.6) * scale * random(0.85, 1.15)
    const tilt = random(0.3, 0.9)
    const spin = random(0, TAU)
    let decay = 0.012
    if (kind === 'willow') decay = 0.0055
    if (kind === 'chrysanthemum') decay = 0.009

    for (let i = 0; i < count; i++) {
      let dx: number
      let dy: number
      let dz = 0
      if (kind === 'ring') {
        const angle = (i / count) * TAU
        const cx = Math.cos(angle)
        const cy = Math.sin(angle) * tilt
        dx = cx * Math.cos(spin) - cy * Math.sin(spin)
        dy = cx * Math.sin(spin) + cy * Math.cos(spin)
      } else {
        // Even points on a sphere, so the shell has depth.
        const u = random(-1, 1)
        const theta = random(0, TAU)
        const ring = Math.sqrt(1 - u * u)
        dx = ring * Math.cos(theta)
        dy = ring * Math.sin(theta)
        dz = u
      }
      const velocity = speed * random(0.92, 1.06)
      sparks.push({
        x: rocket.x,
        y: rocket.y,
        px: rocket.x,
        py: rocket.y,
        vx: dx * velocity + rocket.vx * 0.3,
        vy: dy * velocity + rocket.vy * 0.2,
        drag: kind === 'willow' ? 0.955 : 0.962,
        gravity: (kind === 'willow' ? 0.025 : 0.045) * scale,
        life: 1,
        decay: decay * random(0.8, 1.2),
        width: (kind === 'willow' ? 1.3 : 1.8) * (1 + dz * 0.35) * scale,
        core: shell.core,
        tip: shell.tip,
        trail: kind === 'chrysanthemum' || kind === 'willow',
        crackle: kind === 'crackle',
        age: 0,
      })
    }
    flashes.push({ x: rocket.x, y: rocket.y, alpha: 1, radius: 260 * scale })
  }

  const ember = (from: Spark, overrides: Partial<Spark>): Spark => ({
    x: from.x,
    y: from.y,
    px: from.x,
    py: from.y,
    vx: 0,
    vy: 0,
    drag: 0.9,
    gravity: 0.02,
    life: 0.5,
    decay: 0.04,
    width: 1,
    core: from.tip,
    tip: from.tip,
    trail: false,
    crackle: false,
    age: 20,
    ...overrides,
  })

  const drawFrame = (now: number, dt: number) => {
    if (!context) return
    if (now > nextLaunch) {
      const finale = isNewYearFinale(new Date())
      const gap = layout().gap
      launch()
      if (finale || Math.random() < 0.25) {
        window.setTimeout(launch, random(120, 360))
      }
      nextLaunch = now + random(gap[0], gap[1]) * (finale ? 0.35 : 1)
    }

    // Fade what is there, keeping the canvas see-through over the video.
    context.globalCompositeOperation = 'destination-out'
    context.fillStyle = `rgba(0,0,0,${(0.2 * dt).toFixed(3)})`
    context.fillRect(0, 0, width, height)
    context.globalCompositeOperation = 'lighter'
    context.lineCap = 'round'

    for (let i = flashes.length - 1; i >= 0; i--) {
      const flash = flashes[i]
      const glow = context.createRadialGradient(
        flash.x,
        flash.y,
        0,
        flash.x,
        flash.y,
        flash.radius
      )
      glow.addColorStop(
        0,
        `rgba(255,220,170,${(0.14 * flash.alpha).toFixed(3)})`
      )
      glow.addColorStop(1, 'rgba(255,200,140,0)')
      context.fillStyle = glow
      context.fillRect(
        flash.x - flash.radius,
        flash.y - flash.radius,
        flash.radius * 2,
        flash.radius * 2
      )
      flash.alpha *= Math.pow(0.8, dt)
      if (flash.alpha < 0.03) flashes.splice(i, 1)
    }

    const scale = layout().scale
    for (let i = rockets.length - 1; i >= 0; i--) {
      const rocket = rockets[i]
      rocket.wobble += 0.3 * dt
      rocket.x += (rocket.vx + Math.sin(rocket.wobble) * 0.25) * dt
      rocket.y += rocket.vy * dt
      rocket.vy += ROCKET_GRAVITY * dt
      context.fillStyle = 'rgba(255,230,180,0.9)'
      context.beginPath()
      context.arc(rocket.x, rocket.y, 1.6 * scale, 0, TAU)
      context.fill()
      // The lift charge throws sparks behind the shell.
      for (let k = 0; k < 2; k++) {
        sparks.push({
          x: rocket.x,
          y: rocket.y,
          px: rocket.x,
          py: rocket.y,
          vx: random(-0.5, 0.5),
          vy: random(0.4, 1.6),
          drag: 0.92,
          gravity: 0.02,
          life: random(0.4, 0.7),
          decay: 0.045,
          width: 1.1 * scale,
          core: [255, 220, 160],
          tip: [255, 150, 60],
          trail: false,
          crackle: false,
          age: 0,
        })
      }
      if (rocket.vy >= -0.6) {
        burst(rocket)
        rockets.splice(i, 1)
      }
    }

    for (let i = sparks.length - 1; i >= 0; i--) {
      const spark = sparks[i]
      spark.px = spark.x
      spark.py = spark.y
      spark.vx *= Math.pow(spark.drag, dt)
      spark.vy *= Math.pow(spark.drag, dt)
      spark.vy += spark.gravity * dt
      spark.x += spark.vx * dt
      spark.y += spark.vy * dt
      spark.life -= spark.decay * dt
      spark.age += dt
      if (spark.life <= 0) {
        // Crackle stars end in a pop of white glitter.
        if (spark.crackle) {
          for (let k = 0; k < 4; k++) {
            sparks.push(
              ember(spark, {
                vx: random(-1.2, 1.2),
                vy: random(-1.2, 1.2),
                gravity: 0.01,
                life: 0.6,
                decay: 0.05,
                core: [255, 255, 255],
                tip: [255, 240, 210],
              })
            )
          }
        }
        sparks.splice(i, 1)
        continue
      }
      // White-hot at the burst, then its colour, then a dim ember.
      const heat = Math.max(0, 1 - spark.age / 5)
      const base = spark.life > 0.45 ? spark.core : spark.tip
      const colour: Rgb = [
        Math.round(base[0] + (255 - base[0]) * heat),
        Math.round(base[1] + (255 - base[1]) * heat),
        Math.round(base[2] + (255 - base[2]) * heat),
      ]
      let alpha = Math.min(1, spark.life * 1.4)
      if (spark.life < 0.35 && Math.random() < 0.45) alpha *= 0.15
      context.strokeStyle = rgba(colour, alpha * 0.14)
      context.lineWidth = spark.width * 3.2
      context.beginPath()
      context.moveTo(spark.px, spark.py)
      context.lineTo(spark.x, spark.y)
      context.stroke()
      context.strokeStyle = rgba(colour, alpha)
      context.lineWidth = spark.width
      context.beginPath()
      context.moveTo(spark.px, spark.py)
      context.lineTo(spark.x, spark.y)
      context.stroke()
      if (spark.trail && Math.random() < 0.18 * dt) {
        sparks.push(
          ember(spark, {
            vx: spark.vx * 0.1,
            vy: spark.vy * 0.1 + 0.2,
            gravity: 0.03,
            decay: 0.03,
            width: spark.width * 0.6,
            tip: [200, 90, 30],
          })
        )
      }
    }
  }

  launch()
  return {
    drawFrame,
    resize: () => ({ context, width, height } = fitCanvas(canvas)),
  }
}

type ConfettiBit = {
  x: number
  y: number
  fall: number
  sway: number
  swaySpeed: number
  angle: number
  spin: number
  flip: number
  flipSpeed: number
  width: number
  height: number
  colour: Rgb
}

/**
 * Gold paper confetti: each bit tumbles, shows its darker back when it
 * flips, and falls slower while it lies flat against the air.
 */
function createConfetti(canvas: HTMLCanvasElement) {
  let { context, width, height } = fitCanvas(canvas)
  const count = width < 640 ? 14 : 38
  const bits: ConfettiBit[] = Array.from({ length: count }, () => ({
    x: random(0, width),
    y: random(-height, height),
    fall: random(0.5, 1.2),
    sway: random(0, TAU),
    swaySpeed: random(0.01, 0.03),
    angle: random(0, TAU),
    spin: random(-0.03, 0.03),
    flip: random(0, TAU),
    flipSpeed: random(0.05, 0.12),
    width: random(5, 8),
    height: random(9, 14),
    colour: pick(CONFETTI_COLOURS),
  }))

  const drawFrame = (_now: number, dt: number) => {
    if (!context) return
    context.clearRect(0, 0, width, height)
    for (const bit of bits) {
      bit.sway += bit.swaySpeed * dt
      bit.angle += bit.spin * dt
      bit.flip += bit.flipSpeed * dt
      bit.x += Math.sin(bit.sway) * 0.6 * dt
      const face = Math.cos(bit.flip)
      bit.y += bit.fall * (0.6 + 0.4 * (1 - Math.abs(face))) * dt
      if (bit.y > height + 20) {
        bit.y = -20
        bit.x = random(0, width)
      }
      const shade = (0.55 + 0.45 * Math.abs(face)) * (face < 0 ? 0.7 : 1)
      context.save()
      context.translate(bit.x, bit.y)
      context.rotate(bit.angle)
      context.scale(1, face)
      context.fillStyle = rgba(
        [
          Math.round(bit.colour[0] * shade),
          Math.round(bit.colour[1] * shade),
          Math.round(bit.colour[2] * shade),
        ],
        0.9
      )
      context.fillRect(-bit.width / 2, -bit.height / 2, bit.width, bit.height)
      context.restore()
    }
  }

  return {
    drawFrame,
    resize: () => ({ context, width, height } = fitCanvas(canvas)),
  }
}

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

/** Fireworks and gold confetti over their positioned parent. */
export function NewYearFireworks(props: { className?: string }) {
  const fireworksRef = useRef<HTMLCanvasElement>(null)
  const confettiRef = useRef<HTMLCanvasElement>(null)
  const [calm] = useState(prefersReducedMotion)

  useEffect(() => {
    const fireworksCanvas = fireworksRef.current
    const confettiCanvas = confettiRef.current
    if (calm || !fireworksCanvas || !confettiCanvas) return
    // jsdom and very old browsers have no 2D canvas.
    if (!fireworksCanvas.getContext('2d')) return

    const layers = [
      createFireworks(fireworksCanvas),
      createConfetti(confettiCanvas),
    ]
    let frame = 0
    let last = performance.now()
    let visible = true

    const tick = (now: number) => {
      // Frame steps are measured against 60 fps; a long pause counts as three.
      const dt = Math.min(3, (now - last) / 16.67)
      last = now
      for (const layer of layers) layer.drawFrame(now, dt)
      frame = window.requestAnimationFrame(tick)
    }
    const start = () => {
      if (frame || !visible) return
      last = performance.now()
      frame = window.requestAnimationFrame(tick)
    }
    const stop = () => {
      window.cancelAnimationFrame(frame)
      frame = 0
    }

    const observer =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver((entries) => {
            visible = entries.some((entry) => entry.isIntersecting)
            if (visible) start()
            else stop()
          })
        : null
    observer?.observe(fireworksCanvas)
    const onResize = () => {
      for (const layer of layers) layer.resize()
    }
    window.addEventListener('resize', onResize)
    start()

    return () => {
      stop()
      observer?.disconnect()
      window.removeEventListener('resize', onResize)
    }
  }, [calm])

  if (calm) return null
  return (
    <div
      aria-hidden
      data-testid='new-year-fireworks'
      className={cn(
        'pointer-events-none absolute inset-0 overflow-hidden',
        props.className
      )}
    >
      <canvas ref={fireworksRef} className='absolute inset-0 size-full' />
      <canvas ref={confettiRef} className='absolute inset-0 size-full' />
    </div>
  )
}
