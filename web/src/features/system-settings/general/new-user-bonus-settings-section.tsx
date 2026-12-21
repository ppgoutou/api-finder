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
import { useForm, type Resolver } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'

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
  SettingsSwitchContent,
  SettingsSwitchItem,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useUpdateOption } from '../hooks/use-update-option'

const schema = z.object({
  enabled: z.boolean(),
  windowHours: z.coerce.number().int().min(1),
  percent: z.coerce.number().min(0).max(100),
  maxBonusUSD: z.coerce.number().min(0),
  exclusiveWithAffRebate: z.boolean(),
})

type Values = z.infer<typeof schema>

const OPTION_KEYS: Record<keyof Values, string> = {
  enabled: 'new_user_topup_bonus_setting.enabled',
  windowHours: 'new_user_topup_bonus_setting.window_hours',
  percent: 'new_user_topup_bonus_setting.percent',
  maxBonusUSD: 'new_user_topup_bonus_setting.max_bonus_usd',
  exclusiveWithAffRebate:
    'new_user_topup_bonus_setting.exclusive_with_aff_rebate',
}

/** Extra credit on a new user's first top-up made soon after signing up. */
export function NewUserBonusSettingsSection(props: { defaultValues: Values }) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()
  const form = useForm<Values>({
    resolver: zodResolver(schema) as unknown as Resolver<Values>,
    defaultValues: props.defaultValues,
  })
  const { isDirty, isSubmitting } = form.formState
  const enabled = form.watch('enabled')
  const busy = updateOption.isPending || isSubmitting

  async function onSubmit(values: Values) {
    const changed = (Object.keys(OPTION_KEYS) as Array<keyof Values>).filter(
      (name) => values[name] !== props.defaultValues[name]
    )
    if (changed.length === 0) {
      toast.info(t('No changes to save'))
      return
    }
    for (const name of changed) {
      await updateOption.mutateAsync({
        key: OPTION_KEYS[name],
        value: String(values[name]),
      })
    }
    form.reset(values)
  }

  return (
    <SettingsSection title={t('New-user top-up bonus')}>
      <Form {...form}>
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)} autoComplete='off'>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            isSaving={busy}
            isSaveDisabled={!isDirty}
            saveLabel='Save new-user bonus settings'
          />
          <FormField
            control={form.control}
            name='enabled'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>{t('Enable the new-user top-up bonus')}</FormLabel>
                  <FormDescription>
                    {t(
                      "A user's first paid top-up, ordered within the hours below after signing up, gets extra credit. Redemption codes do not count. A refund or dispute takes the bonus back."
                    )}
                  </FormDescription>
                </SettingsSwitchContent>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                    disabled={busy}
                  />
                </FormControl>
              </SettingsSwitchItem>
            )}
          />
          {enabled && (
            <div className='grid gap-6 sm:grid-cols-3'>
              <FormField
                control={form.control}
                name='windowHours'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Hours after sign-up')}</FormLabel>
                    <FormControl>
                      <Input type='number' min={1} step={1} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name='percent'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Bonus (%)')}</FormLabel>
                    <FormControl>
                      <Input type='number' min={0} max={100} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name='maxBonusUSD'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Largest bonus (USD)')}</FormLabel>
                    <FormControl>
                      <Input type='number' min={0} step='0.01' {...field} />
                    </FormControl>
                    <FormDescription>{t('0 means no limit')}</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          )}
          {enabled && (
            <FormField
              control={form.control}
              name='exclusiveWithAffRebate'
              render={({ field }) => (
                <SettingsSwitchItem>
                  <SettingsSwitchContent>
                    <FormLabel>
                      {t('Bonus or invite rebate, not both')}
                    </FormLabel>
                    <FormDescription>
                      {t(
                        'When on, the top-up that gets the new-user bonus earns the inviter no rebate. Later top-ups earn the rebate as usual. When off, both are given.'
                      )}
                    </FormDescription>
                  </SettingsSwitchContent>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                      disabled={busy}
                    />
                  </FormControl>
                </SettingsSwitchItem>
              )}
            />
          )}
        </SettingsForm>
      </Form>
    </SettingsSection>
  )
}
