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
import { Check, ExternalLink, Lock } from 'lucide-react'
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { getServerErrorMessage } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import { useKitSteps } from '../hooks/use-kit-access'
import {
  KIT_X_HANDLE,
  KIT_X_PROFILE_URL,
  type KitState,
} from '../lib/kit-access'
import { KIT_PANEL } from '../lib/styles'

interface KitUnlockProps {
  state: KitState
  /** Step 3: asks the server for the guide. */
  onOpenKit: () => void
  opening: boolean
  openError?: string
}

type StepState = 'done' | 'active' | 'locked'

interface UnlockStepProps {
  index: number
  state: StepState
  title: string
  description: ReactNode
  children?: ReactNode
}

function UnlockStep(props: UnlockStepProps) {
  return (
    <li
      data-state={props.state}
      className={cn(
        'flex gap-4 rounded-xl border p-4 transition-colors',
        props.state === 'active' && 'border-primary/50 bg-primary/5',
        props.state === 'locked' && 'opacity-60'
      )}
    >
      <span
        aria-hidden
        className={cn(
          'flex size-7 shrink-0 items-center justify-center rounded-full border text-sm font-semibold',
          props.state === 'done' &&
            'border-primary bg-primary text-primary-foreground'
        )}
      >
        {props.state === 'done' ? <Check className='size-4' /> : props.index}
      </span>
      <div className='flex min-w-0 flex-1 flex-col gap-2'>
        <h3 className='font-medium'>{props.title}</h3>
        <div className='text-muted-foreground text-sm'>{props.description}</div>
        {props.children}
      </div>
    </li>
  )
}

/**
 * Three steps the server checks: a post our X account published, a visit to
 * the profile before the follow is confirmed, then the guide.
 */
export function KitUnlock(props: KitUnlockProps) {
  const { t } = useTranslation()
  const inputId = useId()
  const handle = `@${KIT_X_HANDLE}`
  const steps = useKitSteps()
  const stage = props.state.stage
  const [link, setLink] = useState('')
  const [linkError, setLinkError] = useState<string | null>(null)

  const stepState = (step: number): StepState => {
    if (stage >= step) return 'done'
    return stage === step - 1 ? 'active' : 'locked'
  }

  const verify = (event: FormEvent) => {
    event.preventDefault()
    if (!link.trim()) {
      setLinkError(t('Paste a post link to continue.'))
      return
    }
    setLinkError(null)
    steps.verifyPost.mutate(link.trim(), {
      onError: (error) => setLinkError(getServerErrorMessage(error)),
    })
  }
  const followError = steps.confirmFollow.error ?? steps.openProfile.error

  return (
    <section
      aria-labelledby='ugc-kit-unlock'
      className={cn(KIT_PANEL, 'flex flex-col gap-5 p-5 sm:p-6')}
    >
      <div className='flex flex-wrap items-start justify-between gap-3'>
        <div className='flex flex-col gap-1'>
          <h2
            id='ugc-kit-unlock'
            className='flex items-center gap-2 text-lg font-semibold'
          >
            <Lock className='size-4' aria-hidden />
            {t('Unlock the kit')}
          </h2>
          <p className='text-muted-foreground text-sm'>
            {t('Verify a post, follow us on X, then open the guide.')}
          </p>
        </div>
        <span className='text-muted-foreground text-sm' aria-live='polite'>
          {t('{{done}} of {{total}} complete', {
            done: Math.min(stage, 3),
            total: 3,
          })}
        </span>
      </div>
      <ol className='flex flex-col gap-3'>
        <UnlockStep
          index={1}
          state={stepState(1)}
          title={t('Paste a post from {{handle}}', { handle })}
          description={t(
            'On any post by {{handle}}, tap Share, then Copy link.',
            { handle }
          )}
        >
          {stage === 0 ? (
            <form onSubmit={verify} noValidate>
              <Field data-invalid={linkError ? true : undefined}>
                <FieldLabel htmlFor={inputId} className='sr-only'>
                  {t('X post link')}
                </FieldLabel>
                <div className='flex flex-col gap-2 sm:flex-row'>
                  <Input
                    id={inputId}
                    type='url'
                    inputMode='url'
                    autoComplete='off'
                    placeholder={`https://x.com/${KIT_X_HANDLE}/status/…`}
                    value={link}
                    aria-invalid={linkError ? true : undefined}
                    onChange={(event) => {
                      setLink(event.target.value)
                      if (linkError) setLinkError(null)
                    }}
                  />
                  <Button
                    type='submit'
                    className='shrink-0'
                    disabled={steps.verifyPost.isPending}
                  >
                    {steps.verifyPost.isPending
                      ? t('Checking X…')
                      : t('Verify post')}
                  </Button>
                </div>
                {linkError ? <FieldError>{linkError}</FieldError> : null}
              </Field>
            </form>
          ) : (
            props.state.post && (
              <FieldDescription>
                <a
                  href={props.state.post}
                  target='_blank'
                  rel='noopener noreferrer'
                  className='inline-flex items-center gap-1 underline-offset-4 hover:underline'
                >
                  {t('Post verified')}
                  <ExternalLink className='size-3.5' aria-hidden />
                </a>
              </FieldDescription>
            )
          )}
        </UnlockStep>
        <UnlockStep
          index={2}
          state={stepState(2)}
          title={t('Follow {{handle}} on X', { handle })}
          description={
            stage >= 2
              ? t('Follow marked complete.')
              : t(
                  'Open our profile in a new tab, tap Follow, then come back here to confirm.'
                )
          }
        >
          {stage === 1 && (
            <div className='flex flex-col gap-2'>
              <div className='flex flex-wrap gap-2'>
                <Button
                  variant={props.state.profile_opened ? 'outline' : 'default'}
                  nativeButton={false}
                  render={
                    <a
                      href={KIT_X_PROFILE_URL}
                      target='_blank'
                      rel='noopener noreferrer'
                      onClick={() => steps.openProfile.mutate(undefined)}
                      onAuxClick={() => steps.openProfile.mutate(undefined)}
                    />
                  }
                >
                  {t('Open {{handle}}', { handle })}
                  <ExternalLink aria-hidden />
                </Button>
                <Button
                  variant={props.state.profile_opened ? 'default' : 'outline'}
                  disabled={
                    !props.state.profile_opened || steps.confirmFollow.isPending
                  }
                  onClick={() => steps.confirmFollow.mutate(undefined)}
                >
                  <Check aria-hidden />
                  {t('I followed')}
                </Button>
              </div>
              {followError ? (
                <p className='text-destructive text-sm' role='alert'>
                  {getServerErrorMessage(followError)}
                </p>
              ) : null}
            </div>
          )}
        </UnlockStep>
        <UnlockStep
          index={3}
          state={stepState(3)}
          title={t('Open the kit')}
          description={t(
            'The complete workflow, prompts, and a checklist for your first video.'
          )}
        >
          {stage === 2 && (
            <div className='flex flex-col gap-2'>
              <div>
                <Button onClick={props.onOpenKit} disabled={props.opening}>
                  {t('Open the kit')}
                </Button>
              </div>
              {props.openError ? (
                <p className='text-destructive text-sm' role='alert'>
                  {props.openError}
                </p>
              ) : null}
            </div>
          )}
        </UnlockStep>
      </ol>
    </section>
  )
}
