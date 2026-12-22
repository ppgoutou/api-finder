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
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'

import { useCanEditModelPricing } from '@/features/model-pricing/api'
import { requireServerSuccess } from '@/lib/server-error-message'

import { checkModelDiagnosis, getModelDiagnosis } from '../api'
import type { ModelDiagnosis } from '../lib/diagnosis'
import { modelsQueryKeys } from '../lib/query-keys'

/** The server checks every ten minutes; the page follows within one. */
const DIAGNOSIS_REFRESH_MS = 60 * 1000

/**
 * What the last model check found. Issues show supply prices, so only super
 * administrators read them.
 */
export function useModelDiagnosis() {
  const canEdit = useCanEditModelPricing()
  return useQuery({
    queryKey: modelsQueryKeys.diagnosis(),
    queryFn: async () => requireServerSuccess(await getModelDiagnosis()).data,
    enabled: canEdit,
    refetchInterval: DIAGNOSIS_REFRESH_MS,
  })
}

/**
 * Shows a fresh result: the one an action answered with, or a new check, so
 * an issue that was just handled closes at once.
 */
export function useRefreshDiagnosis() {
  const client = useQueryClient()
  return useCallback(
    async (result?: ModelDiagnosis) => {
      const data =
        result ?? requireServerSuccess(await checkModelDiagnosis()).data
      client.setQueryData(modelsQueryKeys.diagnosis(), data)
    },
    [client]
  )
}
