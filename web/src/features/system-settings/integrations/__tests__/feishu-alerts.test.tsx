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
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test, vi } from 'vitest'

import { SectionPageLayout } from '@/components/layout'
import { SidebarProvider } from '@/components/ui/sidebar'
import { api } from '@/lib/api'
import { Route as OperationsRoute } from '@/routes/_authenticated/system-settings/operations/$section'

import { parseBalanceAlertMonitors } from '../balance-alert-api'
import {
  FeishuAlertsSection,
  type FeishuAlertsFormValues,
} from '../feishu-alerts-section'

const MONITOR = {
  channel_id: 11,
  path: '/balance',
  field: 'balance',
  threshold: 200,
  divisor: 10,
  unit: 'CNY',
  pause_below: 0,
}

const SAVED: FeishuAlertsFormValues = {
  balance_alert_setting: {
    enabled: true,
    payment_notice_enabled: true,
    feishu_webhook_url: 'https://open.feishu.cn/open-apis/bot/v2/hook/abc',
    feishu_sign_secret: '',
    interval_minutes: 10,
    repeat_minutes: 360,
    monitors: [MONITOR],
  },
  task_error_alert_setting: {
    enabled: false,
    hourly_stats_enabled: true,
    digest_hours: 4,
    merge_minutes: 10,
  },
  model_breaker_setting: { notify_enabled: true },
}

async function renderPage() {
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <SidebarProvider>
          <SectionPageLayout>
            <SectionPageLayout.Content>
              <FeishuAlertsSection defaultValues={SAVED} />
            </SectionPageLayout.Content>
          </SectionPageLayout>
        </SidebarProvider>
      ),
    }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: {
            queries: { retry: false },
            mutations: { retry: false },
          },
        })
      }
    >
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  await screen.findByText('Feishu bot')
  return userEvent.setup()
}

const save = () => screen.getByRole('button', { name: 'Save' })

beforeEach(() => {
  vi.restoreAllMocks()
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/channel') {
      return {
        data: {
          success: true,
          data: {
            items: [
              { id: 11, name: 'Supplier A' },
              { id: 12, name: 'Supplier B' },
            ],
            total: 2,
          },
        },
      }
    }
    if (url === '/api/channel/overview') {
      return {
        data: {
          success: true,
          data: {
            enabled: 2,
            attention: [],
            balances: [{ channel_id: 11, balance: 14, threshold: 200 }],
          },
        },
      }
    }
    return { data: { success: true, data: null } }
  })
  vi.spyOn(api, 'put').mockResolvedValue({ data: { success: true } })
})

test('the save bar appears with a change and discarding takes it away', async () => {
  const user = await renderPage()
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()

  const payments = screen.getByRole('switch', { name: 'Customer payments' })
  await user.click(payments)
  expect(save()).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Discard changes' }))

  expect(payments).toBeChecked()
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
  expect(api.put).not.toHaveBeenCalled()
})

test('switches of three settings are saved together under their own keys', async () => {
  const user = await renderPage()
  for (const name of [
    'Low upstream balance',
    'Errors that need action',
    'Models paused and back',
  ]) {
    await user.click(screen.getByRole('switch', { name }))
  }
  await user.click(save())

  await waitFor(() => expect(api.put).toHaveBeenCalledTimes(3))
  expect(vi.mocked(api.put).mock.calls.map((call) => call[1])).toEqual([
    { key: 'balance_alert_setting.enabled', value: false },
    { key: 'task_error_alert_setting.enabled', value: true },
    { key: 'model_breaker_setting.notify_enabled', value: false },
  ])
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
  )
})

test('a new signature secret is sent trimmed and then cleared', async () => {
  const user = await renderPage()
  const secret = screen.getByLabelText('Signature secret')
  await user.type(secret, ' s3cret ')
  // The test message would still use the saved secret.
  expect(screen.getByRole('button', { name: 'Send test message' })).toBeDisabled()
  await user.click(save())

  await waitFor(() => expect(secret).toHaveValue(''))
  expect(vi.mocked(api.put).mock.calls.map((call) => call[1])).toEqual([
    { key: 'balance_alert_setting.feishu_sign_secret', value: 's3cret' },
  ])
})

test('a webhook URL that is not a Feishu bot is rejected without saving', async () => {
  const user = await renderPage()
  const url = screen.getByLabelText('Bot address')
  await user.clear(url)
  await user.type(url, 'https://example.com/hook')
  await user.click(save())

  await waitFor(() => expect(url).toHaveAttribute('aria-invalid', 'true'))
  expect(api.put).not.toHaveBeenCalled()
})

