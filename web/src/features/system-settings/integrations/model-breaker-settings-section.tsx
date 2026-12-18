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
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import * as z from 'zod'

import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'

import {
  SettingsForm,
  SettingsFormGrid,
  SettingsSwitchContent,
  SettingsSwitchItem,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useResetForm } from '../hooks/use-reset-form'
import { useUpdateOption } from '../hooks/use-update-option'
import { safeNumberFieldProps } from '../utils/numeric-field'

const OPTION_PREFIX = 'model_breaker_setting.'

const modelBreakerSchema = z.object({
  enabled: z.boolean(),
  failure_threshold: z.number().int().min(1),
  min_minutes: z.number().int().min(0),
  pause_minutes: z.number().int().min(1),
  reset_minutes: z.number().int().min(1),
  min_users: z.number().int().min(0),
  notify_enabled: z.boolean(),
})

export type ModelBreakerFormValues = z.infer<typeof modelBreakerSchema>

type ModelBreakerSettingsSectionProps = {
  defaultValues: ModelBreakerFormValues
}

const FIELDS = [
  'enabled',
  'failure_threshold',
  'min_minutes',
  'pause_minutes',
  'reset_minutes',
  'min_users',
  'notify_enabled',
] as const

type NumberFieldName =
  | 'failure_threshold'
  | 'min_minutes'
  | 'pause_minutes'
  | 'reset_minutes'
  | 'min_users'

/**
 * Pauses a model on a channel after the supplier keeps saying it has no
 * source for it, and lists it again once a test request succeeds.
 */
export function ModelBreakerSettingsSection(
  props: ModelBreakerSettingsSectionProps
) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()

  const form = useForm<ModelBreakerFormValues>({
    resolver: zodResolver(modelBreakerSchema),
    defaultValues: props.defaultValues,
  })
  useResetForm(form, props.defaultValues)

  const onSubmit = async (values: ModelBreakerFormValues) => {
    for (const name of FIELDS) {
      if (values[name] !== props.defaultValues[name]) {
        await updateOption.mutateAsync({
          key: `${OPTION_PREFIX}${name}`,
          value: values[name],
        })
      }
    }
  }

  const switchField = (
    name: 'enabled' | 'notify_enabled',
    label: string,
    description: string
  ) => (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => (
        <SettingsSwitchItem>
          <SettingsSwitchContent>
            <FormLabel>{t(label)}</FormLabel>
            <FormDescription>{t(description)}</FormDescription>
          </SettingsSwitchContent>
          <FormControl>
            <Switch checked={field.value} onCheckedChange={field.onChange} />
          </FormControl>
        </SettingsSwitchItem>
      )}
    />
  )

  const numberField = (
    name: NumberFieldName,
    min: number,
    label: string,
    description: string
  ) => (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{t(label)}</FormLabel>
          <FormControl>
            <Input type='number' min={min} {...safeNumberFieldProps(field)} />
          </FormControl>
          <FormDescription>{t(description)}</FormDescription>
          <FormMessage />
        </FormItem>
      )}
    />
  )

  return (
    <SettingsSection title={t('Model auto pause')}>
      <p className='text-muted-foreground text-sm'>
        {t(
          'When a supplier keeps answering that it has no source for a model, requests for it go to its other channels. When no channel is left, the model is marked temporarily unavailable and requests are refused at once instead of failing upstream. One real request is let through after each pause to test it, and the model is listed again on its own once that succeeds. Only answers that clearly mean no stock count; ordinary 502, 503, 504 and timeouts do not.'
        )}
      </p>
      <Form {...form}>
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)} autoComplete='off'>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            isSaving={updateOption.isPending}
          />
          {switchField(
            'enabled',
            'Enable model auto pause',
            'Statuses an administrator sets by hand are always kept.'
          )}
          <SettingsFormGrid>
            {numberField(
              'failure_threshold',
              1,
              'Failures in a row',
              'How many no-source failures in a row, with no success between them, pause the model on that channel.'
            )}
            {numberField(
              'min_minutes',
              0,
              'Failing for at least (minutes)',
              'The time from the first to the last of those failures, so a burst from one script does not pause the model.'
            )}
            {numberField(
              'pause_minutes',
              1,
              'Test again after (minutes)',
              'How long a paused model waits before one request is let through to test it.'
            )}
            {numberField(
              'reset_minutes',
              1,
              'Count restarts after a quiet gap of (minutes)',
              'When no-source failures stop for this long, the count starts again. Keep it long, since a model few people call may fail only a few times an hour.'
            )}
            {numberField(
              'min_users',
              0,
              'From at least (users)',
              'How many different users the failures must come from. 0 or 1 does not check.'
            )}
          </SettingsFormGrid>
          {switchField(
            'notify_enabled',
            'Send pause and recovery notices',
            'Uses the Feishu bot of upstream balance alerts.'
          )}
        </SettingsForm>
      </Form>
    </SettingsSection>
  )
}
