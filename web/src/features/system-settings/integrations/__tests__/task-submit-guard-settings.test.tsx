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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import { SettingsPageProvider } from '../../components/settings-page-context'
import { parseTaskSubmitGuardMode } from '../task-submit-guard-mode'
import {
  TaskSubmitGuardSettingsSection,
  type TaskSubmitGuardFormValues,
} from '../task-submit-guard-settings-section'

const SAVED: TaskSubmitGuardFormValues = {
  mode: 'observe',
  max_pending: 10,
  retry_after_seconds: 120,
  alert_enabled: true,
  alert_minutes: 10,
  reconcile_enabled: true,
  refund_watch_enabled: false,
}

function Fixture(props: { values: TaskSubmitGuardFormValues }) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  return (
    <>
      <div ref={setContainer} />
      <SettingsPageProvider actionsContainer={container}>
        <TaskSubmitGuardSettingsSection defaultValues={props.values} />
      </SettingsPageProvider>
    </>
  )
}

function renderSettings() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <Fixture values={SAVED} />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  vi.restoreAllMocks()
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: null },
  })
  vi.spyOn(api, 'put').mockResolvedValue({ data: { success: true } })
})

test('changing the waiting cap and turning alerts off saves only those two options', async () => {
  const user = userEvent.setup()
  renderSettings()

  const cap = screen.getByLabelText('Waiting submissions per model')
  await user.tripleClick(cap)
  await user.keyboard('5')
  await user.click(screen.getByRole('switch', { name: 'Alert on piling up' }))
  await user.click(screen.getByRole('button', { name: 'Save Changes' }))

  await waitFor(() => expect(api.put).toHaveBeenCalledTimes(2))
  expect(api.put).toHaveBeenCalledWith('/api/option/', {
    key: 'task_submit_guard_setting.max_pending',
    value: 5,
  })
  expect(api.put).toHaveBeenCalledWith('/api/option/', {
    key: 'task_submit_guard_setting.alert_enabled',
    value: false,
  })
})

test('turning the hourly reconciliation off saves only that option', async () => {
  const user = userEvent.setup()
  renderSettings()

  await user.click(
    screen.getByRole('switch', { name: 'Hourly upstream order reconciliation' })
  )
  await user.click(screen.getByRole('button', { name: 'Save Changes' }))

  await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1))
  expect(api.put).toHaveBeenCalledWith('/api/option/', {
    key: 'task_submit_guard_setting.reconcile_enabled',
    value: false,
  })
})

test('turning the refund watch on saves only that option', async () => {
  const user = userEvent.setup()
  renderSettings()

  await user.click(screen.getByRole('switch', { name: 'Refund watch' }))
  await user.click(screen.getByRole('button', { name: 'Save Changes' }))

  await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1))
  expect(api.put).toHaveBeenCalledWith('/api/option/', {
    key: 'task_submit_guard_setting.refund_watch_enabled',
    value: true,
  })
})

test('a waiting cap of 0 is rejected without saving', async () => {
  const user = userEvent.setup()
  renderSettings()

  const cap = screen.getByLabelText('Waiting submissions per model')
  await user.tripleClick(cap)
  await user.keyboard('0')
  await user.click(screen.getByRole('button', { name: 'Save Changes' }))

  await waitFor(() => expect(cap).toHaveAttribute('aria-invalid', 'true'))
  expect(api.put).not.toHaveBeenCalled()
})

test('a stored mode the page does not know is shown as observe, like the server reads it', () => {
  expect(parseTaskSubmitGuardMode('enforce')).toBe('enforce')
  expect(parseTaskSubmitGuardMode('off')).toBe('off')
  expect(parseTaskSubmitGuardMode('')).toBe('observe')
  expect(parseTaskSubmitGuardMode(undefined)).toBe('observe')
})
