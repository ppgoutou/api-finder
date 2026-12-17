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
import { Textarea } from '@/components/ui/textarea'

import { SettingsForm } from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useUpdateOption } from '../hooks/use-update-option'

const schema = z.object({
  creditEmailDomains: z.string().trim(),
  creditIPDays: z.coerce.number().int().min(0),
  creditDailyCNY: z.coerce.number().min(0),
})

type Values = z.infer<typeof schema>

const OPTION_KEYS: Record<keyof Values, string> = {
  creditEmailDomains: 'welcome_gift_setting.credit_email_domains',
  creditIPDays: 'welcome_gift_setting.credit_ip_days',
  creditDailyCNY: 'welcome_gift_setting.credit_daily_cny',
}

/**
 * Who may win the welcome gift's credit prizes. Accounts that miss a rule
 * still open the box, but draw among the VIP prizes only.
 */
export function WelcomeGiftGuardSettingsSection(props: {
  defaultValues: Values
}) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()
  const form = useForm<Values>({
    resolver: zodResolver(schema) as unknown as Resolver<Values>,
    defaultValues: props.defaultValues,
  })
  const { isDirty, isSubmitting } = form.formState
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
    <SettingsSection title={t('Welcome gift: who can win credit')}>
      <Form {...form}>
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)} autoComplete='off'>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            isSaving={busy}
            isSaveDisabled={!isDirty}
            saveLabel='Save welcome gift credit rules'
          />
          <FormField
            control={form.control}
            name='creditEmailDomains'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Email domains that can win credit')}</FormLabel>
                <FormControl>
                  <Textarea rows={3} {...field} />
                </FormControl>
                <FormDescription>
                  {t(
                    'Comma-separated. Accounts on other domains still open the box but only draw VIP days, which cost nothing. Accounts signed up with Google or another OAuth login can win credit on any domain. Leave empty to allow every domain.'
                  )}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
          <div className='grid gap-6 sm:grid-cols-2'>
            <FormField
              control={form.control}
              name='creditIPDays'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    {t('One credit prize per IP address in (days)')}
                  </FormLabel>
                  <FormControl>
                    <Input type='number' min={0} step={1} {...field} />
                  </FormControl>
                  <FormDescription>
                    {t('0 turns this check off')}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name='creditDailyCNY'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    {t('Credit handed out in 24 hours, at most (CNY)')}
                  </FormLabel>
                  <FormControl>
                    <Input type='number' min={0} step='0.01' {...field} />
                  </FormControl>
                  <FormDescription>{t('0 means no limit')}</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        </SettingsForm>
      </Form>
    </SettingsSection>
  )
}
