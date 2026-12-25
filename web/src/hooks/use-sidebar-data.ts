import { useQuery } from '@tanstack/react-query'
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
  Activity,
  Box,
  Clapperboard,
  ClipboardList,
  CreditCard,
  FileText,
  FlaskConical,
  GalleryVerticalEnd,
  Gift,
  Key,
  LayoutDashboard,
  ListTodo,
  ListTree,
  MessageSquare,
  PlugZap,
  Gauge,
  Radio,
  Receipt,
  Settings,
  Ticket,
  User,
  Users,
  Wallet,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { SidebarData } from '@/components/layout/types'
import { getApiKeys } from '@/features/keys/api'
import { useUpstreamCostRises } from '@/features/models/hooks/use-upstream-cost-rises'
import { useVideoCards } from '@/features/video-cards/hooks/use-video-cards'
import {
  useExpiringWorks,
  useRecentTasks,
} from '@/features/video-studio/hooks/use-expiring-works'
import { hasReferralPage } from '@/features/wallet/lib/affiliate'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

/** Navigation groups of the application sidebar, before role filtering. */
export function useSidebarData(): SidebarData {
  const { t } = useTranslation()
  const userRole = useAuthStore((state) => state.auth.user?.role)
  const isAdmin = Boolean(userRole && userRole >= ROLE.ADMIN)
  const isSuperAdmin = userRole === ROLE.SUPER_ADMIN
  const expiringWorks = useExpiringWorks()
  const { runningCount } = useRecentTasks()
  // Models whose supplier cost rose and wait for a price review.
  const costRises = useUpstreamCostRises()
  const userId = useAuthStore((state) => state.auth.user?.id ?? 0)
  const canRefer = useAuthStore((state) => hasReferralPage(state.auth.user))
  // Shown only to accounts in the video card pool, which is in internal testing.
  const videoCards = useVideoCards()
  // Creators who never made an API key see the developer pages folded away.
  const hasApiKey = useQuery({
    queryKey: ['sidebar', 'has-api-key', userId],
    enabled: userId > 0 && !isAdmin,
    queryFn: async () => {
      const response = await getApiKeys({ p: 1, size: 1 })
      return !response.success || (response.data?.total ?? 0) > 0
    },
    staleTime: 10 * 60_000,
    meta: { errorToast: false },
  })

  return {
    navGroups: [
      {
        id: 'chat',
        title: t('Creation'),
        items: [
          {
            title: t('AI Studio'),
            url: '/video-studio',
            icon: Clapperboard,
            badge:
              runningCount > 0
                ? t('{{count}} generating', { count: runningCount })
                : undefined,
          },
          {
            title: t('My works'),
            url: '/my-works',
            icon: GalleryVerticalEnd,
            badge:
              expiringWorks.total > 0 ? String(expiringWorks.total) : undefined,
          },
          ...(videoCards.open
            ? [
                {
                  title: t('Video cards'),
                  url: '/video-cards' as const,
                  icon: Ticket,
                  // NEW reads the same in every language.
                  tag: videoCards.testing ? t('Beta') : 'NEW',
                  tagTone: videoCards.testing ? undefined : ('new' as const),
                },
              ]
            : []),
        ],
      },
      {
        id: 'personal',
        title: t('Account'),
        items: [
          {
            title: t('Overview'),
            url: '/dashboard/overview',
            icon: Activity,
          },
          {
            title: t('Wallet'),
            url: '/wallet',
            icon: Wallet,
          },
          ...(canRefer
            ? [
                {
                  title: t('Referral Program'),
                  url: '/referrals' as const,
                  icon: Gift,
                },
              ]
            : []),
          {
            title: t('Billing Records'),
            url: '/usage-logs/billing',
            icon: Receipt,
          },
          {
            title: t('Account settings'),
            url: '/account',
            configUrls: ['/profile', '/security'],
            icon: User,
          },
        ],
      },
      {
        id: 'general',
        title: t('Developer'),
        collapsible: isAdmin
          ? undefined
          : { defaultOpen: hasApiKey.data !== false },
        items: [
          {
            title: t('Playground'),
            url: '/playground',
            icon: FlaskConical,
          },
          {
            title: t('Chat'),
            icon: MessageSquare,
            type: 'chat-presets',
          },
          {
            title: t('Dashboard'),
            // The business dashboard is administrators' landing tab; the
            // other tabs still belong to this entry.
            url: isAdmin ? '/dashboard/operations' : '/dashboard/models',
            activeUrls: isAdmin
              ? ['/dashboard/models', '/dashboard/flow', '/dashboard/users']
              : undefined,
            icon: LayoutDashboard,
          },
          // The live board is its own entry beside the dashboard, so the
          // present moment is one click away.
          ...(isAdmin
            ? [
                {
                  title: t('Live board'),
                  url: '/dashboard/realtime' as const,
                  icon: Gauge,
                },
              ]
            : []),
          {
            title: t('API Keys'),
            url: '/keys',
            icon: Key,
          },
          {
            title: t('Call records'),
            url: '/usage-logs/calls',
            configUrls: ['/usage-logs/common', '/usage-logs/task'],
            icon: ListTodo,
          },
          {
            title: t('Audit Logs'),
            url: '/usage-logs/audit',
            icon: ClipboardList,
          },
        ],
      },
      {
        id: 'admin',
        title: t('Admin'),
        items: [
          {
            title: t('Users'),
            url: '/users',
            icon: Users,
          },
          {
            title: t('Redemption Codes'),
            url: '/redemption-codes',
            icon: Ticket,
          },
          {
            title: t('Models'),
            url: '/models/metadata',
            icon: Box,
            badge: costRises.length > 0 ? String(costRises.length) : undefined,
          },
          {
            title: t('Channels'),
            url: '/channels',
            icon: Radio,
          },
          {
            title: t('Task Plugins'),
            url: '/task-plugins',
            icon: PlugZap,
            requiredRole: ROLE.SUPER_ADMIN,
          },
          // Every user's requests; administrators' own are in Call records.
          {
            title: t('Usage Logs'),
            url: '/usage-logs/common',
            icon: FileText,
          },
          {
            title: t('Task Logs'),
            url: '/usage-logs/task',
            activeUrls: ['/usage-logs/drawing'],
            configUrls: ['/usage-logs/drawing', '/usage-logs/task'],
            icon: ListTree,
          },
          // Super admins open it from the settings home, which other
          // administrators cannot reach.
          ...(isSuperAdmin
            ? []
            : [
                {
                  title: t('Subscriptions'),
                  url: '/subscriptions',
                  icon: CreditCard,
                },
              ]),
          {
            title: t('System Settings'),
            url: '/system-settings',
            activeUrls: ['/system-info', '/subscriptions'],
            activePrefix: '/system-settings/',
            icon: Settings,
            requiredRole: ROLE.SUPER_ADMIN,
          },
        ],
      },
    ],
  }
}
