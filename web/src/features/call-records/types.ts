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
import type { UsageLog } from '@/features/usage-logs/data/schema'
import type { TaskLog } from '@/features/usage-logs/types'

export const CALL_STATUSES = ['running', 'success', 'failed'] as const
export const CALL_KINDS = ['video', 'image', 'chat'] as const

export type CallStatus = (typeof CALL_STATUSES)[number]
export type CallKind = (typeof CALL_KINDS)[number]

/** One request: the log of its charge or failure, and the task it started. */
export interface CallRecord extends UsageLog {
  kind: CallKind
  task?: TaskLog
}

export interface CallSummary {
  total: number
  running: number
  success: number
  failed: number
  /** What the period's calls can be narrowed to. */
  models: string[]
  tokens: string[]
  studio: boolean
}

/** The list's filters as kept in the page address. */
export interface CallSearch {
  page?: number
  status?: CallStatus
  kind?: CallKind
  model?: string
  /** An API key's name. */
  token?: string
  /** Calls made on this site's own pages. */
  studio?: boolean
  id?: string
  startTime?: number
  endTime?: number
}
