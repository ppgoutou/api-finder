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
import { useEffect, useState } from 'react'

import type { TaskLog } from '@/features/usage-logs/types'
import { useAuthStore } from '@/stores/auth-store'

import {
  readExpiredClearedAt,
  storeExpiredClearedAt,
  type ClearableKind,
} from '../lib/hidden-works'
import { matchesWork } from '../lib/work-retention'

/** The most tasks the server returns in one page. */
const MAX_PAGE_SIZE = 100

/**
 * Clears the user's expired works of a kind from this browser's lists: every
 * task that had expired by then, also those not loaded yet.
 */
export function useClearExpired(kind: ClearableKind) {
  const userId = useAuthStore((state) => state.auth.user?.id)
  const [clearedAt, setClearedAt] = useState(() =>
    readExpiredClearedAt(kind, userId)
  )

  const isCleared = (task: TaskLog) => matchesWork(task, 'expired', clearedAt)
  const clearExpired = (now: number) => {
    storeExpiredClearedAt(kind, userId, now)
    setClearedAt(now)
  }
  return { isCleared, clearExpired }
}

/**
 * Keeps loading past cleared works, so Load more never appears to do nothing.
 * Returns whether there may be more works to show.
 */
export function useSkipCleared(props: {
  hasMore: boolean
  /** Whether the oldest loaded task was cleared. */
  oldestCleared: boolean
  pageSize: number
  isFetching: boolean
  loadMore: () => void
}): boolean {
  const { loadMore, pageSize } = props
  const canGrow = pageSize < MAX_PAGE_SIZE
  const skipping =
    props.hasMore && props.oldestCleared && canGrow && !props.isFetching
  useEffect(() => {
    if (skipping) loadMore()
    // The page size makes each longer page be checked again.
  }, [skipping, pageSize, loadMore])
  return props.hasMore && (canGrow || !props.oldestCleared)
}
