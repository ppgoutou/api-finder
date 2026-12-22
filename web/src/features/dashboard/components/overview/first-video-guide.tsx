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
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Check, Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { createApiKey } from '@/features/keys/api'
import {
  getApiKeyFormDefaultValues,
  transformFormDataToPayload,
} from '@/features/keys/lib'
import type { ApiKey } from '@/features/keys/types'
import { TASK_STATUS } from '@/features/usage-logs/constants'
import type { TaskLog } from '@/features/usage-logs/types'
import { WorkDownloadButton } from '@/features/video-studio/components/work-download-button'
import { useUnixNow } from '@/features/video-studio/hooks/use-expiring-works'
import { useStudioModels } from '@/features/video-studio/hooks/use-studio-models'
import { useStudioPricer } from '@/features/video-studio/hooks/use-studio-price'
import { useWorkVideoUrl } from '@/features/video-studio/hooks/use-work-artifacts'
import { fitDraftToModel } from '@/features/video-studio/lib/draft'
import {
  FIRST_VIDEO_MODEL,
  firstVideoDraft,
} from '@/features/welcome-gift/lib/first-video'
import { useStatus } from '@/hooks/use-status'
import { normalizeInterfaceLanguage } from '@/i18n/languages'
import { handleServerError } from '@/lib/handle-server-error'
import {
  requireServerSuccess,
  translateServerText,
} from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import { useElapsedText } from '../../hooks/use-elapsed-text'
import { OVERVIEW_KEYS_QUERY_KEY } from '../../hooks/use-overview-data'
import { shortKey } from '../../lib/overview'
import { SAMPLE_API_KEY } from '../../lib/video-request-samples'
import { CopyKeyButton } from './copy-key-button'
import { RequestSample } from './request-sample'

// Short scenes with no people or brands, which content review lets through.
const SAMPLE_PROMPTS: Record<string, string> = {
  zhCN: '雨夜霓虹街头，一辆红色跑车漂移而过，低机位跟拍',
  zhTW: '雨夜霓虹街頭，一輛紅色跑車甩尾而過，低機位跟拍',
  en: 'A red sports car drifts through a rainy neon street at night, low tracking shot',
}

type StepState = 'done' | 'current' | 'upcoming'

const STEP_CLASSES: Record<StepState, string> = {
  done: 'bg-success text-success-foreground',
  current: 'bg-primary text-primary-foreground',
  upcoming: 'bg-muted text-muted-foreground',
}

function stepState(step: number, finished: number): StepState {
  if (step <= finished) return 'done'
  return step === finished + 1 ? 'current' : 'upcoming'
}

function GuideStep(props: {
  step: number
  finished: number
  title: string
  description: string
  /** A second line under the description. */
  note?: string
  children: ReactNode
}) {
  const { t } = useTranslation()
  const state = stepState(props.step, props.finished)

  return (
    <li
      aria-current={state === 'current' ? 'step' : undefined}
      className='grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3 py-5 first:pt-0 last:pb-0'
    >
      <span
        className={cn(
          'flex size-7 items-center justify-center rounded-full text-sm font-semibold',
          STEP_CLASSES[state]
        )}
      >
        {state === 'done' ? (
          <Check className='size-4' aria-label={t('Completed')} />
        ) : (
          props.step
        )}
      </span>
      <div className='min-w-0'>
        <h3 className='text-card-title leading-7'>{props.title}</h3>
        <p className='text-muted-foreground text-sm'>{props.description}</p>
        {props.note && (
          <p className='text-muted-foreground text-sm'>{props.note}</p>
        )}
      </div>
      {/* On phones the step's content takes the whole width. */}
      <div className='col-span-2 mt-3 min-w-0 sm:col-span-1 sm:col-start-2'>
        {props.children}
      </div>
    </li>
  )
}

function CreateKeyButton() {
  const { t } = useTranslation()
  const { status } = useStatus()
  const queryClient = useQueryClient()
  const create = useMutation({
    mutationFn: async () => {
      const values = getApiKeyFormDefaultValues(
        status?.default_use_auto_group === true
      )
      requireServerSuccess(
        await createApiKey(
          transformFormDataToPayload({ ...values, name: t('My first key') })
        )
      )
      await queryClient.invalidateQueries({ queryKey: OVERVIEW_KEYS_QUERY_KEY })
    },
    onError: (error) => handleServerError(error, t('Failed to create API key')),
  })

  return (
    <Button
      size='lg'
      disabled={create.isPending}
      onClick={() => create.mutate()}
    >
      {create.isPending ? <Spinner /> : <Plus aria-hidden />}
      {t('Create API Key')}
    </Button>
  )
}

function RunningResult(props: { task: TaskLog }) {
  const { t } = useTranslation()
  const now = useUnixNow(1000)
  const elapsedText = useElapsedText()

  return (
    <div className='bg-info/10 rounded-control p-4 text-sm'>
      <p className='font-semibold'>{t('Generating')}</p>
      <p className='text-muted-foreground tabular-nums'>
        {t('Waited {{time}}', {
          time: elapsedText(now - props.task.submit_time),
        })}
      </p>
    </div>
  )
}

