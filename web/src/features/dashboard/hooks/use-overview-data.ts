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
import { useQuery } from '@tanstack/react-query'

import { getApiKeys } from '@/features/keys/api'
import { getUserSpend, getUserTaskLogs } from '@/features/usage-logs/api'
import { TASK_STATUS } from '@/features/usage-logs/constants'
import type { TaskLog } from '@/features/usage-logs/types'
import { STUDIO_WORKS_QUERY_KEY } from '@/features/video-studio/constants'
import { recentTasksQuery } from '@/features/video-studio/hooks/use-expiring-works'
import { isFinishedTask } from '@/features/video-studio/lib/work-retention'
import { requireServerSuccess } from '@/lib/server-error-message'
import { toStartOfDay } from '@/lib/time'

import { SPEND_WINDOW_DAYS } from '../lib/overview'

export const OVERVIEW_KEYS_QUERY_KEY = [
  'dashboard',
  'overview',
  'api-keys',
] as const

const DAY_SECONDS = 24 * 60 * 60
const WATCH_POLL_MS = 5 * 1000
const RUNNING_POLL_MS = 10 * 1000
const IDLE_POLL_MS = 60 * 1000

const unixNow = () => Math.floor(Date.now() / 1000)

function hasRunning(tasks: readonly TaskLog[] | undefined): boolean {
  return tasks?.some((task) => !isFinishedTask(task)) ?? false
}

/** The user's API keys, newest first. */
export function useOverviewKeys() {
  return useQuery({
    queryKey: OVERVIEW_KEYS_QUERY_KEY,
    queryFn: async () => {
      const response = requireServerSuccess(
        await getApiKeys({ p: 1, size: 100 })
      )
      return response.data?.items ?? []
    },
  })
}

/**
 * The user's latest tasks, wherever they were submitted. `watch` reads them
 * often, to notice the first call soon after it is made.
 */
export function useOverviewTasks(watch = false) {
  return useQuery({
    ...recentTasksQuery,
    refetchInterval: (query) => {
      if (watch) return WATCH_POLL_MS
      return hasRunning(query.state.data) ? RUNNING_POLL_MS : IDLE_POLL_MS
    },
  })
}

/** How the tasks of the last 24 hours went. */
export function useTaskOutcomes(running: boolean) {
  return useQuery({
    queryKey: [...STUDIO_WORKS_QUERY_KEY, 'outcomes'],
    queryFn: async () => {
      const count = async (status?: string) => {
        const response = requireServerSuccess(
          await getUserTaskLogs({
            p: 1,
            page_size: 1,
            start_timestamp: unixNow() - DAY_SECONDS,
            status,
          })
        )
        return response.data?.total ?? 0
      }
      const [total, succeeded, failed] = await Promise.all([
        count(),
        count(TASK_STATUS.SUCCESS),
        count(TASK_STATUS.FAILURE),
      ])
      return {
        succeeded,
        failed,
        running: Math.max(0, total - succeeded - failed),
      }
    },
    refetchInterval: running ? RUNNING_POLL_MS : IDLE_POLL_MS,
    meta: { errorToast: false },
  })
}

/** What was spent today, yesterday and over the last week, after refunds. */
export function useRecentSpend() {
  return useQuery({
    queryKey: ['dashboard', 'overview', 'spend'],
    queryFn: async () => {
      const now = unixNow()
      const today = toStartOfDay(now)
      const yesterday = toStartOfDay(today - 1)
      const spendOf = async (start: number, end: number) => {
        const response = requireServerSuccess(
          await getUserSpend({ start_timestamp: start, end_timestamp: end })
        )
        return response.data ?? { quota: 0, first_charge_at: 0 }
      }
      const [todaySpend, yesterdaySpend, week] = await Promise.all([
        spendOf(today, now),
        spendOf(yesterday, today - 1),
        spendOf(now - SPEND_WINDOW_DAYS * DAY_SECONDS, now),
      ])
      // Refunds of the day before can exceed the day's own charges.
      return {
        today: Math.max(0, todaySpend.quota),
        yesterday: Math.max(0, yesterdaySpend.quota),
        week: week.quota,
        firstChargeAt: week.first_charge_at,
      }
    },
    refetchInterval: IDLE_POLL_MS,
    meta: { errorToast: false },
  })
}
