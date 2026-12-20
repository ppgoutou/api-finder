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
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import * as z from 'zod'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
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
import { safeNumberFieldProps } from '@/features/system-settings/utils/numeric-field'
import { requireServerSuccess } from '@/lib/server-error-message'

import { updateModelRouteSettings } from '../../api'
import { modelsQueryKeys } from '../../lib'
import type { ModelRouteSettings } from '../../types'

const schema = z.object({
  retry_times: z.number().int().min(0).max(99),
  success_window_minutes: z.number().int().min(10).max(1440),
  min_margin_percent: z.number().int().min(0).max(90),
  margin_alert_per_hour: z.number().int().min(0),
  success_floor_percent: z.number().int().min(0).max(100),
  success_floor_min_requests: z.number().int().min(1),
  cost_tolerance_percent: z.number().int().min(0).max(100),
  backup_share_percent: z.number().int().min(0).max(20),
  max_wait_seconds: z.number().int().min(0).max(3600),
  breaker_enabled: z.boolean(),
  breaker_failure_threshold: z.number().int().min(1),
  breaker_min_minutes: z.number().int().min(0),
  breaker_reset_minutes: z.number().int().min(1),
  breaker_min_users: z.number().int().min(0),
  breaker_slow_failure_threshold: z.number().int().min(0),
  breaker_slow_min_users: z.number().int().min(0),
  breaker_slow_min_minutes: z.number().int().min(0),
  breaker_slow_reset_minutes: z.number().int().min(1),
  breaker_pause_minutes: z.number().int().min(1),
  breaker_takedown_hint_hours: z.number().int().min(0),
  breaker_notify_enabled: z.boolean(),
})

type NumberField = Exclude<
  keyof ModelRouteSettings,
  'breaker_enabled' | 'breaker_notify_enabled'
>

/**
 * Every routing knob shared by all models in one form: retries, the
 * success window, and the model auto pause.
 */
