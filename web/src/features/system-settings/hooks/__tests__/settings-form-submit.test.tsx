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
import { act, renderHook, waitFor } from '@testing-library/react'
import { expect, test } from 'vitest'

import { useSettingsForm } from '../use-settings-form'

type Values = { percent: number; days: number }

test('a refetch with partly saved values during a save keeps the submitted values', async () => {
  let finishSave = () => {}
  const saving = new Promise<void>((resolve) => {
    finishSave = resolve
  })
  const { result, rerender } = renderHook(
    (props: { defaults: Values }) =>
      useSettingsForm<Values>({
        defaultValues: props.defaults,
        onSubmit: () => saving,
      }),
    { initialProps: { defaults: { percent: 2, days: 0 } } }
  )

  act(() => {
    result.current.form.setValue('percent', 10, { shouldDirty: true })
    result.current.form.setValue('days', 30, { shouldDirty: true })
  })
  let submitted: Promise<void> = Promise.resolve()
  act(() => {
    submitted = result.current.handleSubmit()
  })
  await waitFor(() => expect(result.current.isSubmitting).toBe(true))

  // Only the first field has been saved when the settings refetch lands.
  rerender({ defaults: { percent: 10, days: 0 } })
  expect(result.current.form.getValues()).toEqual({ percent: 10, days: 30 })

  await act(async () => {
    finishSave()
    await submitted
  })
  rerender({ defaults: { percent: 10, days: 30 } })
  expect(result.current.form.getValues()).toEqual({ percent: 10, days: 30 })
})

test('new defaults still reset the form when no save is running', () => {
  const { result, rerender } = renderHook(
    (props: { defaults: Values }) =>
      useSettingsForm<Values>({
        defaultValues: props.defaults,
        onSubmit: async () => {},
      }),
    { initialProps: { defaults: { percent: 2, days: 0 } } }
  )

  rerender({ defaults: { percent: 5, days: 7 } })

  expect(result.current.form.getValues()).toEqual({ percent: 5, days: 7 })
})