function FinishedResult(props: { task: TaskLog; onDone: () => void }) {
  const { t } = useTranslation()
  const video = useWorkVideoUrl(props.task.task_id)

  return (
    <div className='bg-success/10 rounded-control flex flex-wrap items-center justify-between gap-3 p-4 text-sm'>
      <div>
        <p className='font-semibold'>{t('Your first video is ready')}</p>
        <p className='text-muted-foreground'>
          {t('From now on, this page opens on your API calls.')}
        </p>
      </div>
      <div className='flex flex-wrap gap-2'>
        {video.url && (
          <div>
            <WorkDownloadButton
              block
              url={video.url}
              filename={`${props.task.task_id}.mp4`}
              label={t('Download video')}
            />
          </div>
        )}
        <Button variant='outline' size='lg' onClick={props.onDone}>
          {t('See your API calls')}
        </Button>
      </div>
    </div>
  )
}

function GuideResult(props: { task: TaskLog | null; onDone: () => void }) {
  const { t } = useTranslation()
  const { task } = props

  if (!task) {
    return (
      <p className='text-muted-foreground rounded-control border border-dashed p-4 text-sm'>
        {t('Progress shows here once the request is sent')}
      </p>
    )
  }
  if (task.status === TASK_STATUS.SUCCESS) {
    return <FinishedResult task={task} onDone={props.onDone} />
  }
  if (task.status === TASK_STATUS.FAILURE) {
    return (
      <div
        role='alert'
        className='bg-destructive/10 rounded-control p-4 text-sm'
      >
        <p className='font-semibold'>
          {t('The video failed and was refunded. Send the request again.')}
        </p>
        {task.fail_reason && (
          <p className='text-muted-foreground break-words'>
            {translateServerText(t, task.fail_reason, task.fail_reason_params)}
          </p>
        )}
      </div>
    )
  }
  return <RunningResult task={task} />
}

/** From no key to a first video made through the API, in three steps. */
export function FirstVideoGuide(props: {
  apiKey: ApiKey | null
  task: TaskLog | null
  baseUrl: string
  onDone: () => void
}) {
  const { t, i18n } = useTranslation()
  const models = useStudioModels()
  const priceOf = useStudioPricer()
  const language = i18n.resolvedLanguage || i18n.language
  const model =
    models.find(
      (candidate) =>
        candidate.name === FIRST_VIDEO_MODEL && !candidate.unavailable
    ) ?? models.find((candidate) => !candidate.unavailable)
  const wanted = {
    ...firstVideoDraft(language),
    model: model?.name ?? FIRST_VIDEO_MODEL,
    resolution: '720p',
  }
  const draft = models.length > 0 ? fitDraftToModel(wanted, models) : wanted
  const price = priceOf(draft)

  let finished = 0
  if (props.apiKey) finished = 1
  if (props.apiKey && props.task) finished = 2
  if (finished === 2 && props.task?.status === TASK_STATUS.SUCCESS) finished = 3

  const cost = price
    ? t(
        '{{seconds}}s at {{resolution}} costs about {{price}}, refunded if it fails.',
        {
          seconds: draft.seconds,
          resolution: draft.resolution,
          price: price.label,
        }
      )
    : undefined

  return (
    <section
      aria-labelledby='overview-guide'
      className='bg-card rounded-card border p-4 sm:p-6'
    >
      <div className='mb-5 flex items-center justify-between gap-3'>
        <h2 id='overview-guide' className='text-section-title'>
          {t('Make your first video through the API in three steps')}
        </h2>
        <span className='text-muted-foreground shrink-0 text-sm tabular-nums'>
          {t('{{completed}}/{{total}} done', { completed: finished, total: 3 })}
        </span>
      </div>
      <ol className='divide-y'>
        <GuideStep
          step={1}
          finished={finished}
          title={t('Create API Key')}
          description={t(
            'The key identifies your requests. Do not share it with anyone.'
          )}
        >
          {props.apiKey ? (
            <div className='bg-muted rounded-control flex flex-wrap items-center justify-between gap-2 px-3 py-2'>
              <span className='font-mono text-sm'>
                {shortKey(props.apiKey.key)}
              </span>
              <CopyKeyButton keyId={props.apiKey.id} />
            </div>
          ) : (
            <CreateKeyButton />
          )}
        </GuideStep>
        <GuideStep
          step={2}
          finished={finished}
          title={t('Send a video request')}
          description={t(
            'Replace {{placeholder}} with your key and run the code.',
            { placeholder: SAMPLE_API_KEY }
          )}
          note={cost}
        >
          <RequestSample
            primary={finished === 1}
            request={{
              baseUrl: props.baseUrl,
              model: draft.model,
              prompt:
                SAMPLE_PROMPTS[normalizeInterfaceLanguage(language)] ??
                SAMPLE_PROMPTS.en,
              seconds: draft.seconds,
              resolution: draft.resolution,
              ratio: draft.ratio,
            }}
          />
        </GuideStep>
        <GuideStep
          step={3}
          finished={finished}
          title={t('Get the result')}
          description={t(
            'A video usually takes a few minutes. Download it here when it is ready.'
          )}
        >
          <GuideResult
            task={props.apiKey ? props.task : null}
            onDone={props.onDone}
          />
        </GuideStep>
      </ol>
    </section>
  )
}
