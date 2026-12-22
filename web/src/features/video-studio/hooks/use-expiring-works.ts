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
import { useEffect, useMemo, useState } from 'react'

import { getUserTaskLogs } from '@/features/usage-logs/api'
import type { TaskLog } from '@/features/usage-logs/types'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useStudioImageWorks } from '@/stores/studio-image-works-store'

import { STUDIO_WORKS_QUERY_KEY } from '../constants'
import { readHiddenTasks } from '../lib/hidden-works'
import { rememberedTaskIds } from '../lib/prompt-history'
import { runningTasks } from '../lib/work-progress'
import {
  imageRetention,
  isImageTask,
  listedImageTasks,
  taskRetention,
} from '../lib/work-retention'

/** Recent tasks checked for expiry; older ones have long expired. */
const REMINDER_TASK_COUNT = 50

const IDLE_POLL_MS = 5 * 60 * 1000
const RUNNING_POLL_MS = 10 * 1000

/** The current time in Unix seconds, refreshed every minute by default. */
export function useUnixNow(intervalMs = 60 * 1000) {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))
  useEffect(() => {
    const timer = window.setInterval(
      () => setNow(Math.floor(Date.now() / 1000)),
      intervalMs
    )
    return () => window.clearInterval(timer)
  }, [intervalMs])
  return now
}

/** The user's recent tasks, shared by every place that reads them. */
export const recentTasksQuery = {
  queryKey: [...STUDIO_WORKS_QUERY_KEY, 'reminder'],
  queryFn: async () => {
    const response = requireServerSuccess(
      await getUserTaskLogs({ p: 1, page_size: REMINDER_TASK_COUNT })
    )
    return (response.data?.items ?? []) as TaskLog[]
  },
  staleTime: 60 * 1000,
  meta: { errorToast: false },
}

/**
 * The user's recent tasks. They are read often, and also while the page is
 * hidden, as long as a task this browser submitted is running, so its end can
 * be announced.
 */
export function useRecentTasks() {
  const [running, setRunning] = useState(false)
  const tasks = useQuery({
    ...recentTasksQuery,
    refetchInterval: running ? RUNNING_POLL_MS : IDLE_POLL_MS,
    refetchIntervalInBackground: running,
  })
  const recent = tasks.data
  const runningCount = useMemo(
    () => (recent ? runningTasks(recent, rememberedTaskIds()).length : 0),
    [recent]
  )
  if (running !== runningCount > 0) setRunning(runningCount > 0)
  return { tasks: recent, runningCount }
}

/**
 * How many of the user's works expire soon and should be downloaded: recent
 * tasks the server reports as expiring, and images linked from this browser.
 * Works the user deleted are left out.
 */
export function useExpiringWorks() {
  const now = useUnixNow()
  const images = useStudioImageWorks((state) => state.works)
  const recent = useRecentTasks().tasks ?? []
  const hidden = readHiddenTasks()
  const videoTasks = recent.filter(
    (task) =>
      !hidden.includes(task.task_id) &&
      !isImageTask(task) &&
      taskRetention(task, now)?.state === 'expiring'
  )
  const browserImages = images.filter(
    (image) => imageRetention(image, now, recent)?.state === 'expiring'
  )
  const imageTasks = listedImageTasks(recent, images, hidden).filter(
    (task) => taskRetention(task, now)?.state === 'expiring'
  )
  const imageCount = browserImages.length + imageTasks.length
  return {
    videos: videoTasks.length,
    images: imageCount,
    total: videoTasks.length + imageCount,
    /** The works themselves, to download them. */
    works: { videoTasks, browserImages, imageTasks },
  }
}
