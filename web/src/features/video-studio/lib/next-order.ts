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
import { TASK_STATUS } from '@/features/usage-logs/constants'
import type { TaskLog } from '@/features/usage-logs/types'

/** A finished work older than this no longer prompts another order. */
const NEXT_ORDER_WINDOW_SECONDS = 24 * 60 * 60

const DISMISSED_KEY = 'studio:next-order-dismissed'

/**
 * The newest work that finished in the last day and that the wallet can no
 * longer pay for again, or null. That is the moment a user who liked a
 * result is stopped from making the next one.
 */
export function nextOrderTask(
  tasks: TaskLog[] | undefined,
  balanceQuota: number | null,
  dismissedTaskId: string | null,
  now: number
): TaskLog | null {
  if (!tasks || balanceQuota === null) return null
  let newest: TaskLog | null = null
  for (const task of tasks) {
    if (task.status !== TASK_STATUS.SUCCESS || !(task.quota > 0)) continue
    const finished = task.finish_time || task.submit_time
    if (now - finished > NEXT_ORDER_WINDOW_SECONDS) continue
    const newestFinished = newest ? newest.finish_time || newest.submit_time : 0
    if (finished > newestFinished) newest = task
  }
  if (!newest || newest.task_id === dismissedTaskId) return null
  return balanceQuota < newest.quota ? newest : null
}

export function readDismissedNextOrder(): string | null {
  try {
    return window.localStorage.getItem(DISMISSED_KEY)
  } catch {
    return null
  }
}

export function dismissNextOrder(taskId: string): void {
  try {
    window.localStorage.setItem(DISMISSED_KEY, taskId)
  } catch {
    // Without storage the offer comes back on the next visit; that is fine.
  }
}
