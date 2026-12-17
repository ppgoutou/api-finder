import { zodResolver } from '@hookform/resolvers/zod'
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
import { Add01Icon, Delete02Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useFieldArray, useForm, type Resolver } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'

import { DateTimePicker } from '@/components/datetime-picker'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  SettingsForm,
  SettingsSwitchContent,
  SettingsSwitchItem,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useUpdateOption } from '../hooks/use-update-option'

const prizeSchema = z
  .object({
    kind: z.enum(['vip', 'credit']),
    // VIP days for a VIP prize, yuan of test credit for a credit prize.
    amount: z.coerce.number().positive(),
    // Chance out of 100; whatever the prizes leave wins nothing.
    percent: z.coerce.number().min(0).max(100),
  })
  .refine((prize) => prize.kind !== 'vip' || Number.isInteger(prize.amount), {
    message: 'VIP days must be a whole number',
    path: ['amount'],
  })

const schema = z
  .object({
    enabled: z.boolean(),
    startTime: z.number().int().min(0),
    endTime: z.number().int().min(0),
    prizes: z.array(prizeSchema),
    // Who may win a credit prize; the rest draw VIP days only.
    creditEmailDomains: z.string().trim(),
    creditIPDays: z.coerce.number().int().min(0),
    creditDailyCNY: z.coerce.number().min(0),
  })
  .refine((values) => totalChance(values.prizes) <= 100, {
    message: 'The chances add up to more than 100%',
    path: ['prizes'],
  })

type Values = z.infer<typeof schema>
type Prize = Values['prizes'][number]

type SavedPrize = {
  kind?: string
  vip_days?: number
  credit_cny?: number
  percent?: number
  // Prizes saved before chances were percentages.
  weight?: number
}

/** Reads the saved prizes JSON into form rows; bad JSON gives no rows. */
function parseWelcomeGiftPrizes(json: string): Prize[] {
  try {
    const parsed: unknown = JSON.parse(json || '[]')
    if (!Array.isArray(parsed)) return []
    return (parsed as SavedPrize[]).map((prize) => ({
      kind: prize.kind === 'credit' ? 'credit' : 'vip',
      amount:
        prize.kind === 'credit'
          ? Number(prize.credit_cny) || 0
          : Number(prize.vip_days) || 0,
      percent: Number(prize.percent) || Number(prize.weight) || 0,
    }))
  } catch {
    return []
  }
}

function totalChance(prizes: Array<{ percent: number }>): number {
  // Whole hundredths, so 33.33 + 66.67 is exactly 100.
  const hundredths = prizes.reduce(
    (sum, prize) => sum + Math.round((Number(prize.percent) || 0) * 100),
    0
  )
  return hundredths / 100
}

function serializePrizes(prizes: Prize[]): string {
  return JSON.stringify(
    prizes.map((prize) => ({
      kind: prize.kind,
      vip_days: prize.kind === 'vip' ? prize.amount : 0,
      credit_cny: prize.kind === 'credit' ? prize.amount : 0,
      percent: prize.percent,
    }))
  )
}

