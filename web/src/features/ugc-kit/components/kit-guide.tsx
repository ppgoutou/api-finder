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
import { useNavigate } from '@tanstack/react-router'
import { Clapperboard, Lightbulb } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Progress } from '@/components/ui/progress'
import {
  useStudioHandoff,
  type StudioHandoff,
} from '@/stores/studio-handoff-store'

import { KIT_X_HANDLE } from '../lib/kit-access'

interface KitLesson {
  id: string
  title: string
  body: string
  /** Model label shown next to the prompt. */
  tool?: string
  prompt?: string
  /** Opens the creation page with this prompt and model. */
  studio?: StudioHandoff
}

interface KitGuideProps {
  done: string[]
  onDoneChange: (done: string[]) => void
}

const SCRIPT_TEMPLATE = `Product: [product name]
Viewer: [who it is for]
Problem: [what annoys them today]
Hook (0-3 s): "I stopped [old habit] after I found this."
Proof (3-9 s): show the product doing one thing, up close.
Close (9-12 s): "Link's in my bio."`

const CREATOR_PROMPT =
  'Character reference sheet of a friendly 25-year-old content creator, front view, three-quarter view and side view on a plain light-gray background, natural skin texture, casual oversized hoodie, soft studio light, the same face and outfit in every view, photorealistic, 4K'

const PRODUCT_FRAME_PROMPT =
  "Use the person from the first reference image and the product from the second reference image. Vertical 9:16 selfie photo taken with a phone at arm's length, the person holds the product near their face and smiles at the camera, cozy bedroom in the background, natural window light, the product label is sharp and readable, realistic UGC style"

const TALKING_CLIP_PROMPT =
  'Handheld vertical selfie video. The creator from the first reference image looks into the camera and says: "I stopped buying cheap chargers after I found this one." They lift the product from the second reference image toward the lens, turn it to show the label, then smile. Slight natural camera shake, soft daylight, realistic skin, no text on screen'

const BROLL_PROMPT =
  'Close-up vertical shot, a hand places the product from the reference image on a wooden desk next to a laptop, slow push-in, shallow depth of field, warm morning light, realistic commercial UGC look'

