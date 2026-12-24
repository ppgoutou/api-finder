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
import type { TFunction } from 'i18next'
import { z } from 'zod'

import { parseHttpStatusCodeRules } from '@/lib/http-status-code-rules'

import type { ModelRouteSettings } from '../types'

export const CHANNEL_TEST_MODES = [
  'scheduled_all',
  'auto_ban_only',
  'passive_recovery',
] as const

export const MAX_CHANNEL_TEST_CONCURRENCY = 32

const count = (min: number, max = Number.MAX_SAFE_INTEGER) =>
  z.number().int().min(min).max(max)

/**
 * The whole routing settings page in one form: the request policy options
 * under their option names, and the route settings under `route`. The retry
 * count is in both; the form keeps it once, as the option.
 */
export function createRouteSettingsSchema(t: TFunction) {
  const statusCodes = z
    .string()
    .refine(
      (value) => parseHttpStatusCodeRules(value).ok,
      t('Invalid status code rules')
    )
  return z.object({
    RetryTimes: count(0, 99),
    AutomaticRetryStatusCodes: statusCodes,
    channel_affinity_setting: z.object({
      enabled: z.boolean(),
      session_mode: z.enum(['', 'off', 'prefer', 'strict']),
      switch_on_success: z.boolean(),
      keep_on_channel_disabled: z.boolean(),
      max_entries: count(0),
      default_ttl_seconds: count(0),
      rules: z.string().superRefine((value, context) => {
        try {
          const rules: unknown = JSON.parse(value)
          if (!Array.isArray(rules)) {
            context.addIssue({
              code: 'custom',
              message: t('Rules JSON must be an array'),
            })
          }
        } catch {
          context.addIssue({
            code: 'custom',
            message: t('Invalid rules JSON format'),
          })
        }
      }),
    }),
    AutomaticDisableChannelEnabled: z.boolean(),
    AutomaticDisableStatusCodes: statusCodes,
    AutomaticDisableKeywords: z.string(),
    ChannelDisableThreshold: z.string().refine((value) => {
      const seconds = Number(value.trim())
      return !Number.isNaN(seconds) && seconds >= 0
    }, t('Enter a non-negative number or leave empty')),
    AutomaticEnableChannelEnabled: z.boolean(),
    monitor_setting: z.object({
      auto_test_channel_enabled: z.boolean(),
      auto_test_channel_minutes: count(1),
      channel_test_concurrency: count(1, MAX_CHANNEL_TEST_CONCURRENCY),
      channel_test_mode: z.enum(CHANNEL_TEST_MODES),
    }),
    route: z
      .object({
        success_window_minutes: count(10, 1440),
        min_margin_percent: count(0, 90),
        margin_alert_per_hour: count(0),
        success_floor_percent: count(0, 100),
        success_floor_min_requests: count(1),
        cost_tolerance_percent: count(0, 100),
        backup_share_percent: count(0, 20),
        max_wait_seconds: count(0, 3600),
        breaker_enabled: z.boolean(),
        breaker_failure_threshold: count(1),
        breaker_min_minutes: count(0),
        breaker_reset_minutes: count(1),
        breaker_min_users: count(0),
        breaker_slow_failure_threshold: count(0),
        breaker_slow_min_users: count(0),
        breaker_slow_min_minutes: count(0),
        breaker_slow_reset_minutes: count(1),
        breaker_pause_minutes: count(1),
        breaker_takedown_hint_hours: count(0),
        breaker_notify_enabled: z.boolean(),
      })
      .refine(
        (route) =>
          route.breaker_slow_failure_threshold === 0 ||
          route.breaker_slow_reset_minutes >= route.breaker_reset_minutes,
        {
          path: ['breaker_slow_reset_minutes'],
          message: t('Cannot be shorter than the count reset above'),
        }
      ),
  })
}

export type RouteSettingsFormValues = z.infer<
  ReturnType<typeof createRouteSettingsSchema>
>

