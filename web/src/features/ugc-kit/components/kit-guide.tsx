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
import { Check, Clapperboard, Lightbulb } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Progress } from '@/components/ui/progress'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { ShowcaseVideo } from '@/features/home/components/showcase-video'
import type { StudioRatio } from '@/features/video-studio/types'
import { trackEvent } from '@/lib/analytics'
import {
  useStudioHandoff,
  type StudioHandoff,
} from '@/stores/studio-handoff-store'

import type { KitGuideData, KitStudioPreset } from '../lib/kit-access'

interface KitGuideProps {
  guide: KitGuideData
  done: string[]
  onDoneChange: (done: string[]) => void
}

/**
 * The unlocked kit: a template per video format, each with the steps the
 * server sent and a saved checklist.
 */
export function KitGuide(props: KitGuideProps) {
  const { t } = useTranslation()
  const setHandoff = useStudioHandoff((state) => state.set)
  const templates = props.guide.templates
  const [templateId, setTemplateId] = useState(templates[0]?.id)
  const template =
    templates.find((item) => item.id === templateId) ?? templates[0]
  const lessons = template?.lessons ?? []

  const doneCount = lessons.filter((lesson) =>
    props.done.includes(lesson.id)
  ).length
  const toggle = (id: string, checked: boolean) => {
    const next = props.done.filter((value) => value !== id)
    props.onDoneChange(checked ? [...next, id] : next)
  }
  const openInStudio = (preset: KitStudioPreset, prompt: string) => {
    const handoff: StudioHandoff = {
      kind: preset.kind,
      draft: {
        model: preset.model,
        prompt,
        ...(preset.mode ? { mode: preset.mode } : {}),
        ...(preset.ratio ? { ratio: preset.ratio as StudioRatio } : {}),
      },
    }
    // A new tab copies this tab's session storage, where the handoff waits;
    // this tab then forgets it so its own studio visits start clean.
    setHandoff(handoff)
    trackEvent('ugc_kit_studio_open', {
      kind: preset.kind,
      model: preset.model,
    })
    window.open(`/video-studio?kind=${handoff.kind}`, '_blank')
    setHandoff(null)
  }

  return (
    <section aria-labelledby='ugc-kit-guide' className='flex flex-col gap-6'>
      <div className='flex flex-col gap-3'>
        <h2 id='ugc-kit-guide' className='text-lg font-semibold'>
          {t('Video templates')}
        </h2>
        <ToggleGroup
          value={template ? [template.id] : []}
          onValueChange={(value) => {
            const next = value.find((item) => item !== template?.id)
            if (next) setTemplateId(next)
          }}
          aria-label={t('Video templates')}
          variant='outline'
          spacing={2}
          className='flex-wrap'
        >
          {templates.map((item) => {
            const finished = item.lessons.every((lesson) =>
              props.done.includes(lesson.id)
            )
            return (
              <ToggleGroupItem
                key={item.id}
                value={item.id}
                aria-label={
                  finished ? `${item.title} (${t('Done')})` : undefined
                }
                className='data-pressed:border-primary data-pressed:bg-primary data-pressed:text-primary-foreground rounded-full px-4'
              >
                {item.title}
                {finished && <Check className='text-success' aria-hidden />}
              </ToggleGroupItem>
            )
          })}
        </ToggleGroup>
        {template && (
          <p className='text-muted-foreground text-sm'>{template.summary}</p>
        )}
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
          const prompt = lesson.prompt
          const studio = lesson.studio
          const example = lesson.example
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
              <div className='flex flex-col gap-3 sm:flex-row sm:items-start'>
                <div className='flex min-w-0 flex-1 flex-col gap-3'>
                  <p className='text-muted-foreground text-sm leading-relaxed'>
                    {lesson.body}
                  </p>
                  {prompt && (
                    <div className='bg-muted/50 flex flex-col gap-2 rounded-xl border p-3'>
                      <div className='flex items-center justify-between gap-2'>
                        {lesson.tool && (
                          <Badge variant='outline'>{lesson.tool}</Badge>
                        )}
                        <div className='ml-auto flex items-center gap-1'>
                          {studio && (
                            <Button
                              size='sm'
                              variant='ghost'
                              onClick={() => openInStudio(studio, prompt)}
                            >
                              <Clapperboard aria-hidden />
                              {t('Open in studio')}
                            </Button>
                          )}
                          <CopyButton
                            value={prompt}
                            size='sm'
                            aria-label={t('Copy prompt')}
                          >
                            {t('Copy')}
                          </CopyButton>
                        </div>
                      </div>
                      <pre className='font-mono text-xs leading-relaxed break-words whitespace-pre-wrap'>
                        {prompt}
                      </pre>
                    </div>
                  )}
                </div>
                {example && (
                  <figure className='relative aspect-[9/16] w-32 shrink-0 self-center overflow-hidden rounded-xl border bg-black sm:w-36 sm:self-start'>
                    {example.type === 'video' ? (
                      <ShowcaseVideo
                        src={example.src}
                        poster={example.poster}
                        label={t('Example result: {{step}}', {
                          step: lesson.title,
                        })}
                        allowControls={false}
                        className='size-full object-cover'
                      />
                    ) : (
                      <img
                        src={example.src}
                        alt={t('Example result: {{step}}', {
                          step: lesson.title,
                        })}
                        loading='lazy'
                        className='size-full object-cover'
                      />
                    )}
                    <figcaption className='text-micro absolute top-2 left-2 rounded-full bg-black/60 px-2 py-0.5 font-medium text-white'>
                      {t('Example result')}
                    </figcaption>
                  </figure>
                )}
              </div>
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
          {props.guide.tips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      </div>
    </section>
  )
}
