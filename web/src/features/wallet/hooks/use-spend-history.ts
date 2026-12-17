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

import { getFlowQuotaDates, getUserQuotaDates } from '@/features/dashboard/api'
import type { MembershipInfo } from '@/features/membership'

import {
  buildDailySpend,
  getSpendHistoryStart,
  getVipSavings,
} from '../lib/spend'

/**
 * The viewer's own spending per day over the last 30 days and, for a VIP
 * member, what VIP prices saved over the same days. Both stay quiet on
 * failure: the wallet hides the chart instead of showing an error.
 */
export function useSpendHistory(membership?: MembershipInfo) {
  const isVip = membership?.is_vip === true

  const daily = useQuery({
    queryKey: ['wallet', 'spend-history'],
    queryFn: async () => {
      const now = new Date()
      const response = await getUserQuotaDates({
        start_timestamp: getSpendHistoryStart(now),
        end_timestamp: Math.floor(now.getTime() / 1000),
      })
      if (!response.success) return null
      return buildDailySpend(response.data ?? [], now)
    },
    staleTime: 5 * 60 * 1000,
    meta: { errorToast: false },
  })

  const saved = useQuery({
    queryKey: ['wallet', 'vip-saved'],
    enabled: isVip,
    queryFn: async () => {
      const now = new Date()
      const response = await getFlowQuotaDates({
        start_timestamp: getSpendHistoryStart(now),
        end_timestamp: Math.floor(now.getTime() / 1000),
      })
      if (!response.success) return null
      return response.data ?? []
    },
    staleTime: 5 * 60 * 1000,
    meta: { errorToast: false },
  })

  const days = daily.data ?? null
  const totalQuota = days?.reduce((sum, day) => sum + day.quota, 0) ?? 0
  const vipSavings =
    isVip && membership && saved.data
      ? getVipSavings(saved.data, membership)
      : undefined

  return {
    days,
    totalQuota,
    averageQuota: days ? totalQuota / days.length : 0,
    vipSavings,
    loading: daily.isLoading,
  }
}
