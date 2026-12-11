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
import type { TaskLog } from '@/features/usage-logs/types'
import type { PendingImages } from '@/stores/studio-image-works-store'

import type { StudioImage } from '../types'
import { isFinishedTask } from './work-retention'

/** How far the browser's clock may be ahead of the server's. */
const CLOCK_SKEW_SECONDS = 60
/**
 * How long a request whose connection dropped is waited for. The server gives
 * an image order 10 minutes, so after this no task is coming.
 */
export const LOST_REQUEST_WAIT_SECONDS = 12 * 60

/**
 * Whether an image request failed without the server saying how it ended: the
 * connection dropped, or a proxy in front of the site gave up waiting (a page,
 * not the site's JSON answer), or the site said the image is still drawing.
 * The order may still finish and be charged, so it must not read as failed.
 */
export function isOutcomeUnknown(reason: unknown): boolean {
  if (!reason || typeof reason !== 'object') return false
  const error = reason as {
    isAxiosError?: boolean
    code?: string
    response?: { status?: number; data?: unknown }
  }
  if (!error.response) {
    return error.isAxiosError === true && error.code !== 'ERR_CANCELED'
  }
  const data = error.response.data
  if (data && typeof data === 'object') {
    const answer = (data as { error?: { code?: unknown } }).error
    return answer?.code === 'task_timeout'
  }
  return (error.response.status ?? 0) >= 500
}

/** A waiting card of a request that no task stands for yet. */
export interface WaitingImage {
  key: string
  request: PendingImages
}

/**
 * Matches this page's waiting requests with the user's image tasks, oldest
 * request first: each task submitted since a request started stands for one
 * of its images. A request still waiting for its reply takes running tasks
 * only. A request whose connection dropped takes finished tasks too, except
 * those whose image a reply already brought; it is `settled` once all its
 * tasks are finished, and `expired` when nothing came within the wait.
 * `now` is in Unix seconds.
 */
export function matchPendingImages(
  pending: readonly PendingImages[],
  tasks: readonly TaskLog[],
  images: readonly StudioImage[],
  now: number
): { waiting: WaitingImage[]; settled: string[]; expired: PendingImages[] } {
  const claimed = new Set(images.map((image) => image.taskId))
  const running = tasks.filter((task) => !isFinishedTask(task))
  const finished = tasks.filter(
    (task) => isFinishedTask(task) && !claimed.has(task.task_id)
  )
  const waiting: WaitingImage[] = []
  const settled: string[] = []
  const expired: PendingImages[] = []
  for (const request of [...pending].reverse()) {
    const sources = request.lostRequest ? [running, finished] : [running]
    let count = request.count
    let stillRunning = 0
    for (const source of sources) {
      while (count > 0) {
        const index = source.findIndex(
          (task) =>
            task.properties?.origin_model_name === request.model &&
            task.submit_time >= request.startedAt - CLOCK_SKEW_SECONDS
        )
        if (index < 0) break
        source.splice(index, 1)
        count -= 1
        if (source === running) stillRunning += 1
      }
    }
    if (request.lostRequest && count === 0 && stillRunning === 0) {
      settled.push(request.id)
      continue
    }
    if (
      request.lostRequest &&
      count > 0 &&
      now - request.startedAt > LOST_REQUEST_WAIT_SECONDS
    ) {
      expired.push(request)
      continue
    }
    for (let index = 0; index < count; index += 1) {
      waiting.push({ key: `${request.id}-${index}`, request })
    }
  }
  return { waiting, settled, expired }
}
