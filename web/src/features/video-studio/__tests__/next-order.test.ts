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
import { describe, expect, it } from 'vitest'

import type { TaskLog } from '@/features/usage-logs/types'

import { nextOrderTask } from '../lib/next-order'

const NOW = 1_790_000_000
const HOUR = 60 * 60

function task(
  id: string,
  status: string,
  quota: number,
  finishedHoursAgo: number
): TaskLog {
  return {
    id: 1,
    user_id: 1,
    platform: 'plugin',
    task_id: id,
    action: 'GENERATE',
    channel_id: 1,
    group: 'default',
    quota,
    submit_time: NOW - finishedHoursAgo * HOUR - 300,
    finish_time: NOW - finishedHoursAgo * HOUR,
    status,
  }
}

function wallet(quota: number | null) {
  return { quota, cards: null }
}

describe('nextOrderTask', () => {
  it('returns the newest finished work when the balance cannot pay for it again', () => {
    const older = task('old', 'SUCCESS', 400_000, 5)
    const newest = task('new', 'SUCCESS', 300_000, 1)

    expect(nextOrderTask([older, newest], wallet(40_000), null, NOW)).toBe(
      newest
    )
  })

  it('returns null when the balance still covers another one', () => {
    const done = task('done', 'SUCCESS', 300_000, 1)

    expect(nextOrderTask([done], wallet(300_000), null, NOW)).toBeNull()
  })

  it('returns null once the user dismissed that work', () => {
    const done = task('done', 'SUCCESS', 300_000, 1)

    expect(nextOrderTask([done], wallet(0), 'done', NOW)).toBeNull()
  })

  it('ignores failed works, free works and works older than a day', () => {
    const tasks = [
      task('failed', 'FAILURE', 300_000, 1),
      task('free', 'SUCCESS', 0, 1),
      task('stale', 'SUCCESS', 300_000, 30),
    ]

    expect(nextOrderTask(tasks, wallet(0), null, NOW)).toBeNull()
  })

  it('returns null while the tasks or the balance are unknown', () => {
    const done = task('done', 'SUCCESS', 300_000, 1)

    expect(nextOrderTask(undefined, wallet(0), null, NOW)).toBeNull()
    expect(nextOrderTask([done], wallet(null), null, NOW)).toBeNull()
  })

  it('goes by the cards left, not the balance, when cards paid for the work', () => {
    const done = { ...task('done', 'SUCCESS', 0, 1), video_cards: 2 }

    expect(nextOrderTask([done], { quota: 0, cards: 1 }, null, NOW)).toBe(done)
    expect(nextOrderTask([done], { quota: 0, cards: 2 }, null, NOW)).toBeNull()
    expect(nextOrderTask([done], wallet(0), null, NOW)).toBeNull()
  })
})