export function WelcomeGiftSettingsSection(props: {
  defaultValues: {
    enabled: boolean
    startTime: number
    endTime: number
    prizes: string
    creditEmailDomains: string
    creditIPDays: number
    creditDailyCNY: number
  }
}) {
  const { t, i18n } = useTranslation()
  const updateOption = useUpdateOption()
  const defaultValues: Values = {
    enabled: props.defaultValues.enabled,
    startTime: Number(props.defaultValues.startTime) || 0,
    endTime: Number(props.defaultValues.endTime) || 0,
    prizes: parseWelcomeGiftPrizes(props.defaultValues.prizes),
    creditEmailDomains: props.defaultValues.creditEmailDomains ?? '',
    creditIPDays: Number(props.defaultValues.creditIPDays) || 0,
    creditDailyCNY: Number(props.defaultValues.creditDailyCNY) || 0,
  }
  const form = useForm<Values>({
    resolver: zodResolver(schema) as unknown as Resolver<Values>,
    defaultValues,
  })
  const prizes = useFieldArray({ control: form.control, name: 'prizes' })

  const { isDirty, isSubmitting } = form.formState
  const busy = updateOption.isPending || isSubmitting
  const enabled = form.watch('enabled')
  const watchedPrizes = form.watch('prizes')
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const total = totalChance(watchedPrizes)
  const prizesError =
    form.formState.errors.prizes?.message ??
    form.formState.errors.prizes?.root?.message

  async function onSubmit(values: Values) {
    const updates: Array<[string, string]> = []
    if (values.enabled !== defaultValues.enabled) {
      updates.push(['welcome_gift_setting.enabled', String(values.enabled)])
    }
    if (values.startTime !== defaultValues.startTime) {
      updates.push([
        'welcome_gift_setting.start_time',
        String(values.startTime),
      ])
    }
    if (values.endTime !== defaultValues.endTime) {
      updates.push(['welcome_gift_setting.end_time', String(values.endTime)])
    }
    const prizesJson = serializePrizes(values.prizes)
    if (prizesJson !== serializePrizes(defaultValues.prizes)) {
      updates.push(['welcome_gift_setting.prizes', prizesJson])
    }
    const guardKeys = [
      ['creditEmailDomains', 'welcome_gift_setting.credit_email_domains'],
      ['creditIPDays', 'welcome_gift_setting.credit_ip_days'],
      ['creditDailyCNY', 'welcome_gift_setting.credit_daily_cny'],
    ] as const
    for (const [name, key] of guardKeys) {
      if (values[name] !== defaultValues[name]) {
        updates.push([key, String(values[name])])
      }
    }
    if (updates.length === 0) {
      toast.info(t('No changes to save'))
      return
    }
    for (const [key, value] of updates) {
      await updateOption.mutateAsync({ key, value })
    }
    form.reset(values)
  }

  const renderTime = (name: 'startTime' | 'endTime', label: string) => (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <div className='flex gap-2'>
            <DateTimePicker
              value={field.value ? new Date(field.value * 1000) : undefined}
              onChange={(date) =>
                field.onChange(date ? Math.floor(date.getTime() / 1000) : 0)
              }
              placeholder={name === 'endTime' ? t('No end time') : undefined}
            />
            {field.value ? (
              <Button
                type='button'
                variant='outline'
                onClick={() => field.onChange(0)}
              >
                {t('Clear')}
              </Button>
            ) : null}
          </div>
          <FormDescription>
            {name === 'startTime'
              ? t(
                  'Accounts registered from this time on get one draw. With no start time nobody gets one.'
                )
              : t('No draws after this time. Leave empty for no end.')}
          </FormDescription>
        </FormItem>
      )}
    />
  )

  return (
    <SettingsSection title={t('Welcome gift')}>
      <Form {...form}>
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)} autoComplete='off'>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            isSaving={busy}
            isSaveDisabled={!isDirty}
            saveLabel='Save welcome gift settings'
          />
          <FormField
            control={form.control}
            name='enabled'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>{t('Welcome gift box')}</FormLabel>
                  <FormDescription>
                    {t(
                      'New accounts open a gift box once and win VIP days or test credit at the chances below.'
                    )}
                  </FormDescription>
                </SettingsSwitchContent>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={(next) => {
                      field.onChange(next)
                      // Turning the gift on starts it now, so existing
                      // accounts do not all get a draw.
                      if (next && !form.getValues('startTime')) {
                        form.setValue(
                          'startTime',
                          Math.floor(Date.now() / 1000),
                          {
                            shouldDirty: true,
                          }
                        )
                      }
                    }}
                    disabled={busy}
                  />
                </FormControl>
              </SettingsSwitchItem>
            )}
          />

          {enabled && (
            <>
              <div className='grid gap-6 sm:grid-cols-2'>
                {renderTime('startTime', t('Registered from'))}
                {renderTime('endTime', t('Draws end'))}
              </div>

              <div className='space-y-3'>
                <div>
                  <p className='text-sm font-medium'>{t('Prizes')}</p>
                  <p className='text-muted-foreground text-sm'>
                    {t(
                      "Enter each prize's chance in %. Whatever is left up to 100% wins nothing. For users who are already VIP, the VIP prizes also count as no prize."
                    )}
                  </p>
                </div>
                {prizes.fields.map((row, index) => {
                  const prize = watchedPrizes[index]
                  return (
                    <div
                      key={row.id}
                      className='grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_1.5rem_auto] items-start gap-2'
                    >
                      <FormField
                        control={form.control}
                        name={`prizes.${index}.kind`}
                        render={({ field }) => (
                          <FormItem>
                            <Select
                              items={[
                                { value: 'vip', label: t('VIP days') },
                                {
                                  value: 'credit',
                                  label: t('Test credit (yuan)'),
                                },
                              ]}
                              value={field.value}
                              onValueChange={field.onChange}
                            >
                              <FormControl>
                                <SelectTrigger
                                  className='w-full'
                                  aria-label={t('Prize type')}
                                >
                                  <SelectValue />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value='vip'>
                                  {t('VIP days')}
                                </SelectItem>
                                <SelectItem value='credit'>
                                  {t('Test credit (yuan)')}
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name={`prizes.${index}.amount`}
                        render={({ field }) => (
                          <FormItem>
                            <FormControl>
                              <Input
                                type='number'
                                min={0}
                                step='any'
                                aria-label={
                                  prize?.kind === 'credit'
                                    ? t('Test credit (yuan)')
                                    : t('VIP days')
                                }
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name={`prizes.${index}.percent`}
                        render={({ field }) => (
                          <FormItem>
                            <FormControl>
                              <Input
                                type='number'
                                min={0}
                                max={100}
                                step='any'
                                aria-label={t('Chance (%)')}
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <span className='text-muted-foreground flex h-8 items-center justify-end text-sm tabular-nums'>
                        %
                      </span>
                      <Button
                        type='button'
                        variant='ghost'
                        size='icon'
                        aria-label={t('Remove prize')}
                        onClick={() => prizes.remove(index)}
                      >
                        <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} />
                      </Button>
                    </div>
                  )
                })}
                <p
                  className={cn(
                    'text-sm',
                    total > 100 ? 'text-destructive' : 'text-muted-foreground'
                  )}
                >
                  {t(
                    'Prizes add up to {{total}}%, so {{rest}}% of draws win nothing.',
                    {
                      total: formatNumber(total, locale),
                      rest: formatNumber(Math.max(100 - total, 0), locale),
                    }
                  )}
                </p>
                {prizesError ? (
                  <p className='text-destructive text-sm'>{t(prizesError)}</p>
                ) : null}
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  onClick={() =>
                    prizes.append({ kind: 'vip', amount: 1, percent: 0 })
                  }
                >
                  <HugeiconsIcon icon={Add01Icon} strokeWidth={2} />
                  {t('Add prize')}
                </Button>
              </div>

              <div className='space-y-4 border-t pt-6'>
                <div>
                  <p className='text-sm font-medium'>
                    {t('Who can win test credit')}
                  </p>
                  <p className='text-muted-foreground text-sm'>
                    {t(
                      'Accounts that miss a rule below still open the box, but only draw VIP days.'
                    )}
                  </p>
                </div>
                <FormField
                  control={form.control}
                  name='creditEmailDomains'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        {t('Email domains that can win credit')}
                      </FormLabel>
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
                        <FormDescription>
                          {t('0 means no limit')}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              </div>
            </>
          )}
        </SettingsForm>
      </Form>
    </SettingsSection>
  )
}
