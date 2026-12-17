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
import type { MembershipInfo } from '@/features/membership'

/** Days the wallet's spending chart covers, today included. */
export const SPEND_HISTORY_DAYS = 30

export interface DailySpend {
  /** Local midnight that starts the day, in seconds. */
  start: number
  quota: number
}

interface QuotaRow {
  created_at: number
  quota?: number
}

interface GroupQuotaRow {
  use_group?: string
  quota?: number
}

/** Local midnight, in seconds, of the day `days` before the given time. */
export function getSpendHistoryStart(
  now: Date,
  days = SPEND_HISTORY_DAYS
): number {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - (days - 1))
  return Math.floor(start.getTime() / 1000)
}

/**
 * Sums hourly usage rows into one bar per local day, oldest first, with a
 * zero for days without usage so the bars keep their dates.
 */
export function buildDailySpend(
  rows: QuotaRow[],
  now: Date,
  days = SPEND_HISTORY_DAYS
): DailySpend[] {
  const first = new Date(getSpendHistoryStart(now, days) * 1000)
  const result: DailySpend[] = []
  const indexByDay = new Map<string, number>()
  for (let offset = 0; offset < days; offset++) {
    const day = new Date(first)
    day.setDate(first.getDate() + offset)
    indexByDay.set(day.toDateString(), offset)
    result.push({ start: Math.floor(day.getTime() / 1000), quota: 0 })
  }
  for (const row of rows) {
    const index = indexByDay.get(new Date(row.created_at * 1000).toDateString())
    if (index === undefined) continue
    result[index].quota += row.quota ?? 0
  }
  return result
}

export interface VipSavings {
  /** What usage billed at VIP prices cost. */
  spentQuota: number
  /** What the same usage would have cost more at standard prices. */
  savedQuota: number
}

/**
 * What a VIP member saved on usage billed in a VIP group: the same usage at
 * the paired standard ratio, minus what it cost.
 */
export function getVipSavings(
  rows: GroupQuotaRow[],
  info: MembershipInfo
): VipSavings {
  const rateByVipGroup = new Map<string, number>()
  for (const pair of info.vip_pairs ?? []) {
    if (pair.base_ratio > 0 && pair.vip_ratio > 0) {
      rateByVipGroup.set(pair.vip_group, pair.vip_ratio / pair.base_ratio)
    }
  }
  if (info.vip_group && !rateByVipGroup.has(info.vip_group)) {
    rateByVipGroup.set(info.vip_group, info.vip_price_rate)
  }
  let spent = 0
  let saved = 0
  for (const row of rows) {
    const rate = rateByVipGroup.get(row.use_group ?? '')
    if (!rate || rate <= 0 || rate >= 1) continue
    const quota = row.quota ?? 0
    spent += quota
    saved += quota * (1 / rate - 1)
  }
  return { spentQuota: spent, savedQuota: Math.round(saved) }
}
