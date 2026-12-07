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
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { trackEvent } from '@/lib/analytics'
import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

import type { KitGuideData, KitState } from '../lib/kit-access'

interface ApiResponse<T> {
  success: boolean
  message?: string
  data: T
}

const KIT_STATE_KEY = ['ugc-kit', 'state'] as const

function storeState(queryClient: QueryClient, state: KitState) {
  queryClient.setQueryData(KIT_STATE_KEY, state)
}

/** The signed-in user's progress through the kit, as the server keeps it. */
export function useKitState(enabled = true) {
  return useQuery({
    queryKey: KIT_STATE_KEY,
    enabled,
    queryFn: async () => {
      const res = await api.get<ApiResponse<KitState>>('/api/user/ugc-kit')
      return requireServerSuccess(res.data).data
    },
  })
}

/** The guide; the server sends it only after both steps are done. */
export function useKitGuide(enabled: boolean) {
  const { i18n } = useTranslation()
  const queryClient = useQueryClient()
  const lang = i18n.resolvedLanguage || i18n.language
  return useQuery({
    queryKey: ['ugc-kit', 'guide', lang],
    enabled,
    staleTime: Infinity,
    // The page shows the failure next to the step.
    meta: { errorToast: false },
    queryFn: async () => {
      const res = await api.get<
        ApiResponse<{ state: KitState; guide: KitGuideData }>
      >('/api/user/ugc-kit/guide', { params: { lang } })
      const data = requireServerSuccess(res.data).data
      const before = queryClient.getQueryData<KitState>(KIT_STATE_KEY)
      if ((before?.stage ?? 0) < 3 && data.state.stage >= 3) {
        trackEvent('ugc_kit_unlock')
      }
      storeState(queryClient, data.state)
      return data.guide
    },
  })
}

/**
 * A kit step the server checks: post, profile visit, follow or checklist.
 * `event` names the GA4 event sent when the server accepts the step.
 */
function useKitStep<T>(
  event: string | null,
  request: (input: T) => Promise<ApiResponse<KitState>>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: T) =>
      requireServerSuccess(await request(input)).data,
    onSuccess: (state) => {
      if (event) trackEvent(event)
      storeState(queryClient, state)
    },
    // Each caller shows its own failure next to the step.
    onError: () => undefined,
  })
}

export function useKitSteps() {
  const queryClient = useQueryClient()
  return {
    verifyPost: useKitStep('ugc_kit_post_verified', async (post: string) => {
      const res = await api.post<ApiResponse<KitState>>(
        '/api/user/ugc-kit/verify',
        { post }
      )
      return res.data
    }),
    openProfile: useKitStep('ugc_kit_profile_opened', async () => {
      const res = await api.post<ApiResponse<KitState>>(
        '/api/user/ugc-kit/profile'
      )
      return res.data
    }),
    confirmFollow: useKitStep('ugc_kit_followed', async () => {
      const res = await api.post<ApiResponse<KitState>>(
        '/api/user/ugc-kit/follow'
      )
      return res.data
    }),
    saveDone: useKitStep(null, async (done: string[]) => {
      // Ticks show at once; the server's answer replaces them.
      queryClient.setQueryData<KitState>(KIT_STATE_KEY, (state) =>
        state ? { ...state, done } : state
      )
      const res = await api.put<ApiResponse<KitState>>(
        '/api/user/ugc-kit/done',
        { done }
      )
      return res.data
    }),
  }
}
