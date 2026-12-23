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
import { useMutation } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'
import { useForm, type FieldPath } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import * as z from 'zod'

import { PageFooterPortal } from '@/components/layout/components/page-footer'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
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
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { TitledCard } from '@/components/ui/titled-card'
import { handleServerError } from '@/lib/handle-server-error'

import { FormNavigationGuard } from '../components/form-navigation-guard'
import { useResetForm } from '../hooks/use-reset-form'
import { useUpdateOption } from '../hooks/use-update-option'
import { safeNumberFieldProps } from '../utils/numeric-field'
import { sendBalanceAlertTest } from './balance-alert-api'
import { createBalanceMonitorSchema } from './balance-monitor-schema'
import { BalanceMonitorsCard } from './balance-monitors-card'

const FEISHU_WEBHOOK_PATTERN =
  /^https:\/\/open\.(feishu\.cn|larksuite\.com)\/open-apis\/bot\/\S+$/

const DIGEST_HOURS = [1, 2, 3, 4, 6, 8, 12, 24]

const createFeishuAlertsSchema = (t: (key: string) => string) =>
  z.object({
    balance_alert_setting: z.object({
      enabled: z.boolean(),
      payment_notice_enabled: z.boolean(),
      feishu_webhook_url: z
        .string()
        .trim()
        .refine(
          (value) => value === '' || FEISHU_WEBHOOK_PATTERN.test(value),
          t(
            'Use a Feishu bot webhook URL, like https://open.feishu.cn/open-apis/bot/v2/hook/...'
          )
        ),
      // The saved secret is never sent to the browser; blank keeps it.
      feishu_sign_secret: z.string().trim(),
      interval_minutes: z.number().int().min(1),
      repeat_minutes: z.number().int().min(1),
      monitors: z.array(createBalanceMonitorSchema(t)),
    }),
    task_error_alert_setting: z.object({
      enabled: z.boolean(),
      hourly_stats_enabled: z.boolean(),
      digest_hours: z.number().int().min(1).max(24),
      merge_minutes: z.number().int().min(1),
    }),
    model_breaker_setting: z.object({ notify_enabled: z.boolean() }),
  })

/** Grouped and named like the options, so `group.name` is the option key. */
export type FeishuAlertsFormValues = z.infer<
  ReturnType<typeof createFeishuAlertsSchema>
>

/** The options whose value differs, as the option API takes them. */
function changedOptions(
  values: FeishuAlertsFormValues,
  saved: FeishuAlertsFormValues
): { key: string; value: string | number | boolean }[] {
  const savedGroups: Record<string, Record<string, unknown>> = saved
  return Object.entries(values).flatMap(([group, options]) =>
    Object.entries(options).flatMap(([name, value]) => {
      const next = Array.isArray(value) ? JSON.stringify(value) : value
      const before = savedGroups[group][name]
      const previous = Array.isArray(before) ? JSON.stringify(before) : before
      return next === previous ? [] : [{ key: `${group}.${name}`, value: next }]
    })
  )
}

