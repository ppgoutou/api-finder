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
import { streamExport } from '@/features/usage-logs/api'
import { buildQueryParams } from '@/features/usage-logs/lib/query-params'
import { getDefaultTimeRange } from '@/features/usage-logs/lib/utils'
import { api } from '@/lib/api'

import type { CallRecord, CallSearch, CallSummary } from './types'

interface ServerResponse<T> {
  success: boolean
  message?: string
  data?: T
}

export const CALLS_PAGE_SIZE = 20

export function callTimeRange(search: CallSearch): { start: Date; end: Date } {
  const defaults = getDefaultTimeRange()
  return {
    start: search.startTime ? new Date(search.startTime) : defaults.start,
    end: search.endTime ? new Date(search.endTime) : defaults.end,
  }
}

function callParams(search: CallSearch): Record<string, unknown> {
  const range = callTimeRange(search)
  return {
    status: search.status,
    kind: search.kind,
    model_name: search.model,
    token_name: search.token,
    studio: search.studio,
    id: search.id,
    start_timestamp: Math.floor(range.start.getTime() / 1000),
    end_timestamp: Math.floor(range.end.getTime() / 1000),
  }
}

export async function getCalls(search: CallSearch) {
  const response = await api.get<
    ServerResponse<{ items: CallRecord[] | null; total: number }>
  >(
    `/api/log/self/calls?${buildQueryParams({
      ...callParams(search),
      p: search.page ?? 1,
      page_size: CALLS_PAGE_SIZE,
    })}`
  )
  return response.data
}

export async function getCallSummary(search: CallSearch) {
  const response = await api.get<ServerResponse<CallSummary>>(
    `/api/log/self/calls/summary?${buildQueryParams({
      ...callParams(search),
      // The tabs count every status.
      status: undefined,
    })}`
  )
  return response.data
}

export function exportCalls(
  search: CallSearch,
  options: { signal: AbortSignal; onRow: (record: CallRecord) => void }
): Promise<number> {
  return streamExport<CallRecord>(
    '/api/log/self/calls/export',
    callParams(search),
    options
  )
}
