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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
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
import {
  TASK_SUBMIT_GUARD_MODES,
  type TaskSubmitGuardMode,
} from './task-submit-guard-mode'

const OPTION_PREFIX = 'task_submit_guard_setting.'

const taskSubmitGuardSchema = z.object({
  mode: z.enum(TASK_SUBMIT_GUARD_MODES),
  max_pending: z.number().int().min(1),
  retry_after_seconds: z.number().int().min(1),
  alert_enabled: z.boolean(),
  alert_minutes: z.number().int().min(1),
  reconcile_enabled: z.boolean(),
  refund_watch_enabled: z.boolean(),
})

export type TaskSubmitGuardFormValues = z.infer<typeof taskSubmitGuardSchema>

type TaskSubmitGuardSettingsSectionProps = {
  defaultValues: TaskSubmitGuardFormValues
}

const FIELDS = [
  'mode',
  'max_pending',
  'retry_after_seconds',
  'alert_enabled',
  'alert_minutes',
  'reconcile_enabled',
  'refund_watch_enabled',
] as const

const MODE_LABELS: Record<TaskSubmitGuardMode, string> = {
  off: 'Off',
  observe: 'Observe only (count and alert, never refuse)',
  enforce: 'Refuse as busy',
}

/**
 * Caps how many task submissions of one upstream model may wait for the
 * upstream task ID at once, and answers "busy" past the cap.
 */
export function TaskSubmitGuardSettingsSection(
  props: TaskSubmitGuardSettingsSectionProps
) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()

  const form = useForm<TaskSubmitGuardFormValues>({
    resolver: zodResolver(taskSubmitGuardSchema),
    defaultValues: props.defaultValues,
  })
  useResetForm(form, props.defaultValues)

  const onSubmit = async (values: TaskSubmitGuardFormValues) => {
    for (const name of FIELDS) {
      if (values[name] !== props.defaultValues[name]) {
        await updateOption.mutateAsync({
          key: `${OPTION_PREFIX}${name}`,
          value: values[name],
        })
      }
    }
  }

  const numberField = (
    name: 'max_pending' | 'retry_after_seconds' | 'alert_minutes',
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
            <Input type='number' min={1} {...safeNumberFieldProps(field)} />
          </FormControl>
          <FormDescription>{t(description)}</FormDescription>
          <FormMessage />
        </FormItem>
      )}
    />
  )

  const switchField = (
    name: 'alert_enabled' | 'reconcile_enabled' | 'refund_watch_enabled',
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

  const modeItems = TASK_SUBMIT_GUARD_MODES.map((mode) => ({
    value: mode,
    label: t(MODE_LABELS[mode]),
  }))

  return (
    <SettingsSection title={t('Upstream busy guard')}>
      <p className='text-muted-foreground text-sm'>
        {t(
          'When an upstream holds its replies, new video orders only pile up behind it. This counts, per upstream model, the submissions still waiting for the upstream task ID. Past the cap a new request is answered busy (503 with Retry-After) before anything is sent upstream, so it costs nothing. A count that is never released expires after 11 minutes, so a wrong count cannot block a model for longer.'
        )}
      </p>
      <Form {...form}>
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)} autoComplete='off'>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            isSaving={updateOption.isPending}
          />
          <SettingsFormGrid>
            <FormField
              control={form.control}
              name='mode'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Mode')}</FormLabel>
                  <Select
                    items={modeItems}
                    value={field.value}
                    onValueChange={field.onChange}
                  >
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent alignItemWithTrigger={false}>
                      <SelectGroup>
                        {modeItems.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  <FormDescription>
                    {t(
                      'Start with observe only: it lets every request through and alerts when the cap would have refused one. Switch to refuse once the alerts look right.'
                    )}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            {numberField(
              'max_pending',
              'Waiting submissions per model',
              'How many submissions of one upstream model may wait for the upstream task ID at the same time. Every channel of the same plugin and model shares it.'
            )}
            {numberField(
              'retry_after_seconds',
              'Retry after (seconds)',
              'Sent in the Retry-After header of a busy answer.'
            )}
            {numberField(
              'alert_minutes',
              'Alert at most every (minutes)',
              'One message per model in this window; later refusals in it are counted and reported with the next message.'
            )}
          </SettingsFormGrid>
          {switchField(
            'alert_enabled',
            'Alert on piling up',
            'Sends the model, the waiting count and the cap to the Feishu bot of upstream balance alerts when the cap is reached.'
          )}
          {switchField(
            'reconcile_enabled',
            'Hourly upstream order reconciliation',
            'Every hour, compares the orders the upstream lists for the keys of reconciled channels with our tasks, for the hour that ended an hour ago, and sends orders without a task to the same Feishu bot. Failed and refunded orders are not reported.'
          )}
          {switchField(
            'refund_watch_enabled',
            'Refund watch',
            'Alerts when the gateway itself ends a paid task and refunds it (timeout, lost polling, no channel) although the upstream never said it failed. The upstream status of that order is read again after 30 minutes and 2 hours, and an alert is sent if the upstream finished it or is still generating. Uses the same Feishu bot.'
          )}
        </SettingsForm>
      </Form>
    </SettingsSection>
  )
}
