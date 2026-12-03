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
import { render, screen, within } from '@testing-library/react'
import { afterAll, describe, expect, test, vi } from 'vitest'

import { usageLogSchema } from '../../data/schema'
import { useCommonLogsColumns } from '../columns/common-logs-columns'
import { UsageLogsProvider } from '../usage-logs-provider'

// Provider icons are not under test; their browser-only dependencies cannot
// be loaded by Vitest's Node ESM resolver.
vi.mock('@lobehub/icons', () => ({}))

vi.hoisted(() => {
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
  })
})

afterAll(() => vi.unstubAllGlobals())

function consumeLog(fields: { task_status?: string; task_progress?: string }) {
  return usageLogSchema.parse({
    id: 1,
    user_id: 2,
    created_at: 1788840000,
    type: 2,
    content: '',
    model_name: 'video-model',
    prompt_tokens: 120,
    completion_tokens: 30,
    other: JSON.stringify({ is_task: true, task_id: 'task_1' }),
    ...fields,
  })
}

function Fixture(props: { logs: ReturnType<typeof consumeLog>[] }) {
  const columns = useCommonLogsColumns(true, false)
  const table = useReactTable({
    data: props.logs,
    columns,
    getCoreRowModel: getCoreRowModel(),
  })
  return (
    <table>
      <thead>
        <tr>
          {table.getFlatHeaders().map((header) => (
            <th key={header.id}>
              {flexRender(header.column.columnDef.header, header.getContext())}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.getRowModel().rows.map((row) => (
          <tr key={row.id}>
            {row.getVisibleCells().map((cell) => (
              <td key={cell.id}>
                {flexRender(cell.column.columnDef.cell, cell.getContext())}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function renderLog(log: ReturnType<typeof consumeLog>) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <UsageLogsProvider>
        <Fixture logs={[log]} />
      </UsageLogsProvider>
    </QueryClientProvider>
  )
  const headers = screen
    .getAllByRole('columnheader')
    .map((item) => item.textContent)
  const cells = within(screen.getAllByRole('row')[1]).getAllByRole('cell')
  return { headers, statusCell: cells[headers.indexOf('Task status')] }
}

describe('common log task status column', () => {
  test('usage table shows task status in place of token counts', () => {
    const { headers } = renderLog(consumeLog({ task_status: 'SUCCESS' }))

    expect(headers).toContain('Task status')
    expect(headers).not.toContain('Tokens')
  })

  test('running task shows its progress beside the status', () => {
    const { statusCell } = renderLog(
      consumeLog({ task_status: 'IN_PROGRESS', task_progress: '40%' })
    )

    expect(statusCell).toHaveTextContent('In Progress 40%')
  })

  test('finished task shows its status without progress', () => {
    const { statusCell } = renderLog(
      consumeLog({ task_status: 'FAILURE', task_progress: '100%' })
    )

    expect(statusCell).toHaveTextContent(/^Failed$/)
  })

  test('log without a task shows a dash', () => {
    const { statusCell } = renderLog(consumeLog({}))

    expect(statusCell).toHaveTextContent(/^-$/)
  })
})
