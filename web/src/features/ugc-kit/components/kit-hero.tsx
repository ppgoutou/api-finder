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
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  type CarouselApi,
} from '@/components/ui/carousel'
import { ShowcaseVideo } from '@/features/home/components/showcase-video'
import { useStudioGallery } from '@/features/video-studio/hooks/use-studio-gallery'
import { cn } from '@/lib/utils'

interface KitHeroProps {
  primaryCta: ReactNode
  secondaryCta: ReactNode
}

/**
 * AI UGC examples shipped with the page, in `web/public/ugc-kit-media/`. Not
 * `ugc-kit/`: a folder named like the page makes the static server redirect
 * `/ugc-kit` to `/ugc-kit/` and back, so the page never loads.
 */
const KIT_CLIP_COUNT = 6
const AUTOPLAY_MS = 1000

/** Where a phone stands relative to the centred one. */
function phoneStyle(offset: number) {
  if (offset === 0) return 'z-0 -translate-y-6 scale-100 opacity-100'
  if (offset === -1) {
    return 'translate-x-[18%] -rotate-6 scale-[0.82] opacity-75'
  }
  if (offset === 1) {
    return '-translate-x-[18%] rotate-6 scale-[0.82] opacity-75'
  }
  return 'scale-75 opacity-25'
}

/**
 * Phone frames that slide left and right: the centred clip is raised and
 * plays with a sound button, its neighbours tilt behind it. Moves on by
 * itself until the visitor drags, hovers or presses a control.
 */
function PhoneCarousel() {
  const { t } = useTranslation()
  const gallery = useStudioGallery().items
  const [api, setApi] = useState<CarouselApi>()
  const [selected, setSelected] = useState(0)
  // Hovered or dragged: wait. Sound turned on: stay on that clip.
  const [hovered, setHovered] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [held, setHeld] = useState(false)
  const paused = hovered || dragging || held

  // Our own UGC works from the studio gallery lead, then the examples.
  const ugcWorks = gallery
    .filter((item) => item.video && /\bugc\b|review|unbox/i.test(item.title))
    .map((item) => ({
      key: item.video,
      title: item.title,
      video: item.video,
      poster: item.poster,
    }))
  const examples = Array.from({ length: KIT_CLIP_COUNT }, (_, index) => ({
    key: `ugc-${index + 1}`,
    title: t('AI UGC example {{n}}', { n: index + 1 }),
    video: `/ugc-kit-media/ugc-${index + 1}.mp4`,
    poster: `/ugc-kit-media/ugc-${index + 1}.jpg`,
  }))
  const clips = [...ugcWorks, ...examples]
  const count = clips.length

  useEffect(() => {
    if (!api) return
    const onSelect = () => {
      setSelected(api.selectedScrollSnap())
      setHeld(false)
    }
    const grab = () => setDragging(true)
    const release = () => setDragging(false)
    onSelect()
    api.on('select', onSelect)
    api.on('reInit', onSelect)
    api.on('pointerDown', grab)
    api.on('pointerUp', release)
    return () => {
      api.off('select', onSelect)
      api.off('reInit', onSelect)
      api.off('pointerDown', grab)
      api.off('pointerUp', release)
    }
  }, [api])

  useEffect(() => {
    if (!api || paused) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    // Restarts on every move, so each clip gets its full turn.
    const timer = window.setTimeout(() => api.scrollNext(), AUTOPLAY_MS)
    return () => window.clearTimeout(timer)
  }, [api, paused, selected])

  return (
    <div
      className='relative mx-auto mt-12 max-w-4xl'
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') setHovered(true)
      }}
      onPointerLeave={() => setHovered(false)}
    >
      <div
        aria-hidden
        className='pointer-events-none absolute inset-x-16 bottom-10 h-24 rounded-full bg-[radial-gradient(closest-side,rgba(239,68,68,0.35),transparent)] blur-2xl'
      />
      <Carousel
        setApi={setApi}
        opts={{ loop: true, align: 'center' }}
        aria-label={t('AI UGC video examples')}
      >
        <CarouselContent className='py-12'>
          {clips.map((clip, index) => {
            let offset = (index - selected + count) % count
            if (offset > count / 2) offset -= count
            const active = offset === 0
            return (
              <CarouselItem
                key={clip.key}
                aria-label={t('{{current}} of {{total}}', {
                  current: index + 1,
                  total: count,
                })}
                className={cn(
                  'relative basis-[48%] sm:basis-[30%] lg:basis-[26%]',
                  active && 'z-20',
                  Math.abs(offset) === 1 && 'z-10'
                )}
              >
                <div
                  onClick={() => {
                    if (!active) api?.scrollTo(index)
                  }}
                  onClickCapture={(event) => {
                    // The sound button: keep this clip until the visitor moves on.
                    if (active && event.target !== event.currentTarget) {
                      setHeld(true)
                    }
                  }}
                  className={cn(
                    'relative aspect-[9/16] overflow-hidden rounded-[1.75rem] border border-white/15 bg-black shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)] ring-4 ring-white/[0.04] transition-[transform,opacity] duration-500 ease-out',
                    !active && 'cursor-pointer',
                    phoneStyle(offset)
                  )}
                >
                  {Math.abs(offset) <= 1 ? (
                    <ShowcaseVideo
                      // Leaving the centre remounts the clip, muted again.
                      key={active ? 'active' : 'side'}
                      src={clip.video}
                      poster={clip.poster}
                      label={clip.title}
                      eager={active}
                      soundToggle={active}
                      allowControls={false}
                      soundToggleClassName='top-auto bottom-3 right-1/2 translate-x-1/2'
                      className='size-full object-cover'
                    />
                  ) : (
                    <img
                      src={clip.poster}
                      alt=''
                      loading='lazy'
                      className='size-full object-cover'
                    />
                  )}
                  <span className='pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/50 to-transparent' />
                  <span className='pointer-events-none absolute top-2.5 left-1/2 h-1.5 w-12 -translate-x-1/2 rounded-full bg-white/25' />
                </div>
              </CarouselItem>
            )
          })}
        </CarouselContent>
        <div
          aria-hidden
          className='from-night pointer-events-none absolute inset-y-0 left-0 z-20 w-[12%] bg-gradient-to-r to-transparent'
        />
        <div
          aria-hidden
          className='from-night pointer-events-none absolute inset-y-0 right-0 z-20 w-[12%] bg-gradient-to-l to-transparent'
        />
        <CarouselPrevious
          variant='secondary'
          size='icon'
          className='bg-ink/70 hover:bg-ink/90 left-2 z-30 rounded-full border border-white/15 text-white sm:left-6'
        />
        <CarouselNext
          variant='secondary'
          size='icon'
          className='bg-ink/70 hover:bg-ink/90 right-2 z-30 rounded-full border border-white/15 text-white sm:right-6'
        />
      </Carousel>
      <div className='flex justify-center gap-2'>
        {clips.map((clip, index) => (
          <Button
            key={clip.key}
            type='button'
            variant='ghost'
            size='icon'
            aria-label={clip.title}
            aria-current={index === selected}
            onClick={() => api?.scrollTo(index)}
            className={cn(
              'h-1.5 min-w-0 rounded-full p-0 transition-all',
              index === selected
                ? 'bg-white w-6'
                : 'w-1.5 bg-white/30 hover:bg-white/50'
            )}
          />
        ))}
      </div>
    </div>
  )
}

