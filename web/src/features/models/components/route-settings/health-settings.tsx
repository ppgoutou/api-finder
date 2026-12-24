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
import { useFormContext, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'

import {
  MAX_CHANNEL_TEST_CONCURRENCY,
  type RouteSettingsFormValues,
} from '../../lib/route-settings-form'
import {
  FoldedFields,
  RouteNumberField,
  RouteSwitchField,
  RouteTextField,
} from './route-settings-fields'

/** The channel test modes with their labels and hints, as i18n keys. */
const TEST_MODES = [
  {
    value: 'scheduled_all',
    label: 'Actively check all channels',
    hint: 'Periodically checks all channels except manually disabled ones to detect failures and recover channels automatically.',
  },
  {
    value: 'auto_ban_only',
    label: 'Actively check auto-disable-enabled channels',
    hint: 'Periodically checks only channels with auto-disable enabled, excluding manually disabled channels.',
  },
  {
    value: 'passive_recovery',
    label: 'Check channels awaiting recovery only',
    hint: 'Does not check healthy channels. It only rechecks auto-disabled channels and restores them after they recover.',
  },
] as const

/** Pausing one model of a line, disabling a whole channel, and its tests. */
export function HealthSettings() {
  return (
    <div className='space-y-5'>
      <ModelPauseFields />
      <ChannelDisableFields />
      <ChannelTestFields />
    </div>
  )
}

function ModelPauseFields() {
  const { t } = useTranslation()
  return (
    <>
      <RouteSwitchField
        name='route.breaker_enabled'
        label={t('Enable model auto pause')}
        hint={t(
          'Pauses only the failing model. Other models on the line keep working.'
        )}
      />
      <div className='grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3'>
        <RouteNumberField
          name='route.breaker_failure_threshold'
          min={1}
          label={t('Failed requests in a row')}
        />
        <RouteNumberField
          name='route.breaker_min_minutes'
          min={0}
          label={t('Failing for at least (minutes)')}
        />
        <RouteNumberField
          name='route.breaker_pause_minutes'
          min={1}
          label={t('Longest wait between tests (minutes)')}
        />
      </div>
      <FoldedFields
        title={t('More pause conditions')}
        names={[
          'route.breaker_reset_minutes',
          'route.breaker_min_users',
          'route.breaker_takedown_hint_hours',
          'route.breaker_slow_failure_threshold',
          'route.breaker_slow_min_users',
          'route.breaker_slow_min_minutes',
          'route.breaker_slow_reset_minutes',
        ]}
      >
        <div className='grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3'>
          <RouteNumberField
            name='route.breaker_reset_minutes'
            min={1}
            label={t('Count resets after (minutes)')}
            hint={t(
              'When no failure comes for this long, the count starts over.'
            )}
          />
          <RouteNumberField
            name='route.breaker_min_users'
            min={0}
            label={t('From at least (users)')}
            hint={t(
              'How many different users the failures must come from. 0 or 1 does not check.'
            )}
          />
          <RouteNumberField
            name='route.breaker_takedown_hint_hours'
            min={0}
            label={t('Suggest takedown after (hours)')}
            hint={t(
              'Sends one notice when a model has stayed paused this long with every test failing. 0 turns it off.'
            )}
          />
        </div>
        <fieldset className='space-y-4'>
          <legend className='text-sm font-medium'>
            {t('Slow failures (rarely used models)')}
          </legend>
          <div className='grid items-start gap-4 sm:grid-cols-2'>
            <RouteNumberField
              name='route.breaker_slow_failure_threshold'
              min={0}
              label={t('Failed requests in a row')}
              hint={t(
                'Pauses a model whose failures come hours apart. 0 turns it off.'
              )}
            />
            <RouteNumberField
              name='route.breaker_slow_min_users'
              min={0}
              label={t('From at least (users)')}
            />
            <RouteNumberField
              name='route.breaker_slow_min_minutes'
              min={0}
              label={t('Failing for at least (minutes)')}
            />
            <RouteNumberField
              name='route.breaker_slow_reset_minutes'
              min={1}
              label={t('Count resets after (minutes)')}
            />
          </div>
        </fieldset>
      </FoldedFields>
    </>
  )
}

function ChannelDisableFields() {
  const { t } = useTranslation()
  const form = useFormContext<RouteSettingsFormValues>()
  const enabled = useWatch({
    control: form.control,
    name: 'AutomaticDisableChannelEnabled',
  })
  return (
    <div className='space-y-4 border-t pt-3'>
      <RouteSwitchField
        name='AutomaticDisableChannelEnabled'
        label={t('Auto-disable the whole channel')}
        hint={
          enabled
            ? t(
                'Channels must also enable Auto Ban before automatic disabling can take effect.'
              )
            : t(
                'Disables every model of a channel whose errors match the codes or keywords below.'
              )
        }
      />
      <div className='grid items-start gap-4 sm:grid-cols-2'>
        <RouteTextField
          name='AutomaticDisableStatusCodes'
          label={t('Auto-disable status codes')}
          placeholder={t('e.g. 401, 403, 429, 500-599')}
          hint={t('Accepts comma-separated status codes and inclusive ranges.')}
        />
        <FormField
          control={form.control}
          name='AutomaticDisableKeywords'
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('Failure keywords')}</FormLabel>
              <FormControl>
                <Textarea
                  rows={4}
                  className='max-h-48'
                  placeholder={t('one keyword per line')}
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>
    </div>
  )
}

