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
import { useState, type ReactNode } from 'react'
import { useFormContext, type FieldPathByValue } from 'react-hook-form'

import { Accordion } from '@/components/ui/accordion'
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { SettingsAccordion } from '@/features/system-settings/components/settings-accordion'
import {
  SettingsSwitchContent,
  SettingsSwitchItem,
} from '@/features/system-settings/components/settings-form-layout'
import { safeNumberFieldProps } from '@/features/system-settings/utils/numeric-field'

import type { RouteSettingsFormValues } from '../../lib/route-settings-form'

type NumberName = FieldPathByValue<RouteSettingsFormValues, number>
type TextName = FieldPathByValue<RouteSettingsFormValues, string>
type SwitchName = FieldPathByValue<RouteSettingsFormValues, boolean>

/** Labels and hints are translated text. */
type FieldTextProps = { label: string; hint?: ReactNode }

export function RouteNumberField(
  props: FieldTextProps & { name: NumberName; min: number; max?: number }
) {
  const form = useFormContext<RouteSettingsFormValues>()
  return (
    <FormField
      control={form.control}
      name={props.name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{props.label}</FormLabel>
          <FormControl>
            <Input
              type='number'
              min={props.min}
              max={props.max}
              step={1}
              {...safeNumberFieldProps(field)}
            />
          </FormControl>
          {props.hint && <FormDescription>{props.hint}</FormDescription>}
          <FormMessage />
        </FormItem>
      )}
    />
  )
}

export function RouteTextField(
  props: FieldTextProps & {
    name: TextName
    placeholder?: string
    type?: 'text' | 'number'
  }
) {
  const form = useFormContext<RouteSettingsFormValues>()
  return (
    <FormField
      control={form.control}
      name={props.name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{props.label}</FormLabel>
          <FormControl>
            <Input
              {...field}
              type={props.type}
              min={props.type === 'number' ? 0 : undefined}
              placeholder={props.placeholder}
            />
          </FormControl>
          {props.hint && <FormDescription>{props.hint}</FormDescription>}
          <FormMessage />
        </FormItem>
      )}
    />
  )
}

export function RouteSwitchField(
  props: FieldTextProps & { name: SwitchName; disabled?: boolean }
) {
  const form = useFormContext<RouteSettingsFormValues>()
  return (
    <FormField
      control={form.control}
      name={props.name}
      render={({ field }) => (
        <SettingsSwitchItem>
          <SettingsSwitchContent>
            <FormLabel>{props.label}</FormLabel>
            {props.hint && <FormDescription>{props.hint}</FormDescription>}
          </SettingsSwitchContent>
          <FormControl>
            <Switch
              checked={field.value}
              onCheckedChange={field.onChange}
              disabled={props.disabled}
            />
          </FormControl>
        </SettingsSwitchItem>
      )}
    />
  )
}

/**
 * Rarely changed fields behind a heading. It opens by itself when one of
 * them has an error, which would otherwise stay out of sight.
 */
export function FoldedFields(props: {
  title: string
  names: (NumberName | TextName)[]
  children: ReactNode
}) {
  const form = useFormContext<RouteSettingsFormValues>()
  const [open, setOpen] = useState(false)
  const invalid = props.names.some(
    (name) => form.getFieldState(name, form.formState).invalid
  )
  return (
    <Accordion
      className='border-t pt-2'
      value={open || invalid ? ['fields'] : []}
      onValueChange={(value) => setOpen(value.length > 0)}
    >
      <SettingsAccordion value='fields' title={props.title} keepMounted>
        <div className='space-y-5'>{props.children}</div>
      </SettingsAccordion>
    </Accordion>
  )
}
