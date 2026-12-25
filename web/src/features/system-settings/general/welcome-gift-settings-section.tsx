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

/** The most video cards one prize may hand out, as the server bounds it. */
const MAX_PRIZE_CARDS = 10000
const MAX_VALID_DAYS = 3650

const PRIZE_KINDS = ['vip', 'credit', 'cards'] as const
type PrizeKind = (typeof PRIZE_KINDS)[number]

/** What the amount of each kind of prize counts; also its i18n key. */
const PRIZE_KIND_LABELS: Record<PrizeKind, string> = {
  vip: 'VIP days',
  credit: 'Test credit (yuan)',
  cards: 'Video cards (count)',
}

const prizeSchema = z
  .object({
    kind: z.enum(PRIZE_KINDS),
    // VIP days for a VIP prize, yuan of test credit for a credit prize,
    // video cards for a cards prize.
    amount: z.coerce.number().positive(),
    // Chance out of 100; whatever the prizes leave wins nothing.
    percent: z.coerce.number().min(0).max(100),
  })
  .refine((prize) => prize.kind !== 'vip' || Number.isInteger(prize.amount), {
    message: 'VIP days must be a whole number',
    path: ['amount'],
  })
  .refine(
    (prize) =>
      prize.kind !== 'cards' ||
      (Number.isInteger(prize.amount) && prize.amount <= MAX_PRIZE_CARDS),
    {
      message: 'Enter a whole number of video cards, 10,000 at most',
      path: ['amount'],
    }
  )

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
    cardDailyLimit: z.coerce.number().int().min(0),
    // How long a credit prize and a cards prize last from the draw.
    creditValidDays: z.coerce.number().int().min(1).max(MAX_VALID_DAYS),
    cardValidDays: z.coerce.number().int().min(1).max(MAX_VALID_DAYS),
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
  cards?: number
  percent?: number
  // Prizes saved before chances were percentages.
  weight?: number
}

/** Reads the saved prizes JSON into form rows; bad JSON gives no rows. */
function parseWelcomeGiftPrizes(json: string): Prize[] {
  try {
    const parsed: unknown = JSON.parse(json || '[]')
    if (!Array.isArray(parsed)) return []
    return (parsed as SavedPrize[]).map((prize) => {
      const kind = PRIZE_KINDS.find((known) => known === prize.kind) ?? 'vip'
      const amounts: Record<PrizeKind, number | undefined> = {
        vip: prize.vip_days,
        credit: prize.credit_cny,
        cards: prize.cards,
      }
      return {
        kind,
        amount: Number(amounts[kind]) || 0,
        percent: Number(prize.percent) || Number(prize.weight) || 0,
      }
    })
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
      cards: prize.kind === 'cards' ? prize.amount : 0,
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
    cardDailyLimit: number
    creditValidDays: number
    cardValidDays: number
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
    cardDailyLimit: Number(props.defaultValues.cardDailyLimit) || 0,
    creditValidDays: Number(props.defaultValues.creditValidDays) || 7,
    cardValidDays: Number(props.defaultValues.cardValidDays) || 30,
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
      ['cardDailyLimit', 'welcome_gift_setting.card_daily_limit'],
      ['creditValidDays', 'welcome_gift_setting.credit_valid_days'],
      ['cardValidDays', 'welcome_gift_setting.card_valid_days'],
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
                      'New accounts open a gift box once and win VIP days, test credit or video cards at the chances below.'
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
                              items={PRIZE_KINDS.map((kind) => ({
                                value: kind,
                                label: t(PRIZE_KIND_LABELS[kind]),
                              }))}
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
                                {PRIZE_KINDS.map((kind) => (
                                  <SelectItem key={kind} value={kind}>
                                    {t(PRIZE_KIND_LABELS[kind])}
                                  </SelectItem>
                                ))}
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
                                aria-label={t(
                                  PRIZE_KIND_LABELS[prize?.kind ?? 'vip']
                                )}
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
                {watchedPrizes.some((prize) => prize.kind === 'cards') ? (
                  <p className='text-muted-foreground text-sm'>
                    {t(
                      'Video cards are drawn only by accounts that can pay with video cards, and they pay for videos made on the site only.'
                    )}
                  </p>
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
                    {t('Who can win test credit or video cards')}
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
                        {t('Email domains that can win credit or video cards')}
                      </FormLabel>
                      <FormControl>
                        <Textarea rows={3} {...field} />
                      </FormControl>
                      <FormDescription>
                        {t(
                          'Comma-separated. Accounts on other domains still open the box but only draw VIP days, which cost nothing. Accounts signed up with Google or another OAuth login can win them on any domain. Leave empty to allow every domain.'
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
                          {t(
                            'One credit or cards prize per IP address in (days)'
                          )}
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
                  <FormField
                    control={form.control}
                    name='cardDailyLimit'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          {t('Video cards handed out in 24 hours, at most')}
                        </FormLabel>
                        <FormControl>
                          <Input type='number' min={0} step={1} {...field} />
                        </FormControl>
                        <FormDescription>
                          {t(
                            'A prize that would go past the limit is not drawn. 0 means no limit'
                          )}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              </div>

              <div className='space-y-4 border-t pt-6'>
                <div>
                  <p className='text-sm font-medium'>
                    {t('How long the prizes last')}
                  </p>
                  <p className='text-muted-foreground text-sm'>
                    {t(
                      'Counted from the draw. A change applies to prizes drawn from then on.'
                    )}
                  </p>
                </div>
                <div className='grid gap-6 sm:grid-cols-2'>
                  <FormField
                    control={form.control}
                    name='creditValidDays'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Test credit lasts (days)')}</FormLabel>
                        <FormControl>
                          <Input
                            type='number'
                            min={1}
                            max={MAX_VALID_DAYS}
                            step={1}
                            {...field}
                          />
                        </FormControl>
                        <FormDescription>
                          {t(
                            'What is left of the credit after that is taken back.'
                          )}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name='cardValidDays'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Video cards last (days)')}</FormLabel>
                        <FormControl>
                          <Input
                            type='number'
                            min={1}
                            max={MAX_VALID_DAYS}
                            step={1}
                            {...field}
                          />
                        </FormControl>
                        <FormDescription>
                          {t('Unused cards expire after that.')}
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
