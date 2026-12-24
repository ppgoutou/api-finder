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
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Form } from '@/components/ui/form'
import { FormNavigationGuard } from '@/features/system-settings/components/form-navigation-guard'
import { savePolicyConfig } from '@/features/system-settings/request-policies/api'
import { handleServerError } from '@/lib/handle-server-error'
import { requireServerSuccess } from '@/lib/server-error-message'

import { updateModelRouteSettings } from '../../api'
import { modelsQueryKeys } from '../../lib'
import {
  changedPolicyOptions,
  changedRouteSettings,
  createRouteSettingsSchema,
  routeSettingsFormValues,
  type RouteSettingsFormValues,
} from '../../lib/route-settings-form'
import type { ModelRouteSettings } from '../../types'
import { HealthSettings } from './health-settings'
import { OwnSettingsModels } from './own-settings-models'
import {
  RouteNumberField,
  RouteSwitchField,
  RouteTextField,
} from './route-settings-fields'
import { RouteSettingsFrame } from './route-settings-frame'
import { RouteSettingsSections } from './route-settings-nav'
import { SessionSettings } from './session-settings'

export function RouteSettingsEditor(props: {
  /** The stored request policy options. */
  options: Record<string, string>
  settings: ModelRouteSettings
  startAt?: string
}) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const schema = useMemo(() => createRouteSettingsSchema(t), [t])
  const stored = useMemo(
    () => routeSettingsFormValues(props.options, props.settings),
    [props.options, props.settings]
  )
  const form = useForm<RouteSettingsFormValues>({
    resolver: zodResolver(schema),
    defaultValues: stored,
  })
  // Subscribe so refreshes can preserve every dirty field, including rule JSON.
  const { dirtyFields, errors } = form.formState
  const dirty = Object.keys(dirtyFields).length > 0
  useEffect(() => {
    form.reset(stored, { keepDirtyValues: true })
  }, [stored, form])

  const save = useMutation({
    mutationFn: async (values: RouteSettingsFormValues) => {
      const options = changedPolicyOptions(values, props.options)
      const route = changedRouteSettings(values, props.settings)
      if (Object.keys(options).length > 0) {
        const policy = await savePolicyConfig(options)
        client.setQueryData(['request-policy'], policy)
        void client.invalidateQueries({ queryKey: ['system-options'] })
        void client.invalidateQueries({ queryKey: ['channel-ops'] })
      }
      if (route) {
        requireServerSuccess(await updateModelRouteSettings(route))
      }
      return Object.keys(options).length > 0 || route !== undefined
    },
    onSuccess: async (changed, values) => {
      form.reset(values)
      if (!changed) {
        toast.info(t('No changes to save'))
        return
      }
      toast.success(t('Routing settings saved'))
      await client.invalidateQueries({ queryKey: modelsQueryKeys.routes() })
      await client.invalidateQueries({
        queryKey: modelsQueryKeys.routeSettings(),
      })
    },
    onError: (error) => handleServerError(error),
    meta: { errorToast: false },
  })
  const submit = form.handleSubmit((values) => save.mutate(values))

  const blocks = [
    {
      id: 'lines',
      title: t('Choosing a line'),
      description: t('Which line a request goes to first.'),
      content: <LineChoiceFields />,
    },
    {
      id: 'retry',
      title: t('Retries after a failure'),
      description: t('Whether a failed request moves to the next line.'),
      content: <RetryFields />,
    },
    {
      id: 'session',
      title: t('Session behavior'),
      description: t(
        'Keeps a conversation on its line, which helps prompt caching.'
      ),
      content: <SessionSettings />,
    },
    {
      id: 'health',
      title: t('Auto pause and recovery'),
      description: t(
        'Stops lines that keep failing and brings them back once they recover.'
      ),
      content: <HealthSettings />,
    },
    {
      id: 'alerts',
      title: t('Alerts'),
      description: t('Uses the Feishu bot of upstream balance alerts.'),
      content: <AlertFields />,
    },
    {
      id: 'models',
      title: t('Models with their own settings'),
      description: t('Their own settings come before the shared ones.'),
      content: <OwnSettingsModels />,
    },
  ]

  return (
    <RouteSettingsFrame
      actions={
        <>
          <Button
            variant='outline'
            size='sm'
            disabled={!dirty || save.isPending}
            onClick={() => form.reset(stored)}
          >
            {t('Discard changes')}
          </Button>
          <Button
            size='sm'
            disabled={save.isPending}
            onClick={() => void submit()}
          >
            {save.isPending ? t('Saving...') : t('Save Changes')}
          </Button>
        </>
      }
    >
      <FormNavigationGuard when={dirty} />
      <Form {...form}>
        <div className='flex h-full min-h-0 flex-col gap-3'>
          {save.isError && (
            <Alert variant='destructive'>
              <AlertDescription>{save.error.message}</AlertDescription>
            </Alert>
          )}
          {Object.keys(errors).length > 0 && (
            <Alert>
              <AlertDescription>
                {t('Correct the invalid settings before saving.')}
              </AlertDescription>
            </Alert>
          )}
          <div className='min-h-0 flex-1'>
            <RouteSettingsSections blocks={blocks} startAt={props.startAt} />
          </div>
        </div>
      </Form>
    </RouteSettingsFrame>
  )
}

