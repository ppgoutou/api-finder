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
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { DateTimePicker } from '@/components/datetime-picker'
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
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { formatQuotaWithCurrency, getCurrencyLabel } from '@/lib/currency'
import {
  formatQuota,
  getEditableQuotaStep,
  parseQuotaFromDollars,
} from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { addTimeToDate } from '@/lib/time'

import { createRedemption } from '../api'
import { REDEMPTION_VALIDATION } from '../constants'
import {
  getRedemptionAmountPresets,
  getRedemptionFormSchema,
  type RedemptionFormValues,
  transformFormDataToPayload,
} from '../lib'
import {
  RedemptionsCreatedDialog,
  type CreatedRedemptions,
} from './redemptions-created-dialog'
import { useRedemptions } from './redemptions-provider'

const CUSTOM = 'custom'
const CHOICE_CLASS_NAME =
  'aria-pressed:border-primary aria-pressed:bg-primary/5 aria-pressed:text-primary'

const VALIDITY = {
  day: { labelKey: '1 Day', months: 0, days: 1 },
  week: { labelKey: '1 week', months: 0, days: 7 },
  month: { labelKey: '1 month', months: 1, days: 0 },
  never: { labelKey: 'Never expires', months: 0, days: 0 },
  custom: { labelKey: 'Custom', months: 0, days: 0 },
} as const
type Validity = keyof typeof VALIDITY

type Choice = { value: string; label: string }

