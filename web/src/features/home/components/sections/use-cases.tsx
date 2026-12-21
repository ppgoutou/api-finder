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
import {
  ArrowUpRight,
  Clapperboard,
  Megaphone,
  ShoppingBag,
  Sparkles,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useStudioGallery } from '@/features/video-studio/hooks/use-studio-gallery'
import { handoffFromPrompt } from '@/features/video-studio/lib/prompt-handoff'
import { PX_SHOW_LINKS_ENABLED, pxShowUrl } from '@/lib/partner-links'
import { useStudioHandoff } from '@/stores/studio-handoff-store'

import {
  useShowcaseCards,
  type ShowcaseCard,
} from '../../hooks/use-showcase-cards'
import { ClipSpec } from '../clip-spec'
import { PlayableClip } from '../playable-clip'

interface UseCase {
  icon: LucideIcon
  title: string
  desc: string
  /**
   * Words that fit the use case, lowercase. The first clip whose category
   * or title holds one becomes its cover: home showcase clips first, then
   * the video-studio gallery works.
   */
  categories: string[]
}

interface UseCasesProps {
  isAuthenticated?: boolean
}

export function UseCases(props: UseCasesProps) {
  const { t } = useTranslation()
  const showcase = useShowcaseCards()
  const gallery = useStudioGallery().items
  const candidates: ShowcaseCard[] = [
    ...showcase,
    ...gallery
      .filter((item) => item.video)
      .map((item, index) => ({
        key: `gallery:${index}:${item.video}`,
        title: item.title,
        category: item.category,
        prompt: item.prompt,
        spec: item.spec,
        video: item.video,
        poster: item.poster,
      })),
  ]
  const setHandoff = useStudioHandoff((state) => state.set)
  const startTarget = props.isAuthenticated ? '/video-studio' : '/sign-up'
  // Guests sign up first and are then sent on to the page.
  const startSearch = props.isAuthenticated ? {} : { redirect: '/video-studio' }

  const cases: UseCase[] = [
    {
      icon: ShoppingBag,
      title: t('Product and e-commerce ads'),
      desc: t(
        'Turn a product photo into a polished commercial shot for your store or listing.'
      ),
      categories: [
        'product',
        'commerce',
        'ads',
        'ugc',
        'review',
        '电商',
        '广告',
        '带货',
      ],
    },
    {
      icon: Megaphone,
      title: t('Social media shorts'),
      desc: t(
        'Make eye-catching vertical clips for TikTok, Reels and Shorts in minutes.'
      ),
      categories: ['vlog', 'social', 'short', '短视频'],
    },
    {
      icon: Clapperboard,
      title: t('Film and storyboards'),
      desc: t(
        'Preview scenes, camera moves and pacing before you shoot anything.'
      ),
      categories: ['cinematic', 'film', 'vfx', 'action', 'camera', '电影'],
    },
    {
      icon: Sparkles,
      title: t('Anime and game art'),
      desc: t(
        'Animate characters and worlds from concept art while keeping their look.'
      ),
      categories: ['anim', 'cartoon', 'game', '动漫', '动画'],
    },
  ]
  // Each clip covers one use case at most.
  const used = new Set<string>()
  const covers = cases.map((item): ShowcaseCard | undefined => {
    const card = candidates.find((candidate) => {
      if (used.has(candidate.key)) return false
      const text = `${candidate.category} ${candidate.title}`.toLowerCase()
      // Latin words match from a word start, so "ads" skips "roads".
      return item.categories.some((word) =>
        /^[a-z]+$/.test(word)
          ? new RegExp(`\\b${word}`).test(text)
          : text.includes(word)
      )
    })
    if (card) used.add(card.key)
    return card
  })

  return (
    <section
      id='use-cases'
      className='relative z-10 scroll-mt-20 px-6 py-14 md:py-20'
    >
      <div className='mx-auto max-w-6xl'>
        <h2 className='cinema-reveal text-heading-2'>
          {t('Video for every team that creates')}
        </h2>
        <ul className='mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4'>
          {cases.map((item, index) => {
            const cover = covers[index]
            return (
              <li
                key={item.title}
                className='cinema-reveal bg-card border-border/60 flex flex-col overflow-hidden rounded-2xl border'
              >
                <div className='bg-ink-raised relative aspect-[16/10]'>
                  {cover ? (
                    <>
                      <PlayableClip
                        src={cover.video}
                        poster={cover.poster}
                        title={cover.title}
                      />
                      {cover.spec && (
                        <ClipSpec
                          spec={cover.spec}
                          className='text-micro pointer-events-none absolute right-2.5 bottom-2.5 px-2 py-0.5'
                        />
                      )}
                    </>
                  ) : (
                    <div className='flex size-full items-center justify-center'>
                      <item.icon
                        className='text-brand-on-dark size-10'
                        strokeWidth={1.25}
                        aria-hidden
                      />
                    </div>
                  )}
                </div>
                <div className='flex flex-1 flex-col gap-1.5 p-4'>
                  <h3 className='font-semibold'>{item.title}</h3>
                  <p className='text-muted-foreground text-sm'>{item.desc}</p>
                  {cover?.prompt && (
                    <Link
                      to={startTarget}
                      search={startSearch}
                      onClick={() =>
                        setHandoff(handoffFromPrompt(cover.prompt, cover.spec))
                      }
                      className='text-brand dark:text-brand-on-dark mt-auto pt-2 text-sm font-semibold hover:underline'
                    >
                      {t('Use this prompt')} →
                    </Link>
                  )}
                </div>
              </li>
            )
          })}
        </ul>

        {PX_SHOW_LINKS_ENABLED && (
          <div className='bg-card/60 border-border/60 mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border px-5 py-4'>
            <span className='text-muted-foreground border-border rounded-md border px-2 py-0.5 text-xs'>
              {t('Partner')}
            </span>
            <p className='min-w-0 flex-1 text-sm'>
              {t(
                'For AI short dramas (script, characters, storyboards, finished episode) or product images for a whole catalog, use PX Show.'
              )}
            </p>
            <a
              href={pxShowUrl('home-use-cases')}
              target='_blank'
              rel='noopener noreferrer'
              className='text-brand dark:text-brand-on-dark inline-flex items-center gap-1 text-sm font-semibold hover:underline'
            >
              {t('Make it with our partner PX Show')}
              <ArrowUpRight className='size-3.5 shrink-0' aria-hidden />
            </a>
          </div>
        )}
      </div>
    </section>
  )
}