test('a failed save keeps the edit and the save bar', async () => {
  vi.mocked(api.put).mockResolvedValue({ data: { success: false } })
  const user = await renderPage()
  const payments = screen.getByRole('switch', { name: 'Customer payments' })
  await user.click(payments)
  await user.click(save())

  await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1))
  await waitFor(() => expect(save()).toBeEnabled())
  expect(payments).not.toBeChecked()
})

test('a merge window of 0 minutes is rejected without saving', async () => {
  const user = await renderPage()
  await user.click(screen.getByRole('button', { name: /^How often to check/ }))
  const merge = await screen.findByLabelText('Merge repeats for (minutes)')
  await user.tripleClick(merge)
  await user.keyboard('0')
  await user.click(save())

  await waitFor(() => expect(merge).toHaveAttribute('aria-invalid', 'true'))
  expect(api.put).not.toHaveBeenCalled()
})

test('watched channels show their name, balance and both amounts', async () => {
  await renderPage()
  const row = (await screen.findByText('Supplier A')).closest('tr')
  expect(row).toHaveTextContent('Channel 11')
  expect(row).toHaveTextContent('¥14')
  expect(row).toHaveTextContent('Below ¥200')
  expect(row).toHaveTextContent('Never pauses')
})

test('editing one amount keeps the rest of the channel as it was', async () => {
  const user = await renderPage()
  await user.click(
    await screen.findByRole('button', { name: 'Edit Supplier A' })
  )
  const dialog = await screen.findByRole('dialog')
  const pause = within(dialog).getByLabelText('Pause line below')
  await user.tripleClick(pause)
  await user.keyboard('50')
  await user.click(within(dialog).getByRole('button', { name: 'Done' }))
  // Closing the dialog only changes the page; saving is a separate step.
  expect(api.put).not.toHaveBeenCalled()
  expect(
    screen.getByRole('button', { name: 'Check balances now' })
  ).toBeDisabled()
  await user.click(save())

  await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1))
  expect(vi.mocked(api.put).mock.calls[0][1]).toEqual({
    key: 'balance_alert_setting.monitors',
    value: JSON.stringify([{ ...MONITOR, pause_below: 50 }]),
  })
})

test('adding needs a channel, and removing saves the shorter list', async () => {
  const user = await renderPage()
  await user.click(screen.getByRole('button', { name: 'Add channel' }))
  const dialog = await screen.findByRole('dialog')
  await user.click(within(dialog).getByRole('button', { name: 'Done' }))
  expect(await within(dialog).findByText('Choose a channel')).toBeVisible()
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

  await user.click(
    await screen.findByRole('button', { name: 'Remove Supplier A' })
  )
  await user.click(save())
  await waitFor(() =>
    expect(vi.mocked(api.put).mock.calls[0]?.[1]).toEqual({
      key: 'balance_alert_setting.monitors',
      value: '[]',
    })
  )
})

test('checking now shows the new balance or why it could not be read', async () => {
  vi.spyOn(api, 'post').mockResolvedValue({
    data: {
      success: true,
      data: [
        {
          channel_id: 11,
          channel_name: 'Supplier A',
          threshold: 200,
          unit: 'CNY',
          error: 'upstream returned HTTP 401',
          raw: '{"message":"bad key"}',
        },
      ],
    },
  })
  const user = await renderPage()
  await user.click(screen.getByRole('button', { name: 'Check balances now' }))

  expect(await screen.findByText(/upstream returned HTTP 401/)).toBeVisible()
  expect(screen.getByText('{"message":"bad key"}')).toBeVisible()
  expect(api.post).toHaveBeenCalledWith('/api/option/balance_alert/check')
})

test('the old task error alert address opens the joined page', () => {
  const beforeLoad = OperationsRoute.options.beforeLoad as (context: {
    params: { section: string }
  }) => void
  let thrown: unknown
  try {
    beforeLoad({ params: { section: 'task-error-alert' } })
  } catch (error) {
    thrown = error
  }
  expect(thrown).toMatchObject({
    options: { params: { section: 'balance-alert' } },
  })
})

test('saved monitors JSON is parsed and unreadable values become an empty list', () => {
  expect(
    parseBalanceAlertMonitors(
      '[{"channel_id":11,"path":"/balance","field":"balance","threshold":50,"unit":"CNY"}]'
    )
  ).toEqual([
    {
      channel_id: 11,
      path: '/balance',
      field: 'balance',
      threshold: 50,
      divisor: 1,
      unit: 'CNY',
      pause_below: 0,
    },
  ])
  expect(parseBalanceAlertMonitors('not json')).toEqual([])
  expect(parseBalanceAlertMonitors('{"a":1}')).toEqual([])
})