/** One of a few common values; the pressed one cannot be switched off. */
function Choices(props: {
  label: string
  value: string
  options: Choice[]
  onChange: (value: string) => void
}) {
  return (
    <ToggleGroup
      value={[props.value]}
      onValueChange={(values) => {
        const next = values.find((value) => value !== props.value)
        if (next) props.onChange(next)
      }}
      aria-label={props.label}
      variant='outline'
      spacing={2}
      className='flex-wrap'
    >
      {props.options.map((option) => (
        <ToggleGroupItem
          key={option.value}
          value={option.value}
          className={CHOICE_CLASS_NAME}
        >
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

type RedemptionCreateDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function RedemptionCreateDialog(props: RedemptionCreateDialogProps) {
  const [created, setCreated] = useState<CreatedRedemptions | null>(null)
  return (
    <>
      {props.open && (
        <CreateDialog
          onClose={() => props.onOpenChange(false)}
          onCreated={setCreated}
        />
      )}
      {created && (
        <RedemptionsCreatedDialog
          data={created}
          onClose={() => setCreated(null)}
        />
      )}
    </>
  )
}

function CreateDialog(props: {
  onClose: () => void
  onCreated: (created: CreatedRedemptions) => void
}) {
  const { t } = useTranslation()
  const { triggerRefresh } = useRedemptions()
  const presets = getRedemptionAmountPresets()
  const [amountChoice, setAmountChoice] = useState(
    presets.length > 0 ? String(presets[1]) : CUSTOM
  )
  const [validity, setValidity] = useState<Validity>('month')
  const form = useForm<RedemptionFormValues>({
    resolver: zodResolver(getRedemptionFormSchema(t, false)),
    defaultValues: {
      name: '',
      quota_dollars: presets[1] ?? 0,
      count: 1,
      expired_time: undefined,
    },
  })
  const submitting = form.formState.isSubmitting

  const count = form.watch('count') || 0
  const quota = parseQuotaFromDollars(form.watch('quota_dollars'))
  const money = (units: number) =>
    formatQuotaWithCurrency(units, { abbreviate: false })

  const submit = form.handleSubmit(async (values) => {
    const term = VALIDITY[validity]
    const payload = transformFormDataToPayload({
      ...values,
      // Unnamed codes are listed under their amount.
      name: values.name.trim() || formatQuota(quota),
      expired_time:
        validity === 'custom'
          ? values.expired_time
          : addTimeToDate(term.months, term.days, 0),
    })
    try {
      const result = await createRedemption(payload)
      if (!result.success) {
        handleServerError(result)
        return
      }
      props.onCreated({
        keys: result.data ?? [],
        amount: money(payload.quota),
        expiredTime: payload.expired_time,
      })
      props.onClose()
      triggerRefresh()
    } catch (error) {
      handleServerError(error)
    }
  })

  const handleSubmit = (event: React.FormEvent) => {
    if (validity === 'custom' && !form.getValues('expired_time')) {
      event.preventDefault()
      form.setError('expired_time', { message: t('Choose a date') })
      return
    }
    void submit(event)
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !submitting) props.onClose()
      }}
      title={t('Create Redemption Code')}
      contentClassName='sm:max-w-lg'
      footerClassName='sm:items-center sm:justify-between'
      footer={
        <>
          <span className='text-sm' aria-live='polite'>
            {t('Codes: {{total}}, worth {{amount}} in all', {
              total: count,
              amount: money(quota * count),
            })}
          </span>
          <div className='flex justify-end gap-2'>
            <Button
              variant='outline'
              disabled={submitting}
              onClick={props.onClose}
            >
              {t('Cancel')}
            </Button>
            <Button
              form='redemption-create-form'
              type='submit'
              disabled={submitting}
            >
              {submitting ? t('Creating...') : t('Create')}
            </Button>
          </div>
        </>
      }
    >
      <Form {...form}>
        <form
          id='redemption-create-form'
          onSubmit={handleSubmit}
          className='space-y-5'
          noValidate
        >
          <FormField
            control={form.control}
            name='quota_dollars'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Amount per code')}</FormLabel>
                {presets.length > 0 && (
                  <Choices
                    label={t('Amount per code')}
                    value={amountChoice}
                    options={[
                      ...presets.map((preset) => ({
                        value: String(preset),
                        label: money(parseQuotaFromDollars(preset)),
                      })),
                      { value: CUSTOM, label: t('Custom') },
                    ]}
                    onChange={(next) => {
                      setAmountChoice(next)
                      if (next !== CUSTOM) {
                        form.setValue('quota_dollars', Number(next), {
                          shouldValidate: true,
                        })
                      }
                    }}
                  />
                )}
                {amountChoice === CUSTOM && (
                  <FormControl>
                    <Input
                      {...field}
                      type='number'
                      min={0}
                      step={getEditableQuotaStep()}
                      aria-label={t('Quota ({{currency}})', {
                        currency: getCurrencyLabel(),
                      })}
                      value={field.value || ''}
                      onChange={(event) =>
                        field.onChange(
                          Number.parseFloat(event.target.value) || 0
                        )
                      }
                    />
                  </FormControl>
                )}
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name='count'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('How many')}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    type='number'
                    min={REDEMPTION_VALIDATION.COUNT_MIN}
                    max={REDEMPTION_VALIDATION.COUNT_MAX}
                    value={field.value || ''}
                    onChange={(event) =>
                      field.onChange(
                        Number.parseInt(event.target.value, 10) || 0
                      )
                    }
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name='expired_time'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Valid for')}</FormLabel>
                <Choices
                  label={t('Valid for')}
                  value={validity}
                  options={Object.entries(VALIDITY).map(([value, term]) => ({
                    value,
                    label: t(term.labelKey),
                  }))}
                  onChange={(next) => {
                    setValidity(next as Validity)
                    form.clearErrors('expired_time')
                  }}
                />
                {validity === 'custom' && (
                  <FormControl>
                    <DateTimePicker
                      value={field.value}
                      onChange={field.onChange}
                    />
                  </FormControl>
                )}
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name='name'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Name')}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    maxLength={REDEMPTION_VALIDATION.NAME_MAX_LENGTH}
                  />
                </FormControl>
                <FormDescription>
                  {t('Only admins see it. Leave it empty to use the amount.')}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        </form>
      </Form>
    </Dialog>
  )
}
