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
import { useQuery } from '@tanstack/react-query'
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

import { createRedemption, getRedemptionCardPacks } from '../api'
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
  const [kind, setKind] = useState<'balance' | 'cards'>('balance')
  const [packCards, setPackCards] = useState(0)
  const packsQuery = useQuery({
    queryKey: ['redemption-card-packs'],
    queryFn: async () => (await getRedemptionCardPacks()).data ?? [],
    // Codes for balance can be made without the packs.
    meta: { errorToast: false },
  })
  const packs = packsQuery.data ?? []
  const pack =
    kind === 'cards'
      ? (packs.find((item) => item.cards === packCards) ?? packs[0])
      : undefined
  const form = useForm<RedemptionFormValues>({
    resolver: zodResolver(getRedemptionFormSchema(t, false, !pack)),
    defaultValues: {
      name: '',
      quota_dollars: presets[1] ?? 0,
      count: 1,
      expired_time: undefined,
    },
  })
  const submitting = form.formState.isSubmitting

  const count = form.watch('count') || 0
  const amountQuota = parseQuotaFromDollars(form.watch('quota_dollars'))
  const quota = pack ? pack.quota : amountQuota
  const money = (units: number) =>
    formatQuotaWithCurrency(units, { abbreviate: false })

  const submit = form.handleSubmit(async (values) => {
    const term = VALIDITY[validity]
    const cardsText = pack && t('{{count}} video cards', { count: pack.cards })
    const payload = {
      ...transformFormDataToPayload({
        ...values,
        // Unnamed codes are listed under what they bring.
        name:
          values.name.trim() ||
          (cardsText ?? formatQuota(quota)).slice(
            0,
            REDEMPTION_VALIDATION.NAME_MAX_LENGTH
          ),
        expired_time:
          validity === 'custom'
            ? values.expired_time
            : addTimeToDate(term.months, term.days, 0),
      }),
      ...(pack && { quota: pack.quota, video_cards: pack.cards }),
    }
    try {
      const result = await createRedemption(payload)
      if (!result.success) {
        handleServerError(result)
        return
      }
      props.onCreated({
        keys: result.data ?? [],
        amount: cardsText ?? money(payload.quota),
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
          {packs.length > 0 && (
            <div className='grid gap-2'>
              <p className='text-sm font-medium'>{t('What the code brings')}</p>
              <Choices
                label={t('What the code brings')}
                value={kind}
                options={[
                  { value: 'balance', label: t('Balance') },
                  { value: 'cards', label: t('Video cards') },
                ]}
                onChange={(next) => {
                  setKind(next as typeof kind)
                  form.clearErrors('quota_dollars')
                }}
              />
            </div>
          )}
          {pack && (
            <div className='grid gap-2'>
              <p className='text-sm font-medium'>{t('Pack')}</p>
              <Choices
                label={t('Pack')}
                value={String(pack.cards)}
                options={packs.map((item) => ({
                  value: String(item.cards),
                  label: `${t('{{count}} cards', { count: item.cards })} · ${money(item.quota)}`,
                }))}
                onChange={(next) => setPackCards(Number(next))}
              />
              <p className='text-muted-foreground text-sm'>
                {t(
                  'While video cards are in internal testing, only testers can redeem these codes.'
                )}
              </p>
            </div>
          )}
          {!pack && (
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
          )}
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
                  {pack
                    ? t(
                        'Only admins see it. Leave it empty to use the number of cards.'
                      )
                    : t(
                        'Only admins see it. Leave it empty to use the amount.'
                      )}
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