function LineChoiceFields() {
  const { t } = useTranslation()
  return (
    <div className='space-y-5'>
      <div className='grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3'>
        <RouteNumberField
          name='route.success_window_minutes'
          min={10}
          max={1440}
          label={t('Success window (minutes)')}
          hint={t('How far back success rates look, 10 to 1440.')}
        />
        <RouteNumberField
          name='route.min_margin_percent'
          min={0}
          max={90}
          label={t('Minimum margin (%)')}
          hint={t(
            'Lines earning less than this take no requests. 0 turns this off.'
          )}
        />
        <RouteNumberField
          name='route.backup_share_percent'
          min={0}
          max={20}
          label={t('Backup share (%)')}
          hint={t(
            'This share of requests starts on a backup line, at most 20. 0 turns this off.'
          )}
        />
        <RouteNumberField
          name='route.success_floor_percent'
          min={0}
          max={100}
          label={t('Success floor (%)')}
          hint={t(
            'Cost-first, weighted and tiered routes try lines under this last. 0 turns this off.'
          )}
        />
        <RouteNumberField
          name='route.success_floor_min_requests'
          min={1}
          label={t('Attempts before judging')}
          hint={t(
            'A line needs this many requests before the success floor applies.'
          )}
        />
      </div>
      <fieldset className='space-y-4 border-t pt-4'>
        <legend className='sr-only'>{t('Cost-first routes')}</legend>
        <p aria-hidden='true' className='text-sm font-medium'>
          {t('Cost-first routes')}
        </p>
        <div className='grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3'>
          <RouteNumberField
            name='route.cost_tolerance_percent'
            min={0}
            max={100}
            label={t('Cost tolerance (%)')}
            hint={t(
              'Lines within this much of the cheapest count as equally cheap.'
            )}
          />
        </div>
      </fieldset>
    </div>
  )
}

function RetryFields() {
  const { t } = useTranslation()
  return (
    <div className='grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3'>
      <RouteNumberField
        name='RetryTimes'
        min={0}
        max={99}
        label={t('Maximum retries')}
        hint={t('Excludes the first attempt. 0 does not retry.')}
      />
      <RouteNumberField
        name='route.max_wait_seconds'
        min={0}
        max={3600}
        label={t('Longest wait (seconds)')}
        hint={t('No other line is tried after this long. 0 sets no limit.')}
      />
      <RouteTextField
        name='AutomaticRetryStatusCodes'
        label={t('Auto-retry status codes')}
        placeholder={t('e.g. 401, 403, 429, 500-599')}
        hint={t('2xx, 504 and 524 are always excluded.')}
      />
    </div>
  )
}

function AlertFields() {
  const { t } = useTranslation()
  return (
    <div className='space-y-4'>
      <div className='grid items-start gap-4 sm:grid-cols-2'>
        <RouteNumberField
          name='route.margin_alert_per_hour'
          min={0}
          label={t('Margin refusal alert (per hour)')}
          hint={t(
            'Sent when one model has this many margin refusals in an hour. 0 turns this off.'
          )}
        />
      </div>
      <RouteSwitchField
        name='route.breaker_notify_enabled'
        label={t('Send pause and recovery notices')}
      />
    </div>
  )
}
