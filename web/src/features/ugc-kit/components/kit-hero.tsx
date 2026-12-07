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
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { ShowcaseVideo } from '@/features/home/components/showcase-video'
import { useShowcaseCards } from '@/features/home/hooks/use-showcase-cards'
import { useStudioGallery } from '@/features/video-studio/hooks/use-studio-gallery'
import { cn } from '@/lib/utils'

interface KitHeroProps {
  primaryCta: ReactNode
  secondaryCta: ReactNode
}

/** Three phone frames playing site clips, the middle one raised. */
function PhoneClips() {
  const gallery = useStudioGallery().items
  const cards = useShowcaseCards()
  // UGC-style gallery works first, then the home clips.
  const ugcWorks = gallery
    .filter((item) => item.video && /\bugc\b|review|unbox/i.test(item.title))
    .map((item) => ({
      key: item.video,
      title: item.title,
      video: item.video,
      poster: item.poster,
    }))
  const clips = [...ugcWorks, ...cards.filter((card) => card.video)].slice(0, 3)
  if (clips.length === 0) return null
  // The best match stands in the raised middle phone.
  const ordered = clips.length === 3 ? [clips[1], clips[0], clips[2]] : clips

  return (
    <div
      aria-hidden
      className='relative mx-auto mt-16 flex max-w-3xl items-end justify-center gap-3 sm:gap-6'
    >
      <div className='pointer-events-none absolute inset-x-10 -bottom-6 h-24 rounded-full bg-[radial-gradient(closest-side,rgba(239,68,68,0.35),transparent)] blur-2xl' />
      {ordered.map((clip, index) => (
        <div
          key={clip.key}
          className={cn(
            'relative aspect-[9/16] overflow-hidden rounded-[1.75rem] border border-white/15 bg-black shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)] ring-4 ring-white/[0.04]',
            index === 1
              ? 'w-[38%] max-w-60 sm:-translate-y-6'
              : 'hidden w-[30%] max-w-48 opacity-80 sm:block',
            index === 0 && 'sm:-rotate-6',
            index === 2 && 'sm:rotate-6'
          )}
        >
          <ShowcaseVideo
            src={clip.video}
            poster={clip.poster}
            label={clip.title}
            eager={index === 1}
            allowControls={false}
            className='size-full object-cover'
          />
          <span className='absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/50 to-transparent' />
          <span className='absolute top-2.5 left-1/2 h-1.5 w-12 -translate-x-1/2 rounded-full bg-white/25' />
        </div>
      ))}
    </div>
  )
}

/** First screen: the promise, two calls to action and clips in phones. */
export function KitHero(props: KitHeroProps) {
  const { t } = useTranslation()
  const perks = [
    t('Free to unlock'),
    t('6 steps'),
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
          <span className='block'>{t('Make product videos')}</span>
          <span className='font-display from-destructive via-vip-to to-vip-from block bg-gradient-to-r bg-clip-text text-transparent drop-shadow-[0_0_40px_rgba(217,70,239,0.35)]'>
            {t('with an AI creator')}
          </span>
        </h1>
        <p className='text-body-lg mx-auto mt-6 max-w-2xl text-balance text-white/65'>
          {t(
            'The workflow, copy-ready prompts and checklist we use to make short UGC-style product videos. Follow us on X and it is yours, free.'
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

      <PhoneClips />
    </section>
  )
}
