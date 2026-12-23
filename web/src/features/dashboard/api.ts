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
import { api } from '@/lib/api'

import type {
  FlowQuotaDataItem,
  LiveFailures,
  LiveTasks,
  LiveUsage,
  OpsDashboardData,
  OpsSupplierBalances,
  OpsUpstream,
  QuotaDataItem,
} from './types'

// ============================================================================
// Dashboard APIs
// ============================================================================

// ----------------------------------------------------------------------------
// Quota & Usage Data
// ----------------------------------------------------------------------------

// Get user quota data within a time range
// Admin users get all users' data by default.
export async function getUserQuotaDates(
  params: {
    start_timestamp: number
    end_timestamp: number
    default_time?: string
    username?: string
  },
  isAdmin = false
) {
  const endpoint = isAdmin ? '/api/data' : '/api/data/self'
  const res = await api.get<{ success: boolean; data: QuotaDataItem[] }>(
    endpoint,
    { params }
  )
  return res.data
}

// ----------------------------------------------------------------------------
// System Monitoring
// ----------------------------------------------------------------------------

export async function getUserQuotaDataByUsers(params: {
  start_timestamp: number
  end_timestamp: number
}) {
  const res = await api.get<{ success: boolean; data: QuotaDataItem[] }>(
    '/api/data/users',
    { params }
  )
  return res.data
}

export async function getFlowQuotaDates(
  params: {
    start_timestamp: number
    end_timestamp: number
    default_time?: string
    username?: string
  },
  isAdmin = false
) {
  const endpoint = isAdmin ? '/api/data/flow' : '/api/data/flow/self'
  const res = await api.get<{
    success: boolean
    data?: FlowQuotaDataItem[]
    message?: string
  }>(endpoint, { params })
  return res.data
}

// Business dashboard figures for administrators
export async function getOpsDashboard(params: {
  all_time?: boolean
  start_timestamp?: number
  end_timestamp?: number
  channel: string
  exclude_internal: boolean
  exclude_partners: boolean
  tz_offset_minutes: number
}) {
  const res = await api.get<{
    success: boolean
    data: OpsDashboardData
    message?: string
  }>('/api/data/ops', { params })
  return res.data
}

// Live wallet balance of every supplier with an enabled channel
export async function getOpsSupplierBalances() {
  const res = await api.get<{
    success: boolean
    data: OpsSupplierBalances
    message?: string
  }>('/api/data/ops/supplier_balances')
  return res.data
}

// The live board's readers take the browser's time zone, so "today" is the
// administrator's calendar day.
function liveBoardParams() {
  return { tz_offset_minutes: -new Date().getTimezoneOffset() }
}

// Unfinished tasks by model and progress, and today's results
export async function getLiveTasks() {
  const res = await api.get<{
    success: boolean
    data: LiveTasks
    message?: string
  }>('/api/data/live/tasks', { params: liveBoardParams() })
  return res.data
}

// Today's billed usage by model and channel, and the last 24 hours
export async function getLiveUsage() {
  const res = await api.get<{
    success: boolean
    data: LiveUsage
    message?: string
  }>('/api/data/live/usage', { params: liveBoardParams() })
  return res.data
}

// Today's failed tasks by category and channel
export async function getLiveFailures() {
  const res = await api.get<{
    success: boolean
    data: LiveFailures
    message?: string
  }>('/api/data/live/failures', { params: liveBoardParams() })
  return res.data
}

// Each channel's usage, cost and recent spending, for the days a wallet lasts
export async function getLiveUpstream() {
  const res = await api.get<{
    success: boolean
    data: OpsUpstream[]
    message?: string
  }>('/api/data/live/upstream', { params: liveBoardParams() })
  return res.data
}