/** First screen: the promise, two calls to action and clips in phones. */
export function KitHero(props: KitHeroProps) {
  const { t } = useTranslation()
  const perks = [
    t('Free to unlock'),
    t('{{count}} video templates', { count: 8 }),
    t('Copy-ready prompts'),
    t('Each prompt opens in the studio'),
  ]

  return (
    <section className='relative isolate overflow-hidden px-6 pt-32 pb-16 md:pt-40 md:pb-24'>
      <div
        aria-hidden
        className='pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_55%_45%_at_15%_10%,rgba(239,68,68,0.32),transparent_70%),radial-gradient(ellipse_50%_45%_at_85%_15%,rgba(168,85,247,0.25),transparent_70%),radial-gradient(ellipse_60%_40%_at_50%_100%,rgba(59,130,246,0.15),transparent_70%)]'
      />
      <div
        aria-hidden
        className='pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(rgba(255,255,255,0.04)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.04)_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_70%_60%_at_50%_30%,black,transparent)] bg-[size:72px_72px]'
      />

      <div className='mx-auto max-w-5xl text-center'>
        <span className='text-eyebrow border-destructive/40 bg-destructive/15 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-white/90 uppercase'>
          <span className='relative flex size-2'>
            <span className='bg-destructive absolute inline-flex size-full animate-ping rounded-full opacity-75' />
            <span className='bg-destructive relative inline-flex size-2 rounded-full' />
          </span>
          {t('Free AI UGC video kit')}
        </span>

        <h1 className='mt-8 text-[clamp(2.25rem,6vw,4.5rem)] leading-[1.05] font-bold tracking-tight text-white'>
          <span className='block'>{t('No camera. No creator.')}</span>
          <span className='font-display from-destructive via-vip-to to-vip-from block bg-gradient-to-r bg-clip-text text-transparent drop-shadow-[0_0_40px_rgba(217,70,239,0.35)]'>
            {t('AI UGC videos that feel real')}
          </span>
        </h1>
        <p className='text-body-lg mx-auto mt-6 max-w-2xl text-balance text-white/65'>
          {t(
            'The workflow, copy-ready prompts and checklist we use to make short AI UGC videos: reviews, unboxings, talking clips and more. Follow us on X and it is yours, free.'
          )}
        </p>

        <div className='mt-10 flex flex-wrap justify-center gap-3'>
          {props.primaryCta}
          {props.secondaryCta}
        </div>
        <ul className='mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-white/55'>
          {perks.map((perk) => (
            <li key={perk} className='flex items-center gap-1.5'>
              <span aria-hidden className='text-success'>
                ✓
              </span>
              {perk}
            </li>
          ))}
        </ul>
      </div>

      <PhoneCarousel />
    </section>
  )
}