/** Everything sent to the Feishu group: the bot, what to send, and when. */
export function FeishuAlertsSection(props: {
  defaultValues: FeishuAlertsFormValues
}) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()
  const form = useForm<FeishuAlertsFormValues>({
    resolver: zodResolver(createFeishuAlertsSchema(t)),
    defaultValues: props.defaultValues,
  })
  useResetForm(form, props.defaultValues)
  const { isDirty, dirtyFields } = form.formState
  const sendTest = useMutation({
    mutationFn: sendBalanceAlertTest,
    onSuccess: () => toast.success(t('Test message sent')),
    onError: (error) => handleServerError(error),
  })
  const botChanged = Boolean(
    dirtyFields.balance_alert_setting?.feishu_webhook_url ||
    dirtyFields.balance_alert_setting?.feishu_sign_secret
  )

  const onSubmit = async (values: FeishuAlertsFormValues) => {
    try {
      for (const option of changedOptions(values, props.defaultValues)) {
        await updateOption.mutateAsync(option)
      }
    } catch {
      // The failed option was reported; the edits stay on the page.
      return
    }
    form.reset({
      ...values,
      balance_alert_setting: {
        ...values.balance_alert_setting,
        feishu_sign_secret: '',
      },
    })
  }

  const switchRow = (
    name: FieldPath<FeishuAlertsFormValues>,
    label: string,
    description: string,
    extra?: ReactNode
  ) => (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => (
        <FormItem className='flex flex-row items-center justify-between gap-4 py-3'>
          <div className='min-w-0 space-y-0.5'>
            <FormLabel>{label}</FormLabel>
            <FormDescription className='text-xs'>{description}</FormDescription>
          </div>
          <div className='flex shrink-0 items-center gap-3'>
            {extra}
            <FormControl>
              <Switch
                checked={field.value === true}
                onCheckedChange={field.onChange}
              />
            </FormControl>
          </div>
        </FormItem>
      )}
    />
  )

  const minutesField = (
    name: FieldPath<FeishuAlertsFormValues>,
    label: string,
    description: string
  ) => (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <FormControl>
            <Input type='number' min={1} {...safeNumberFieldProps(field)} />
          </FormControl>
          <FormDescription>{description}</FormDescription>
          <FormMessage />
        </FormItem>
      )}
    />
  )

  const digestInterval = (
    <FormField
      control={form.control}
      name='task_error_alert_setting.digest_hours'
      render={({ field }) => {
        const options = [...new Set([...DIGEST_HOURS, field.value])]
          .sort((a, b) => a - b)
          .map((hours) => ({
            value: String(hours),
            label: t('Every {{count}} hours', { count: hours }),
          }))
        return (
          <Select
            items={options}
            value={String(field.value)}
            onValueChange={(value) => field.onChange(Number(value))}
          >
            <SelectTrigger aria-label={t('How often the digest is sent')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )
      }}
    />
  )

  return (
    <Form {...form}>
      <FormNavigationGuard when={isDirty} />
      <div className='flex max-w-4xl flex-col gap-4 pb-4'>
        <TitledCard
          title={t('Feishu bot')}
          description={t('Every alert goes to this group.')}
          disableHoverEffect
        >
          <div className='space-y-4'>
            <FormField
              control={form.control}
              name='balance_alert_setting.feishu_webhook_url'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Bot address')}</FormLabel>
                  <FormControl>
                    <Input
                      placeholder='https://open.feishu.cn/open-apis/bot/v2/hook/...'
                      {...field}
                    />
                  </FormControl>
                  <FormDescription>
                    {t(
                      'Add a custom bot to a Feishu group and paste its address here.'
                    )}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name='balance_alert_setting.feishu_sign_secret'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Signature secret')}</FormLabel>
                  <FormControl>
                    <Input
                      type='password'
                      placeholder={t('Leave blank to keep the saved one')}
                      autoComplete='new-password'
                      {...field}
                    />
                  </FormControl>
                  <FormDescription>
                    {t(
                      'Only needed when the bot checks signatures. A saved secret is never shown.'
                    )}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className='flex flex-wrap items-center gap-2'>
              <Button
                type='button'
                variant='outline'
                disabled={sendTest.isPending || botChanged}
                onClick={() => sendTest.mutate()}
              >
                {t('Send test message')}
              </Button>
              {botChanged && (
                <span className='text-muted-foreground text-xs'>
                  {t('Save the changes first.')}
                </span>
              )}
            </div>
          </div>
        </TitledCard>

        <TitledCard
          title={t('Which alerts to send')}
          description={t('Alerts switched off are not sent to the group.')}
          disableHoverEffect
          contentClassName='divide-y py-0 sm:py-0'
        >
          {switchRow(
            'balance_alert_setting.enabled',
            t('Low upstream balance'),
            t(
              'When a balance drops under the amount set below; the digest says when it recovers'
            )
          )}
          {switchRow(
            'task_error_alert_setting.enabled',
            t('Errors that need action'),
            t(
              'Broken keys, settlement errors or no line left, sent as they happen'
            )
          )}
          {switchRow(
            'task_error_alert_setting.hourly_stats_enabled',
            t('Regular digest'),
            t('Task counts, upstream balances and what was handled on its own'),
            digestInterval
          )}
          {switchRow(
            'balance_alert_setting.payment_notice_enabled',
            t('Customer payments'),
            t(
              'Every top-up and redemption code, with the username and amount'
            )
          )}
          {switchRow(
            'model_breaker_setting.notify_enabled',
            t('Models paused and back'),
            t('When a model is paused automatically or comes back')
          )}
          <p className='text-muted-foreground py-3 text-xs'>
            {t(
              'Alerts about a busy upstream, reconciliation and refunds are switched on in'
            )}{' '}
            <Link
              to='/system-settings/operations/$section'
              params={{ section: 'task-submit-guard' }}
              className='text-primary hover:underline'
            >
              {t('Upstream busy guard')}
            </Link>
          </p>
        </TitledCard>

        <BalanceMonitorsCard form={form} />

        <Card>
          <Collapsible>
            <CollapsibleTrigger className='group/rate focus-visible:ring-ring/50 flex w-full items-center justify-between gap-3 rounded-lg px-4 text-left outline-none focus-visible:ring-3 sm:px-5'>
              <span className='min-w-0'>
                <span className='block font-medium'>
                  {t('How often to check')}
                </span>
                <span className='text-muted-foreground block text-xs'>
                  {t('Balance checks, repeated reminders and merged errors')}
                </span>
              </span>
              <ChevronDown
                aria-hidden='true'
                className='text-muted-foreground size-4 shrink-0 transition-transform group-data-[panel-open]/rate:rotate-180'
              />
            </CollapsibleTrigger>
            <CollapsibleContent>
              <CardContent className='grid items-start gap-4 pt-4 sm:grid-cols-3 sm:px-5'>
                {minutesField(
                  'balance_alert_setting.interval_minutes',
                  t('Check every (minutes)'),
                  t('How often balances are read.')
                )}
                {minutesField(
                  'balance_alert_setting.repeat_minutes',
                  t('Repeat reminder every (minutes)'),
                  t('While a balance stays low, remind again after this long.')
                )}
                {minutesField(
                  'task_error_alert_setting.merge_minutes',
                  t('Merge repeats for (minutes)'),
                  t(
                    'The same error on one channel is sent once with its count. Urgent errors are never held.'
                  )
                )}
              </CardContent>
            </CollapsibleContent>
          </Collapsible>
        </Card>
      </div>

      {(isDirty || updateOption.isPending) && (
        <PageFooterPortal>
          {/* The end padding keeps Save clear of the floating support button. */}
          <div className='flex max-w-4xl flex-wrap items-center justify-between gap-2 pe-16 xl:pe-0'>
            <span className='text-muted-foreground text-sm'>
              {t('You have unsaved changes')}
            </span>
            <div className='flex gap-2'>
              <Button
                type='button'
                variant='outline'
                disabled={updateOption.isPending}
                onClick={() => form.reset(props.defaultValues)}
              >
                {t('Discard changes')}
              </Button>
              <Button
                type='button'
                disabled={updateOption.isPending}
                onClick={form.handleSubmit(onSubmit)}
              >
                {t('Save')}
              </Button>
            </div>
          </div>
        </PageFooterPortal>
      )}
    </Form>
  )
}