function ChannelTestFields() {
  const { t } = useTranslation()
  const form = useFormContext<RouteSettingsFormValues>()
  const [scheduled, recover] = useWatch({
    control: form.control,
    name: [
      'monitor_setting.auto_test_channel_enabled',
      'AutomaticEnableChannelEnabled',
    ],
  })
  const modes = TEST_MODES.map((mode) => ({
    value: mode.value,
    label: t(mode.label),
  }))
  return (
    <FoldedFields
      title={t('Scheduled channel tests')}
      names={[
        'monitor_setting.auto_test_channel_minutes',
        'monitor_setting.channel_test_concurrency',
        'ChannelDisableThreshold',
      ]}
    >
      <RouteSwitchField
        name='monitor_setting.auto_test_channel_enabled'
        label={t('Run scheduled tests')}
        hint={t('Run background checks using the selected test mode')}
      />
      <div className='grid items-start gap-4 sm:grid-cols-2'>
        <FormField
          control={form.control}
          name='monitor_setting.channel_test_mode'
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('Channel test mode')}</FormLabel>
              <Select
                items={modes}
                value={field.value}
                onValueChange={field.onChange}
              >
                <FormControl>
                  <SelectTrigger className='w-full'>
                    <SelectValue />
                  </SelectTrigger>
                </FormControl>
                <SelectContent alignItemWithTrigger={false}>
                  {modes.map((mode) => (
                    <SelectItem key={mode.value} value={mode.value}>
                      {mode.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormDescription>
                {t(
                  TEST_MODES.find((mode) => mode.value === field.value)?.hint ??
                    TEST_MODES[0].hint
                )}
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <RouteNumberField
          name='monitor_setting.auto_test_channel_minutes'
          min={1}
          label={t('Test interval (minutes)')}
        />
        <RouteNumberField
          name='monitor_setting.channel_test_concurrency'
          min={1}
          max={MAX_CHANNEL_TEST_CONCURRENCY}
          label={t('Channel test concurrency')}
          hint={t('Maximum number of channels tested at the same time (1-32)')}
        />
        <RouteTextField
          name='ChannelDisableThreshold'
          type='number'
          label={t('Health check timeout threshold (seconds)')}
          hint={t(
            'Scheduled or bulk health checks can disable a channel when this duration is exceeded, if both global and channel auto-disable are enabled.'
          )}
        />
      </div>
      <RouteSwitchField
        name='AutomaticEnableChannelEnabled'
        label={t('Re-enable on success')}
        hint={
          recover && !scheduled
            ? t(
                'Scheduled recovery is off. Bulk channel tests can still re-enable automatically disabled channels.'
              )
            : t(
                'Successful scheduled or bulk checks can restore automatically disabled channels. Manually disabled channels stay disabled.'
              )
        }
      />
    </FoldedFields>
  )
}
