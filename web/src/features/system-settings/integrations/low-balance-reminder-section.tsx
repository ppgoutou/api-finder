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
import { useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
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
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group'
import { getCurrencyDisplay } from '@/lib/currency'
import {
  getEditableQuotaStep,
  parseQuotaFromDollars,
  quotaUnitsToEditableAmount,
} from '@/lib/format'

import { SettingsForm } from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useResetForm } from '../hooks/use-reset-form'
import { useUpdateOption } from '../hooks/use-update-option'

type LowBalanceReminderFormValues = { amount: string }

/** When users are emailed that their balance is low, in the site's currency. */
export function LowBalanceReminderSection(props: {
  /** The saved amount in quota units, as the option stores it. */
  savedQuota: string
}) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()
  const { meta } = getCurrencyDisplay()
  const defaults = useMemo(
    () => ({
      amount: String(quotaUnitsToEditableAmount(Number(props.savedQuota) || 0)),
    }),
    [props.savedQuota]
  )
  const form = useForm<LowBalanceReminderFormValues>({
    resolver: zodResolver(
      z.object({
        amount: z
          .string()
          .refine(
            (value) => value.trim() !== '' && Number(value) >= 0,
            t('Enter an amount of 0 or more')
          ),
      })
    ),
    defaultValues: defaults,
  })
  useResetForm(form, defaults)

  const onSubmit = async (values: LowBalanceReminderFormValues) => {
    if (Number(values.amount) === Number(defaults.amount)) {
      toast.info(t('No changes to save'))
      return
    }
    await updateOption.mutateAsync({
      key: 'QuotaRemindThreshold',
      value: String(parseQuotaFromDollars(Number(values.amount))),
    })
  }

  return (
    <SettingsSection title={t('Low balance reminder')}>
      <Form {...form}>
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)}>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            isSaving={updateOption.isPending}
          />
          <FormField
            control={form.control}
            name='amount'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Remind below')}</FormLabel>
                <InputGroup className='max-w-60'>
                  {meta.kind !== 'tokens' && (
                    <InputGroupAddon>{meta.symbol}</InputGroupAddon>
                  )}
                  <FormControl>
                    <InputGroupInput
                      type='number'
                      min={0}
                      step={getEditableQuotaStep()}
                      {...field}
                    />
                  </FormControl>
                </InputGroup>
                <FormDescription>
                  {t(
                    'Users who have topped up get one email when their balance drops below this amount, and another only after topping up past it. The email names no amount. 0 turns it off; users can set their own amount in account settings.'
                  )}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        </SettingsForm>
      </Form>
    </SettingsSection>
  )
}
