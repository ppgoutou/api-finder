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
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { ChannelAffinitySection } from '@/features/system-settings/general/channel-affinity'

import { SESSION_MODES } from '../../lib/route-modes'
import type { RouteSettingsFormValues } from '../../lib/route-settings-form'
import {
  FoldedFields,
  RouteNumberField,
  RouteSwitchField,
} from './route-settings-fields'

/** Session affinity: the shared behavior, its rules and the cache limits. */
export function SessionSettings() {
  const { t } = useTranslation()
  const form = useFormContext<RouteSettingsFormValues>()
  const [enabled, sessionMode] = useWatch({
    control: form.control,
    name: [
      'channel_affinity_setting.enabled',
      'channel_affinity_setting.session_mode',
    ],
  })
  return (
    <div className='space-y-5'>
      <RouteSwitchField
        name='channel_affinity_setting.enabled'
        label={t('Enable session affinity')}
        hint={t('When off, no model keeps its sessions.')}
      />
      <FormField
        control={form.control}
        name='channel_affinity_setting.session_mode'
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t('Default behavior')}</FormLabel>
            <FormControl>
              <RadioGroup
                aria-label={t('Session behavior')}
                value={field.value || 'prefer'}
                onValueChange={field.onChange}
                className='gap-3 md:grid-cols-3'
              >
                {SESSION_MODES.map((mode) => (
                  <Label
                    key={mode.value}
                    htmlFor={`session-${mode.value}`}
                    className='hover:bg-muted/30 has-data-checked:border-primary has-data-checked:bg-primary/5 flex cursor-pointer items-start gap-3 rounded-xl border p-3'
                  >
                    <RadioGroupItem
                      id={`session-${mode.value}`}
                      aria-labelledby={`session-${mode.value}-label`}
                      aria-describedby={`session-${mode.value}-hint`}
                      value={mode.value}
                      onClick={() => field.onChange(mode.value)}
                    />
                    <span className='min-w-0 space-y-1'>
                      <span
                        id={`session-${mode.value}-label`}
                        className='block'
                      >
                        {t(mode.label)}
                      </span>
                      <span
                        id={`session-${mode.value}-hint`}
                        className='text-muted-foreground block text-xs font-normal'
                      >
                        {t(mode.shortHint)}
                      </span>
                    </span>
                  </Label>
                ))}
              </RadioGroup>
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <RouteSwitchField
        name='channel_affinity_setting.switch_on_success'
        disabled={!enabled}
        label={t('Update the session binding after a successful switch')}
        hint={t('Later requests follow the new channel.')}
      />
      <RouteSwitchField
        name='channel_affinity_setting.keep_on_channel_disabled'
        disabled={!enabled}
        label={t('Keep the session binding when the channel is unavailable')}
        hint={t('Otherwise the binding is removed.')}
      />
      <FormField
        control={form.control}
        name='channel_affinity_setting.rules'
        render={({ field }) => (
          <FormItem>
            <ChannelAffinitySection
              rulesJson={field.value}
              onRulesChange={field.onChange}
              enabled={enabled}
              globalSessionMode={sessionMode}
            />
            <FormMessage />
          </FormItem>
        )}
      />
      <FoldedFields
        title={t('Affinity cache settings')}
        names={[
          'channel_affinity_setting.max_entries',
          'channel_affinity_setting.default_ttl_seconds',
        ]}
      >
        <div className='grid items-start gap-4 sm:grid-cols-2'>
          <RouteNumberField
            name='channel_affinity_setting.max_entries'
            min={0}
            label={t('Maximum cached sessions')}
          />
          <RouteNumberField
            name='channel_affinity_setting.default_ttl_seconds'
            min={0}
            label={t('Default session lifetime (seconds)')}
          />
        </div>
      </FoldedFields>
    </div>
  )
}
