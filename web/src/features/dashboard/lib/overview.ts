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
import type { ApiKey } from '@/features/keys/types'
import { TASK_STATUS } from '@/features/usage-logs/constants'
import type { TaskLog } from '@/features/usage-logs/types'
import {
  isFinishedTask,
  isImageTask,
} from '@/features/video-studio/lib/work-retention'

const DAY_SECONDS = 24 * 60 * 60
/** Days of spend the balance estimate looks back on. */
export const SPEND_WINDOW_DAYS = 7
const ENABLED_KEY_STATUS = 1
/** Calls without a finished video that still count as trying it out. */
const FIRST_TRIES = 5

/** The enabled key used last, else the newest key. */
export function frequentKey(keys: readonly ApiKey[]): ApiKey | null {
  const enabled = keys.filter((key) => key.status === ENABLED_KEY_STATUS)
  if (enabled.length === 0) return keys[0] ?? null
  return enabled.reduce((latest, key) =>
    key.accessed_time > latest.accessed_time ? key : latest
  )
}

/** A key's masked form, short enough for a card. */
export function shortKey(maskedKey: string): string {
  const key = `sk-${maskedKey}`
  if (key.length <= 14) return key
  return `${key.slice(0, 7)}••••${key.slice(-4)}`
}

/** Site address the API is called at, without a trailing "/v1". */
export function apiBaseUrl(...candidates: unknown[]): string {
  for (const candidate of candidates) {
    if (typeof candidate !== 'string') continue
    const url = candidate
      .trim()
      .replace(/\/+$/, '')
      .replace(/\/v1(\/chat\/completions)?$/, '')
    if (url) return url
  }
  return window.location.origin
}

/**
 * The videos called for with an API key, newest first: those submitted since
 * the first key was made, without the ones created on the site.
 */
export function apiVideoTasks(
  tasks: readonly TaskLog[],
  keys: readonly ApiKey[],
  createdHere: ReadonlySet<string>
): TaskLog[] {
  if (keys.length === 0) return []
  const since = Math.min(...keys.map((key) => key.created_time))
  return tasks.filter(
    (task) =>
      !isImageTask(task) &&
      !task.properties?.console_request &&
      !createdHere.has(task.task_id) &&
      task.submit_time >= since
  )
}

/** The call the first-video guide follows: a finished one, else the latest. */
export function guidedTask(tasks: readonly TaskLog[]): TaskLog | null {
  return (
    tasks.find((task) => task.status === TASK_STATUS.SUCCESS) ??
    tasks.find((task) => !isFinishedTask(task)) ??
    tasks[0] ??
    null
  )
}

/**
 * Whether the API is in use already. A failed call is refunded to its key, so
 * a key that has spent has been called. Someone's first video still being made
 * keeps the guide open; a busy account's running calls do not reopen it.
 */
export function usesApi(
  keys: readonly ApiKey[],
  tasks: readonly TaskLog[]
): boolean {
  if (tasks.some((task) => task.status === TASK_STATUS.SUCCESS)) return true
  const firstTry =
    tasks.length <= FIRST_TRIES && tasks.some((task) => !isFinishedTask(task))
  return !firstTry && keys.some((key) => key.used_quota > 0)
}

/**
 * Days the balance lasts at the recent pace, or null without recent spend.
 * Someone who started within the window is averaged over the days since.
 */
export function balanceDays(args: {
  balance: number
  spend: number
  firstChargeAt: number
  now: number
}): number | null {
  if (args.balance <= 0 || args.spend <= 0) return null
  const days = Math.min(
    SPEND_WINDOW_DAYS,
    Math.max(1, (args.now - args.firstChargeAt) / DAY_SECONDS)
  )
  return Math.floor(args.balance / (args.spend / days))
}
