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
import { cn } from '@/lib/utils'
import { useStudioHandoff } from '@/stores/studio-handoff-store'

import { useHomeShowcase } from '../../hooks/use-home-showcase'
import { useShowcaseCards } from '../../hooks/use-showcase-cards'
import {
  getHomeMediaUrl,
  IMAGE_TO_VIDEO_INPUT_IMAGE,
  IMAGE_TO_VIDEO_OUTPUT,
} from '../../lib/video-home'
import { GenerationScan } from '../generation-scan'
import { PlayableClip } from '../playable-clip'
import { ShowcaseVideo } from '../showcase-video'

type ModeExample = {
  mode: StudioMode
  label: string
  /** What the visitor brings, one item per input. */
  inputs: { icon: LucideIcon; label: string }[]
  prompt: string
  output: string
}

/** An input file shown beside a real example clip. */
type ClipInput = { kind: 'image' | 'video'; src: string; label: string }

/** A real clip made in the mode, with the files and prompt it was made from. */
type ModeClip = {
  prompt: string
  video: string
  poster: string
  inputs: ClipInput[]
}

interface ModeDemoProps {
  isAuthenticated?: boolean
}

/**
 * The four ways to start a video in AI Studio, one tab each. A mode with a
 * real example plays its clip beside the files and prompt it was made from:
 * text to video takes the first showcase clip, the other modes their admin
 * example. A mode without one shows what goes in and what comes out.
 */
export function ModeDemo(props: ModeDemoProps) {
  const { t } = useTranslation()
  const [selected, setSelected] = useState<StudioMode>('image')
  const setHandoff = useStudioHandoff((state) => state.set)
  const configured = useHomeShowcase()
  const textCard = useShowcaseCards().find((card) => card.video)
  // An admin-uploaded output clip replaces the built-in pair as a whole.
  const pair = configured.imageToVideo.video
    ? configured.imageToVideo
    : {
        prompt: '',
        image: getHomeMediaUrl(IMAGE_TO_VIDEO_INPUT_IMAGE),
        video: getHomeMediaUrl(`${IMAGE_TO_VIDEO_OUTPUT}.mp4`),
        poster: getHomeMediaUrl(`${IMAGE_TO_VIDEO_OUTPUT}.jpg`),
      }
  const frames = configured.firstLastFrames
  const reference = configured.reference
  const clips: Partial<Record<StudioMode, ModeClip>> = {}
  if (textCard) {
    clips.text = { ...textCard, inputs: [] }
  }
  if (pair.video) {
    clips.image = {
      ...pair,
      inputs: [{ kind: 'image', src: pair.image, label: t('Input: an image') }],
    }
  }
  if (frames.video) {
    clips.frames = {
      ...frames,
      inputs: [
        { kind: 'image', src: frames.image, label: t('First frame') },
        { kind: 'image', src: frames.lastImage, label: t('Last frame') },
      ],
    }
  }
  if (reference.video) {
    clips.reference = {
      ...reference,
      inputs: [
        { kind: 'video', src: reference.refVideo, label: t('Reference video') },
        { kind: 'image', src: reference.image, label: t('Character image') },
      ],
    }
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
  const clip = clips[example.mode]
  const clipInputs = clip?.inputs.filter((input) => input.src) ?? []
  // Beside a real clip only its own prompt is shown, never the sample one.
  const shownPrompt = clip ? clip.prompt : example.prompt
  const outputTitle =
    example.mode === 'image'
      ? t('Output: a video that starts from it')
      : example.output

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
            {clipInputs.length > 0 ? (
              <ul
                className={cn(
                  'grid gap-2',
                  clipInputs.length > 1 && 'grid-cols-2'
                )}
              >
                {clipInputs.map((input) => (
                  <li key={input.label} className='flex flex-col gap-1.5'>
                    {input.kind === 'image' ? (
                      <img
                        src={input.src}
                        alt={input.label}
                        loading='lazy'
                        className='aspect-video w-full rounded-[10px] object-cover'
                      />
                    ) : (
                      <div className='relative aspect-video overflow-hidden rounded-[10px]'>
                        <ShowcaseVideo src={input.src} label={input.label} />
                      </div>
                    )}
                    {clipInputs.length > 1 && (
                      <span className='text-muted-foreground text-xs'>
                        {input.label}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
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
              <p
                className={cn(
                  'text-sm leading-relaxed',
                  clip && 'line-clamp-6'
                )}
                title={clip ? shownPrompt : undefined}
              >
                “{shownPrompt}”
              </p>
            )}
          </div>

          <ArrowRight
            className='text-brand dark:text-brand-on-dark mx-auto size-6 rotate-90 md:rotate-0'
            aria-hidden
          />

          <div className='flex min-w-0 flex-col gap-3'>
            {clip ? (
              <div className='border-brand/50 bg-ink-raised relative aspect-video overflow-hidden rounded-2xl border'>
                <PlayableClip
                  key={clip.video}
                  src={clip.video}
                  poster={clip.poster}
                  title={outputTitle}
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
                  const handoff = handoffFromPrompt(
                    shownPrompt || example.prompt
                  )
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