export function RouteSettingsDialog(props: {
  settings: ModelRouteSettings
  onClose: () => void
}) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const form = useForm<ModelRouteSettings>({
    resolver: zodResolver(schema),
    defaultValues: props.settings,
  })
  const save = useMutation({
    mutationFn: async (values: ModelRouteSettings) =>
      requireServerSuccess(await updateModelRouteSettings(values)),
    onSuccess: async () => {
      toast.success(t('Routing settings saved'))
      await client.invalidateQueries({
        queryKey: modelsQueryKeys.routeSettings(),
      })
      await client.invalidateQueries({ queryKey: ['system-options'] })
      props.onClose()
    },
  })

  const numberField = (
    name: NumberField,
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
  const switchField = (
    name: 'breaker_enabled' | 'breaker_notify_enabled',
    label: string,
    description: string
  ) => (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => (
        <FormItem className='flex items-start justify-between gap-4'>
          <div className='space-y-1'>
            <FormLabel>{t(label)}</FormLabel>
            <FormDescription>{t(description)}</FormDescription>
          </div>
          <FormControl>
            <Switch checked={field.value} onCheckedChange={field.onChange} />
          </FormControl>
        </FormItem>
      )}
    />
  )
  const submit = form.handleSubmit((values) => save.mutate(values))

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) props.onClose()
      }}
      title={t('Routing settings')}
      description={t(
        'These apply to every model. Each model’s own route mode and line order are set on its card below.'
      )}
      contentClassName='sm:max-w-2xl'
      footer={
        <>
          <Button
            variant='outline'
            disabled={save.isPending}
            onClick={props.onClose}
          >
            {t('Cancel')}
          </Button>
          <Button disabled={save.isPending} onClick={() => void submit()}>
            {save.isPending ? t('Saving...') : t('Save')}
          </Button>
        </>
      }
    >
      <Form {...form}>
        <form
          className='space-y-6'
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <section className='space-y-4'>
            <h3 className='text-sm font-medium'>{t('Routes')}</h3>
            <div className='grid gap-4 sm:grid-cols-2'>
              {numberField(
                'retry_times',
                0,
                'Maximum retries',
                'After a failed attempt, how many more lines a request tries. 0 does not retry.'
              )}
              {numberField(
                'success_window_minutes',
                10,
                'Success window (minutes)',
                'How far back line success rates and success-first routes look, 10 to 1440.'
              )}
              {numberField(
                'min_margin_percent',
                0,
                'Minimum margin (%)',
                'A model with a route never sends a request to a line that earns less than this on it, backups and retries included. When no line qualifies, the request fails and is not charged. 0 turns this off.'
              )}
              {numberField(
                'max_wait_seconds',
                0,
                'Longest wait (seconds)',
                'A request stops trying other lines once this long has passed since it arrived. 0 leaves it to the retry count.'
              )}
              {numberField(
                'backup_share_percent',
                0,
                'Backup share (%)',
                'This share of cost-first and success-first requests starts on one of the other lines, so their success rates stay known. 0 turns this off, at most 20.'
              )}
              {numberField(
                'margin_alert_per_hour',
                0,
                'Margin refusal alert (per hour)',
                'When this many requests of one model fail on the minimum margin within an hour, the Feishu bot of balance alerts is told. 0 turns this off.'
              )}
            </div>
          </section>
          <section className='space-y-4'>
            <h3 className='text-sm font-medium'>{t('Cost-first routes')}</h3>
            <div className='grid gap-4 sm:grid-cols-3'>
              {numberField(
                'cost_tolerance_percent',
                0,
                'Cost tolerance (%)',
                'Lines costing within this much of the cheapest count as equally cheap and go by success rate. 0 always takes the cheapest.'
              )}
              {numberField(
                'success_floor_percent',
                0,
                'Success floor (%)',
                'A line whose success rate in the window is under this goes last, whatever it costs. 0 turns this off.'
              )}
              {numberField(
                'success_floor_min_requests',
                1,
                'Attempts before judging',
                'The success floor only judges a line with at least this many attempts in the window.'
              )}
            </div>
          </section>
          <section className='space-y-4'>
            <h3 className='text-sm font-medium'>{t('Model auto pause')}</h3>
            {switchField(
              'breaker_enabled',
              'Enable model auto pause',
              'When a supplier keeps failing a model’s requests for reasons that are not the customer’s own (no source, unavailable, busy, failed generations), that line is paused and requests go to its other lines; a model with no other line is marked temporarily unavailable. A request retried on the same line counts once. Statuses an administrator sets by hand are always kept.'
            )}
            <div className='grid gap-4 sm:grid-cols-2'>
              {numberField(
                'breaker_failure_threshold',
                1,
                'Failed requests in a row',
                'How many requests a line fails in a row, with no success between them, pause the model on that line.'
              )}
              {numberField(
                'breaker_min_minutes',
                0,
                'Failing for at least (minutes)',
                'The time from the first to the last of those failures, so a burst from one script does not pause the model.'
              )}
              {numberField(
                'breaker_reset_minutes',
                1,
                'Count resets after (minutes)',
                'When no failure comes for this long, the count starts over.'
              )}
              {numberField(
                'breaker_min_users',
                0,
                'From at least (users)',
                'How many different users the failures must come from. 0 or 1 does not check.'
              )}
            </div>
            <h4 className='text-sm font-medium'>
              {t('Slow failures (rarely used models)')}
            </h4>
            <div className='grid gap-4 sm:grid-cols-2'>
              {numberField(
                'breaker_slow_failure_threshold',
                0,
                'Failed requests in a row',
                'Pauses a model whose failures come hours apart. 0 turns it off.'
              )}
              {numberField(
                'breaker_slow_min_users',
                0,
                'From at least (users)',
                'How many different users the failures must come from.'
              )}
              {numberField(
                'breaker_slow_min_minutes',
                0,
                'Failing for at least (minutes)',
                'The time from the first to the last of those failures.'
              )}
              {numberField(
                'breaker_slow_reset_minutes',
                1,
                'Count resets after (minutes)',
                'When no failure comes for this long, the count starts over. No shorter than the count reset above.'
              )}
            </div>
            <div className='grid gap-4 sm:grid-cols-2'>
              {numberField(
                'breaker_pause_minutes',
                1,
                'Longest wait between tests (minutes)',
                'A paused model is first tested after 5 minutes, then 15 minutes after a failed test, then this long between tests.'
              )}
              {numberField(
                'breaker_takedown_hint_hours',
                0,
                'Suggest takedown after (hours)',
                'Sends one notice when a model has stayed paused this long with every test failing. 0 turns it off.'
              )}
            </div>
            {switchField(
              'breaker_notify_enabled',
              'Send pause and recovery notices',
              'Uses the Feishu bot of upstream balance alerts.'
            )}
          </section>
        </form>
      </Form>
    </Dialog>
  )
}
