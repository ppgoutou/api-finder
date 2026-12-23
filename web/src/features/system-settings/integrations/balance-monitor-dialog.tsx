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
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { ComboboxInput } from '@/components/ui/combobox-input'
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

import { safeNumberFieldProps } from '../utils/numeric-field'
import type { BalanceAlertMonitor } from './balance-alert-api'
import { createBalanceMonitorSchema } from './balance-monitor-schema'

const FORM_ID = 'balance-monitor-form'

const NEW_MONITOR: BalanceAlertMonitor = {
  channel_id: 0,
  path: '/balance',
  field: 'balance',
  threshold: 100,
  divisor: 1,
  unit: 'CNY',
  pause_below: 0,
}

type BalanceMonitorDialogProps = {
  /** The monitor to edit; undefined adds a new one. */
  monitor?: BalanceAlertMonitor
  channels: { id: number; name: string }[]
  onClose: () => void
  onSubmit: (monitor: BalanceAlertMonitor) => void
}

/** Adds or edits one watched channel; the page saves it with the rest. */
export function BalanceMonitorDialog(props: BalanceMonitorDialogProps) {
  const { t } = useTranslation()
  const form = useForm<BalanceAlertMonitor>({
    resolver: zodResolver(createBalanceMonitorSchema(t)),
    defaultValues: props.monitor ?? NEW_MONITOR,
  })

  const textField = (
    name: 'path' | 'field' | 'unit',
    label: string,
    description?: string
  ) => (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <FormControl>
            <Input {...field} />
          </FormControl>
          {description && <FormDescription>{description}</FormDescription>}
          <FormMessage />
        </FormItem>
      )}
    />
  )

  const numberField = (
    name: 'threshold' | 'pause_below' | 'divisor',
    label: string,
    description: string
  ) => (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <FormControl>
            <Input
              type='number'
              min={0}
              step='any'
              {...safeNumberFieldProps(field)}
            />
          </FormControl>
          <FormDescription>{description}</FormDescription>
          <FormMessage />
        </FormItem>
      )}
    />
  )

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) props.onClose()
      }}
      title={props.monitor ? t('Edit balance alert') : t('Add channel')}
      contentClassName='sm:max-w-xl'
      footer={
        <>
          <Button type='button' variant='outline' onClick={props.onClose}>
            {t('Cancel')}
          </Button>
          <Button type='submit' form={FORM_ID}>
            {t('Done')}
          </Button>
        </>
      }
    >
      <Form {...form}>
        <form
          id={FORM_ID}
          autoComplete='off'
          className='grid items-start gap-4 sm:grid-cols-2'
          onSubmit={form.handleSubmit(props.onSubmit)}
        >
          <FormField
            control={form.control}
            name='channel_id'
            render={({ field }) => (
              <FormItem className='sm:col-span-2'>
                <FormLabel>{t('Channel')}</FormLabel>
                <FormControl>
                  <ComboboxInput
                    options={props.channels.map((channel) => ({
                      value: String(channel.id),
                      label: `${channel.name} (${channel.id})`,
                    }))}
                    value={field.value > 0 ? String(field.value) : ''}
                    onValueChange={(value) => field.onChange(Number(value) || 0)}
                    placeholder={t('Choose a channel or type its ID')}
                    emptyText={t('No results found.')}
                    allowCustomValue
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          {numberField(
            'threshold',
            t('Alert below'),
            t('Send an alert when the balance is under this amount.')
          )}
          {numberField(
            'pause_below',
            t('Pause line below'),
            t(
              'Requests use another line until the next top-up; a model with no other line still uses this one. 0 never pauses.'
            )
          )}
          <div className='space-y-1 border-t pt-4 sm:col-span-2'>
            <h3 className='text-sm font-medium'>
              {t('How the balance is read')}
            </h3>
            <p className='text-muted-foreground text-xs'>
              {t(
                'The channel address plus this path is opened with the channel key, and the balance is taken from the field.'
              )}
            </p>
          </div>
          {textField('path', t('Balance path'))}
          {textField(
            'field',
            t('Balance field'),
            t('Such as balance or data.balance')
          )}
          {numberField(
            'divisor',
            t('Divide by'),
            t('Such as 10 when upstream counts 10 credits per yuan.')
          )}
          {textField('unit', t('Unit'), t('Such as CNY or USD'))}
        </form>
      </Form>
    </Dialog>
  )
}
