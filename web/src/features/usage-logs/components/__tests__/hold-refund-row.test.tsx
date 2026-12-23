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
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table'
import { render, screen } from '@testing-library/react'
import { createInstance } from 'i18next'
import { I18nextProvider } from 'react-i18next'
import { afterAll, afterEach, beforeEach, expect, test, vi } from 'vitest'

import en from '@/i18n/locales/en.json'
import { formatLogQuota } from '@/lib/format'
import {
  DEFAULT_CURRENCY_CONFIG,
  useSystemConfigStore,
} from '@/stores/system-config-store'

import type { UsageLog } from '../../data/schema'
import type { LogOtherData } from '../../types'
import { useCommonLogsColumns } from '../columns/common-logs-columns'
import { DetailsDialog } from '../dialogs/details-dialog'

vi.mock('@lobehub/icons', () => ({}))
vi.hoisted(() => {
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
  })
})
afterAll(() => vi.unstubAllGlobals())

// A finished order held 1,000,000, was charged 700,000 and got 300,000 back.
const holdRefund: LogOtherData = {
  is_task: true,
  task_id: 'task_1',
  pre_consumed_quota: 1000000,
  actual_quota: 700000,
  admin_info: { gross_margin: { revenue_quota: 700000, supply_quota: 500000 } },
}
const failedTaskRefund: LogOtherData = {
  is_task: true,
  task_id: 'task_2',
  reason: 'Timed out',
}

function makeRefundLog(other: LogOtherData): UsageLog {
  return {
    id: 1,
    user_id: 1,
    created_at: 1,
    type: 6,
    content: '',
    username: 'user',
    token_name: 'token',
    model_name: 'wan3-prime',
    quota: 300000,
    prompt_tokens: 0,
    completion_tokens: 0,
    use_time: 0,
    is_stream: false,
    channel: 1,
    channel_name: '',
    token_id: 1,
    group: 'default',
    ip: '',
    other: JSON.stringify(other),
    request_id: 'req-1',
    upstream_request_id: '',
  }
}

function RefundCell(props: { other: LogOtherData; columnId: string }) {
  const table = useReactTable({
    data: [makeRefundLog(props.other)],
    columns: useCommonLogsColumns(true, false),
    getCoreRowModel: getCoreRowModel(),
  })
  const cell = table
    .getRowModel()
    .rows[0].getAllCells()
    .find((item) => item.column.id === props.columnId)
  if (!cell) throw new Error(`The log must have a ${props.columnId} column`)
  return flexRender(cell.column.columnDef.cell, cell.getContext())
}

const previousConfig = useSystemConfigStore.getState().config
let client: QueryClient
const i18n = createInstance()
beforeEach(async () => {
  await i18n.init({
    lng: 'en',
    resources: { en },
    interpolation: { escapeValue: false },
  })
  useSystemConfigStore
    .getState()
    .setConfig({ currency: { ...DEFAULT_CURRENCY_CONFIG } })
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(['status'], {}, { updatedAt: Date.now() + 60_000 })
  client.setQueryData(
    ['pricing'],
    { data: [], vendors: [] },
    { updatedAt: Date.now() + 60_000 }
  )
})
afterEach(() => {
  client.clear()
  useSystemConfigStore.getState().setConfig(previousConfig)
})

function renderWithProviders(children: React.ReactNode) {
  return render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </I18nextProvider>
  )
}

test('the refund of an unused hold is labelled a prepaid refund', () => {
  const view = renderWithProviders(
    <RefundCell other={holdRefund} columnId='created_at' />
  )
  expect(view.container).toHaveTextContent('Prepaid refund')
})

test('the refund of a failed task keeps the refund label', () => {
  const view = renderWithProviders(
    <RefundCell other={failedTaskRefund} columnId='created_at' />
  )
  expect(view.container).toHaveTextContent('Refund')
  expect(view.container).not.toHaveTextContent('Prepaid refund')
})

test('a prepaid refund shows the hold and the refund, without the margin', () => {
  const view = renderWithProviders(
    <RefundCell other={holdRefund} columnId='quota' />
  )
  expect(view.container).toHaveTextContent(`Held ${formatLogQuota(1000000)}`)
  expect(view.container).toHaveTextContent(`Refund ${formatLogQuota(300000)}`)
  expect(view.container).not.toHaveTextContent('Gross margin')
})

test('the refund of a failed task shows its amount and margin as before', () => {
  const view = renderWithProviders(
    <RefundCell
      other={{
        ...failedTaskRefund,
        admin_info: holdRefund.admin_info,
      }}
      columnId='quota'
    />
  )
  expect(view.container).toHaveTextContent(formatLogQuota(300000))
  expect(view.container).toHaveTextContent('Gross margin')
  expect(view.container).not.toHaveTextContent('Held')
})

test('the details of a prepaid refund explain the settlement and its amounts', () => {
  renderWithProviders(
    <DetailsDialog
      log={makeRefundLog(holdRefund)}
      isAdmin={false}
      isRoot={false}
      open
      onOpenChange={() => undefined}
    />
  )
  expect(screen.getByText('Prepaid refund')).toBeInTheDocument()
  expect(
    screen.getByText(
      `Settled on actual usage: held ${formatLogQuota(1000000)}, charged ${formatLogQuota(700000)}, difference returned`
    )
  ).toBeInTheDocument()
  expect(screen.getByText('Held amount')).toBeInTheDocument()
  expect(screen.getByText('Charged amount')).toBeInTheDocument()
  expect(screen.getByText('Refund amount')).toBeInTheDocument()
  expect(screen.getByText(formatLogQuota(300000))).toBeInTheDocument()
})
