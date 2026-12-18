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
import {
  ModelBreakerSettingsSection,
  type ModelBreakerFormValues,
} from '../model-breaker-settings-section'

const SAVED: ModelBreakerFormValues = {
  enabled: true,
  failure_threshold: 10,
  min_minutes: 5,
  pause_minutes: 10,
  reset_minutes: 120,
  min_users: 0,
  notify_enabled: true,
}

function Fixture(props: { values: ModelBreakerFormValues }) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  return (
    <>
      <div ref={setContainer} />
      <SettingsPageProvider actionsContainer={container}>
        <ModelBreakerSettingsSection defaultValues={props.values} />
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

test('raising the failure count and requiring two users saves only those two options', async () => {
  const user = userEvent.setup()
  renderSettings()

  const failures = screen.getByLabelText('Failures in a row')
  await user.tripleClick(failures)
  await user.keyboard('20')
  const users = screen.getByLabelText('From at least (users)')
  await user.tripleClick(users)
  await user.keyboard('2')
  await user.click(screen.getByRole('button', { name: 'Save Changes' }))

  await waitFor(() => expect(api.put).toHaveBeenCalledTimes(2))
  expect(api.put).toHaveBeenCalledWith('/api/option/', {
    key: 'model_breaker_setting.failure_threshold',
    value: 20,
  })
  expect(api.put).toHaveBeenCalledWith('/api/option/', {
    key: 'model_breaker_setting.min_users',
    value: 2,
  })
})

test('a failure count of 0 is rejected without saving', async () => {
  const user = userEvent.setup()
  renderSettings()

  const failures = screen.getByLabelText('Failures in a row')
  await user.tripleClick(failures)
  await user.keyboard('0')
  await user.click(screen.getByRole('button', { name: 'Save Changes' }))

  await waitFor(() => expect(failures).toHaveAttribute('aria-invalid', 'true'))
  expect(api.put).not.toHaveBeenCalled()
})

test('shortening the quiet gap to 30 minutes saves only that option', async () => {
  const user = userEvent.setup()
  renderSettings()

  const gap = screen.getByLabelText(
    'Count restarts after a quiet gap of (minutes)'
  )
  await user.tripleClick(gap)
  await user.keyboard('30')
  await user.click(screen.getByRole('button', { name: 'Save Changes' }))

  await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1))
  expect(api.put).toHaveBeenCalledWith('/api/option/', {
    key: 'model_breaker_setting.reset_minutes',
    value: 30,
  })
})
