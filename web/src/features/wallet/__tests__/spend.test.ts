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
import { expect, it } from 'vitest'

import type { MembershipInfo } from '@/features/membership'

import {
  buildDailySpend,
  getSpendHistoryStart,
  getVipSavings,
} from '../lib/spend'

const now = new Date(2026, 11, 17, 15, 30)

it('starts the history at local midnight 29 days before today', () => {
  const start = new Date(getSpendHistoryStart(now) * 1000)
  expect(start.getFullYear()).toBe(2026)
  expect(start.getMonth()).toBe(10)
  expect(start.getDate()).toBe(18)
  expect(start.getHours()).toBe(0)
})

it('sums hourly rows into 30 days and keeps empty days as zero', () => {
  const at = (day: number, hour: number) =>
    Math.floor(new Date(2026, 11, day, hour).getTime() / 1000)
  const days = buildDailySpend(
    [
      { created_at: at(17, 9), quota: 100 },
      { created_at: at(17, 14), quota: 50 },
      { created_at: at(16, 23), quota: 20 },
      { created_at: at(1, 1) - 40 * 86400, quota: 999 },
    ],
    now
  )
  expect(days).toHaveLength(30)
  expect(days.at(-1)?.quota).toBe(150)
  expect(days.at(-2)?.quota).toBe(20)
  expect(days.slice(0, -2).every((day) => day.quota === 0)).toBe(true)
})

it('counts only VIP-group usage toward VIP savings', () => {
  const info = {
    vip_price_rate: 0.92,
    vip_group: 'vip',
    vip_pairs: [
      {
        base_group: 'default',
        vip_group: 'vip',
        base_ratio: 1,
        vip_ratio: 0.92,
      },
    ],
  } as MembershipInfo
  const savings = getVipSavings(
    [
      { use_group: 'vip', quota: 920 },
      { use_group: 'default', quota: 500 },
    ],
    info
  )
  expect(savings).toEqual({ spentQuota: 920, savedQuota: 80 })
})
