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

import { useCanEditModelPricing } from '@/features/model-pricing/api'
import { requireServerSuccess } from '@/lib/server-error-message'

import { getUpstreamCostRises } from '../api'
import { modelsQueryKeys } from '../lib/query-keys'

/** The scheduled supplier price check runs hourly; this follows it. */
const COST_RISES_REFRESH_MS = 5 * 60 * 1000

/**
 * The models with a supplier line to review: its price changed, or the
 * supplier dropped the model. Only super administrators see supply prices, so others
 * get none.
 */
export function useUpstreamCostRises(): string[] {
  const canEdit = useCanEditModelPricing()
  const rises = useQuery({
    queryKey: modelsQueryKeys.costRises(),
    queryFn: async () =>
      requireServerSuccess(await getUpstreamCostRises()).data?.models ?? [],
    enabled: canEdit,
    refetchInterval: COST_RISES_REFRESH_MS,
  })
  return canEdit ? (rises.data ?? []) : []
}
