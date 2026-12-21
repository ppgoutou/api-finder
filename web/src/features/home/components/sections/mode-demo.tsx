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
  ArrowRight,
  AudioLines,
  Film,
  ImageIcon,
  Images,
  Type,
  type LucideIcon,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { handoffFromPrompt } from '@/features/video-studio/lib/prompt-handoff'
import type { StudioMode } from '@/features/video-studio/types'
import { useStudioHandoff } from '@/stores/studio-handoff-store'

import { useHomeShowcase } from '../../hooks/use-home-showcase'
import {
  getHomeMediaUrl,
  IMAGE_TO_VIDEO_INPUT_IMAGE,
  IMAGE_TO_VIDEO_OUTPUT,
} from '../../lib/video-home'
import { GenerationScan } from '../generation-scan'
import { PlayableClip } from '../playable-clip'

type ModeExample = {
  mode: StudioMode
  label: string
  /** What the visitor brings, one item per input. */
  inputs: { icon: LucideIcon; label: string }[]
  prompt: string
  output: string
}

interface ModeDemoProps {
  isAuthenticated?: boolean
}

/**
 * The four ways to start a video in AI Studio, one tab each. Image to video
 * plays the input image and the clip made from it; the other modes show
 * what goes in and what comes out until they get example clips of their own.
 */
export function ModeDemo(props: ModeDemoProps) {
  const { t } = useTranslation()
  const [selected, setSelected] = useState<StudioMode>('image')
  const setHandoff = useStudioHandoff((state) => state.set)
  const configured = useHomeShowcase().imageToVideo
  // An admin-uploaded output clip replaces the built-in pair as a whole.
  const pair = configured.video
    ? configured
    : {
        prompt: '',
        image: getHomeMediaUrl(IMAGE_TO_VIDEO_INPUT_IMAGE),
        video: getHomeMediaUrl(`${IMAGE_TO_VIDEO_OUTPUT}.mp4`),
        poster: getHomeMediaUrl(`${IMAGE_TO_VIDEO_OUTPUT}.jpg`),
      }
  const startTarget = props.isAuthenticated ? '/video-studio' : '/sign-up'
  // Guests sign up first and are then sent on to the page.
  const startSearch = props.isAuthenticated ? {} : { redirect: '/video-studio' }

  const examples: ModeExample[] = [
    {
      mode: 'text',
      label: t('Text to video'),
      inputs: [{ icon: Type, label: t('A few lines of text') }],
      prompt: t(
        'A silver sports car glides through a rainy neon street at night, low angle pushing in, cinematic.'
      ),
      output: t('A video of what you described'),
    },
    {
      mode: 'image',
      label: t('Image to video'),
      inputs: [{ icon: ImageIcon, label: t('One image as the first frame') }],
      prompt: t('The figure jumps up on the spot as the camera tilts up.'),
      output: t('The image comes to life from its first frame'),
    },
    {
      mode: 'frames',
      label: t('First and last frames'),
      inputs: [
        { icon: ImageIcon, label: t('First frame') },
        { icon: ImageIcon, label: t('Last frame') },
      ],
      prompt: t('Time passes and the street turns from day to night.'),
      output: t('A smooth move from the first frame to the last'),
    },
    {
      mode: 'reference',
      label: t('Reference image, video or audio'),
      inputs: [
        { icon: Film, label: t('Reference video') },
        { icon: Images, label: t('Character image') },
        { icon: AudioLines, label: t('Music') },
      ],
      prompt: t(
        'The character dances to the moves of the reference video, on the beat of the music.'
      ),
      output: t('Motion and camera work copied, in time with the beat'),
    },
  ]
  const example = examples.find((item) => item.mode === selected) ?? examples[0]
  const showsClip = example.mode === 'image' && Boolean(pair.video)
  // Beside a real clip only its own prompt is shown, never the sample one.
  const shownPrompt = showsClip ? pair.prompt : example.prompt

  return (
    <section
      id='modes'
      className='relative z-10 scroll-mt-20 px-6 py-14 md:py-20'
    >
      <div className='mx-auto max-w-6xl'>
        <h2 className='cinema-reveal text-heading-2'>
          {t('Four ways to start a video')}
        </h2>
        <p className='text-muted-foreground mt-3 max-w-2xl'>
          {t(
            'Pick a mode in AI Studio and adjust resolution and duration as you go.'
          )}
        </p>

        <ToggleGroup
          value={[selected]}
          onValueChange={(value) => {
            const next = value.find((item) => item !== selected)
            if (next) setSelected(next as StudioMode)
          }}
          aria-label={t('Generation modes')}
          variant='outline'
          spacing={2}
          className='mt-6 flex-wrap'
        >
          {examples.map((item) => (
            <ToggleGroupItem
              key={item.mode}
              value={item.mode}
              className='rounded-full px-4'
            >
              {item.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        <div className='mt-6 grid items-center gap-4 md:grid-cols-[minmax(0,5fr)_auto_minmax(0,7fr)]'>
          <div className='bg-card border-border/60 flex min-h-56 flex-col gap-3 rounded-2xl border p-5'>
            <span className='text-muted-foreground text-xs'>{t('Input')}</span>
            {showsClip && pair.image ? (
              <img
                src={pair.image}
                alt={t('Input: an image')}
                loading='lazy'
                className='aspect-video w-full rounded-[10px] object-cover'
              />
            ) : (
              <ul className='flex flex-wrap gap-2'>
                {example.inputs.map((input) => (
                  <li
                    key={input.label}
                    className='bg-muted flex items-center gap-2 rounded-[10px] px-3 py-2 text-sm'
                  >
                    <input.icon
                      className='text-brand dark:text-brand-on-dark size-4 shrink-0'
                      aria-hidden
                    />
                    {input.label}
                  </li>
                ))}
              </ul>
            )}
            {shownPrompt && (
              <p className='text-sm leading-relaxed'>“{shownPrompt}”</p>
            )}
          </div>

          <ArrowRight
            className='text-brand dark:text-brand-on-dark mx-auto size-6 rotate-90 md:rotate-0'
            aria-hidden
          />

          <div className='flex min-w-0 flex-col gap-3'>
            {showsClip ? (
              <div className='border-brand/50 bg-ink-raised relative aspect-video overflow-hidden rounded-2xl border'>
                <PlayableClip
                  key={pair.video}
                  src={pair.video}
                  poster={pair.poster}
                  title={t('Output: a video that starts from it')}
                />
                <GenerationScan />
              </div>
            ) : (
              <div className='border-brand/40 bg-ink-raised flex aspect-video flex-col items-center justify-center gap-3 rounded-2xl border p-6 text-center text-white/80'>
                <Film className='size-8' strokeWidth={1.25} aria-hidden />
                <p className='max-w-xs text-sm'>{example.output}</p>
              </div>
            )}
            <div className='text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-sm'>
              <span>{t('Output: {{output}}', { output: example.output })}</span>
              <Link
                to={startTarget}
                search={startSearch}
                onClick={() => {
                  const handoff = handoffFromPrompt(example.prompt)
                  setHandoff({
                    ...handoff,
                    draft: { ...handoff.draft, mode: example.mode },
                  })
                }}
                className='text-brand dark:text-brand-on-dark font-semibold hover:underline'
              >
                {t('Use this example')} →
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