/** The unlocked kit: six steps with prompts and a saved checklist. */
export function KitGuide(props: KitGuideProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const setHandoff = useStudioHandoff((state) => state.set)
  const handle = `@${KIT_X_HANDLE}`

  const lessons: KitLesson[] = [
    {
      id: 'hook',
      title: t('Pick one product and one hook'),
      body: t(
        'Choose a single product and a single promise. Write the first line the creator will say: it has to stop the scroll within three seconds. Keep the whole clip under 15 seconds.'
      ),
      tool: t('Script template'),
      prompt: SCRIPT_TEMPLATE,
    },
    {
      id: 'creator',
      title: t('Design your AI creator'),
      body: t(
        'Generate a character sheet first, so the same face and outfit carry across every shot. Download the best image: it becomes the reference for every later step.'
      ),
      tool: 'Banana Pro',
      prompt: CREATOR_PROMPT,
      studio: {
        kind: 'image',
        draft: { model: 'banana-pro-YH', prompt: CREATOR_PROMPT },
      },
    },
    {
      id: 'product',
      title: t('Put the product in their hands'),
      body: t(
        'Upload the character sheet and a clean product photo as references, then ask for a selfie-style frame. This frame decides how real the video looks, so regenerate until the hands and the label look right.'
      ),
      tool: 'Seedream 5.5',
      prompt: PRODUCT_FRAME_PROMPT,
      studio: {
        kind: 'image',
        draft: {
          model: 'dola-seedream-5.5-i2i-YH',
          prompt: PRODUCT_FRAME_PROMPT,
        },
      },
    },
    {
      id: 'talking',
      title: t('Animate the talking clip'),
      body: t(
        'In reference mode, upload the creator frame and the product photo, then pick 9:16 and 10 to 12 seconds. Put the exact line in quotes so the creator says it word for word.'
      ),
      tool: 'Seedance 2.5',
      prompt: TALKING_CLIP_PROMPT,
      studio: {
        kind: 'video',
        draft: {
          model: 'seedance-2.5-YH',
          mode: 'reference',
          ratio: '9:16',
          prompt: TALKING_CLIP_PROMPT,
        },
      },
    },
    {
      id: 'broll',
      title: t('Shoot the close-ups'),
      body: t(
        'Two or three short close-ups make the clip feel filmed rather than generated. Keep each one 4 to 5 seconds and reuse the same product reference.'
      ),
      tool: 'Seedance 2.0 Fast',
      prompt: BROLL_PROMPT,
      studio: {
        kind: 'video',
        draft: {
          model: 'seedance-2.0-fast-YH',
          mode: 'reference',
          ratio: '9:16',
          prompt: BROLL_PROMPT,
        },
      },
    },
    {
      id: 'post',
      title: t('Edit and post'),
      body: t(
        'Cut the talking clip and the close-ups together, add burned-in captions, and keep the result under 15 seconds. Post it and tag {{handle}}: we share the best ones.',
        { handle }
      ),
    },
  ]
  const tips = [
    t(
      'Fix the still image before making the video: a good frame saves the most credits.'
    ),
    t(
      'Keep one character sheet for a whole series so your creator looks the same in every post.'
    ),
    t(
      'If the mouth movement looks off, shorten the line: one sentence per clip works best.'
    ),
  ]

  const doneCount = lessons.filter((lesson) =>
    props.done.includes(lesson.id)
  ).length
  const toggle = (id: string, checked: boolean) => {
    const next = props.done.filter((value) => value !== id)
    props.onDoneChange(checked ? [...next, id] : next)
  }
  const openInStudio = (handoff: StudioHandoff) => {
    setHandoff(handoff)
    void navigate({ to: '/video-studio', search: { kind: handoff.kind } })
  }

  return (
    <section aria-labelledby='ugc-kit-guide' className='flex flex-col gap-6'>
      <div className='flex flex-col gap-3'>
        <h2 id='ugc-kit-guide' className='text-lg font-semibold'>
          {t('Your first AI UGC video')}
        </h2>
        <div className='flex items-center gap-3'>
          <Progress
            value={doneCount}
            max={lessons.length}
            className='max-w-xs flex-1'
            aria-label={t('Checklist progress')}
          />
          <span className='text-muted-foreground text-sm' aria-live='polite'>
            {t('{{done}} of {{total}} steps done', {
              done: doneCount,
              total: lessons.length,
            })}
          </span>
        </div>
      </div>
      <ol className='flex flex-col gap-4'>
        {lessons.map((lesson, index) => {
          const checked = props.done.includes(lesson.id)
          const checkboxId = `ugc-kit-done-${lesson.id}`
          return (
            <li
              key={lesson.id}
              id={`ugc-kit-${lesson.id}`}
              className='bg-card flex flex-col gap-3 rounded-2xl border p-5'
            >
              <div className='flex flex-wrap items-start justify-between gap-3'>
                <h3 className='flex items-baseline gap-2 font-medium'>
                  <span className='text-muted-foreground text-sm tabular-nums'>
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  {lesson.title}
                </h3>
                <label
                  htmlFor={checkboxId}
                  className='text-muted-foreground flex cursor-pointer items-center gap-2 text-sm'
                >
                  <Checkbox
                    id={checkboxId}
                    checked={checked}
                    onCheckedChange={(value) => toggle(lesson.id, value)}
                  />
                  {checked ? t('Done') : t('Mark done')}
                </label>
              </div>
              <p className='text-muted-foreground text-sm leading-relaxed'>
                {lesson.body}
              </p>
              {lesson.prompt && (
                <div className='bg-muted/50 flex flex-col gap-2 rounded-xl border p-3'>
                  <div className='flex items-center justify-between gap-2'>
                    {lesson.tool && (
                      <Badge variant='outline'>{lesson.tool}</Badge>
                    )}
                    <div className='ml-auto flex items-center gap-1'>
                      {lesson.studio && (
                        <Button
                          size='sm'
                          variant='ghost'
                          onClick={() =>
                            lesson.studio && openInStudio(lesson.studio)
                          }
                        >
                          <Clapperboard aria-hidden />
                          {t('Open in studio')}
                        </Button>
                      )}
                      <CopyButton
                        value={lesson.prompt}
                        size='sm'
                        aria-label={t('Copy prompt')}
                      >
                        {t('Copy')}
                      </CopyButton>
                    </div>
                  </div>
                  <pre className='font-mono text-xs leading-relaxed break-words whitespace-pre-wrap'>
                    {lesson.prompt}
                  </pre>
                </div>
              )}
            </li>
          )
        })}
      </ol>
      <div className='flex flex-col gap-2 rounded-2xl border border-dashed p-5'>
        <h3 className='flex items-center gap-2 font-medium'>
          <Lightbulb className='size-4' aria-hidden />
          {t('Tips')}
        </h3>
        <ul className='text-muted-foreground list-disc space-y-1 pl-5 text-sm'>
          {tips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      </div>
    </section>
  )
}
