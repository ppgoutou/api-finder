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
import { createFileRoute, redirect } from '@tanstack/react-router'
import z from 'zod'

import { VideoCards } from '@/features/video-cards'
import { resolveAuthentication } from '@/lib/auth-session'
import { statusQueryOptions } from '@/lib/status-query'
import { useAuthStore } from '@/stores/auth-store'

const videoCardsSearchSchema = z.object({
  /** Set on the way back from a payment started before packs moved to the wallet. */
  cards: z.enum(['success', 'cancelled']).optional().catch(undefined),
})

export const Route = createFileRoute('/video-cards/')({
  validateSearch: videoCardsSearchSchema,
  beforeLoad: async ({ context, location, search }) => {
    if (search.cards) {
      throw redirect({ to: '/wallet', search: { cards: search.cards } })
    }
    await resolveAuthentication()
    const { auth } = useAuthStore.getState()
    if (!auth.user || !auth.accessToken) {
      // Once cards are open to everyone a visitor may look at them.
      const status = await context.queryClient
        .fetchQuery(statusQueryOptions)
        .catch(() => null)
      if (status?.video_cards_open === true) return
      throw redirect({
        to: '/sign-in',
        search: { redirect: location.href },
      })
    }
  },
  component: VideoCards,
})
