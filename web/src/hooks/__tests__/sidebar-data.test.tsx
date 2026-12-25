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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { getUserTaskLogs } from '@/features/usage-logs/api'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import { useSidebarData } from '../use-sidebar-data'

vi.mock('@/features/usage-logs/api', () => ({
  getUserTaskLogs: vi.fn(async () => ({ data: { items: [] } })),
}))

const videoCards = vi.hoisted(() => ({ open: false, testing: true, cards: 3 }))
vi.mock('@/features/video-cards/hooks/use-video-cards', () => ({
  useVideoCards: () => videoCards,
}))

function renderSidebarData() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return renderHook(() => useSidebarData(), {
    wrapper: (props: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        {props.children}
      </QueryClientProvider>
    ),
  })
}

function dashboardEntry() {
  const { result } = renderSidebarData()
  const items = result.current.navGroups.flatMap((group) => group.items)
  return items.find((item) => item.title === 'Dashboard') as {
    url: string
    activeUrls?: string[]
  }
}

function signInWithRole(role: number) {
  useAuthStore.setState((state) => ({
    auth: { ...state.auth, user: { ...state.auth.user, role } as never },
  }))
}

describe('useSidebarData dashboard entry', () => {
  afterEach(() => {
    useAuthStore.setState((state) => ({
      auth: { ...state.auth, user: null },
    }))
  })

  it('opens the business dashboard for administrators and stays active on its other tabs', () => {
    signInWithRole(ROLE.ADMIN)
    const entry = dashboardEntry()
    expect(entry.url).toBe('/dashboard/operations')
    expect(entry.activeUrls).toContain('/dashboard/models')
  })

  it('lists the live board right after the dashboard for administrators only', () => {
    signInWithRole(ROLE.ADMIN)
    const titles = () =>
      renderSidebarData()
        .result.current.navGroups.flatMap((group) => group.items)
        .map((item) => item.title)
    const admin = titles()
    expect(admin[admin.indexOf('Dashboard') + 1]).toBe('Live board')
    expect(dashboardEntry().activeUrls).not.toContain('/dashboard/realtime')

    signInWithRole(ROLE.USER)
    expect(titles()).not.toContain('Live board')
  })

  it('opens model analytics for regular users', () => {
    signInWithRole(ROLE.USER)
    expect(dashboardEntry().url).toBe('/dashboard/models')
  })
})

describe('useSidebarData video cards entry', () => {
  it('marks the video cards entry NEW and shows no card count once open to all', () => {
    videoCards.open = true
    videoCards.testing = false
    const entry = () =>
      renderSidebarData()
        .result.current.navGroups.flatMap((group) => group.items)
        .find((item) => item.url === '/video-cards')

    expect(entry()).toMatchObject({ tag: 'NEW', tagTone: 'new' })
    expect(entry()?.badge).toBeUndefined()

    videoCards.testing = true
    expect(entry()).toMatchObject({ tag: 'Beta', tagTone: undefined })
    expect(entry()?.badge).toBeUndefined()

    videoCards.open = false
    expect(entry()).toBeUndefined()
  })
})

describe('useSidebarData my works entry', () => {
  afterEach(() => {
    window.localStorage.clear()
  })

  it('badges My works with the number of videos and images about to expire', async () => {
    const now = Math.floor(Date.now() / 1000)
    vi.mocked(getUserTaskLogs).mockResolvedValue({
      data: {
        items: [
          { task_id: 'a', status: 'SUCCESS', media_expires_at: now + 3600 },
          {
            task_id: 'image',
            action: 'text_to_image',
            console_image: true,
            status: 'SUCCESS',
            media_expires_at: now + 3600,
          },
          {
            task_id: 'api-image',
            action: 'text_to_image',
            status: 'SUCCESS',
            media_expires_at: now + 3600,
          },
          {
            task_id: 'b',
            status: 'SUCCESS',
            media_expires_at: now + 10 * 24 * 3600,
          },
        ],
      },
    } as never)
    const { result } = renderSidebarData()
    const myWorks = () =>
      result.current.navGroups
        .flatMap((group) => group.items)
        .find((item) => item.title === 'My works') as {
        url: string
        badge?: string
      }

    expect(myWorks().url).toBe('/my-works')
    await waitFor(() => expect(myWorks().badge).toBe('2'))
  })
})

describe('useSidebarData referral entry', () => {
  afterEach(() => {
    useAuthStore.setState((state) => ({
      auth: { ...state.auth, user: null },
    }))
  })

  const accountUrls = (user: object) => {
    useAuthStore.setState((state) => ({
      auth: {
        ...state.auth,
        user: { id: 1, role: ROLE.USER, ...user } as never,
      },
    }))
    const group = renderSidebarData().result.current.navGroups.find(
      (item) => item.id === 'personal'
    )
    return group?.items.map((item) => ('url' in item ? item.url : ''))
  }

  it('stands beside the wallet, and is left out for partners with nothing to move out', () => {
    expect(accountUrls({})).toContain('/referrals')
    expect(accountUrls({ partner: true })).not.toContain('/referrals')
    expect(accountUrls({ partner: true, aff_quota: 500 })).toContain(
      '/referrals'
    )
  })
})