export function routeSettingsFormValues(
  options: Record<string, string>,
  settings: ModelRouteSettings
): RouteSettingsFormValues {
  const { retry_times: _, ...route } = settings
  return {
    RetryTimes: Number(options.RetryTimes),
    AutomaticRetryStatusCodes: options.AutomaticRetryStatusCodes,
    channel_affinity_setting: {
      enabled: options['channel_affinity_setting.enabled'] === 'true',
      session_mode: (options['channel_affinity_setting.session_mode'] ||
        '') as RouteSettingsFormValues['channel_affinity_setting']['session_mode'],
      switch_on_success:
        options['channel_affinity_setting.switch_on_success'] === 'true',
      keep_on_channel_disabled:
        options['channel_affinity_setting.keep_on_channel_disabled'] === 'true',
      max_entries: Number(options['channel_affinity_setting.max_entries']),
      default_ttl_seconds: Number(
        options['channel_affinity_setting.default_ttl_seconds']
      ),
      rules: options['channel_affinity_setting.rules'] || '[]',
    },
    AutomaticDisableChannelEnabled:
      options.AutomaticDisableChannelEnabled === 'true',
    AutomaticDisableStatusCodes: options.AutomaticDisableStatusCodes,
    AutomaticDisableKeywords: options.AutomaticDisableKeywords.replaceAll(
      '\r\n',
      '\n'
    ),
    ChannelDisableThreshold: options.ChannelDisableThreshold,
    AutomaticEnableChannelEnabled:
      options.AutomaticEnableChannelEnabled === 'true',
    monitor_setting: {
      auto_test_channel_enabled:
        options['monitor_setting.auto_test_channel_enabled'] === 'true',
      auto_test_channel_minutes: Number(
        options['monitor_setting.auto_test_channel_minutes']
      ),
      channel_test_concurrency: Number(
        options['monitor_setting.channel_test_concurrency']
      ),
      channel_test_mode: options[
        'monitor_setting.channel_test_mode'
      ] as RouteSettingsFormValues['monitor_setting']['channel_test_mode'],
    },
    route,
  }
}

/** The same option text for values that mean the same. */
function normalizedOption(key: string, value: string): string {
  switch (key) {
    case 'channel_affinity_setting.rules':
      return JSON.stringify(JSON.parse(value || '[]'))
    case 'AutomaticRetryStatusCodes':
    case 'AutomaticDisableStatusCodes':
      return parseHttpStatusCodeRules(value).normalized
    case 'AutomaticDisableKeywords':
      return value.replaceAll('\r\n', '\n')
    case 'ChannelDisableThreshold':
      return value.trim()
    default:
      return value
  }
}

/** The request policy options the form changed, ready to store. */
export function changedPolicyOptions(
  values: RouteSettingsFormValues,
  stored: Record<string, string>
): Record<string, string> {
  const { route: _, ...policy } = values
  const next = Object.entries(policy).flatMap(([key, value]) =>
    typeof value === 'object'
      ? Object.entries(value).map(([field, item]) => [
          `${key}.${field}`,
          String(item),
        ])
      : [[key, String(value)]]
  )
  return Object.fromEntries(
    next
      .filter(
        ([key, value]) =>
          normalizedOption(key, value) !==
          normalizedOption(key, stored[key] ?? '')
      )
      .map(([key, value]) => [
        key,
        // Rules keep the text of the editor, unknown fields included.
        key === 'channel_affinity_setting.rules'
          ? value
          : normalizedOption(key, value),
      ])
  )
}

/** The route settings to store, or undefined when none changed. */
export function changedRouteSettings(
  values: RouteSettingsFormValues,
  stored: ModelRouteSettings
): ModelRouteSettings | undefined {
  const changed = (
    Object.keys(values.route) as (keyof RouteSettingsFormValues['route'])[]
  ).some((key) => values.route[key] !== stored[key])
  return changed
    ? { ...stored, ...values.route, retry_times: values.RetryTimes }
    : undefined
}
