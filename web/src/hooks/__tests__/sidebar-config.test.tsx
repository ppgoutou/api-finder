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
import { cleanup, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { checkIsActive } from '@/components/layout/lib/url-utils'
import {
  parseSidebarModulesAdmin,
  serializeSidebarModulesAdmin,
} from '@/features/system-settings/maintenance/config'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import { useSidebarConfig } from '../use-sidebar-config'
import { useSidebarData } from '../use-sidebar-data'
import { useSidebarNavGroups } from '../use-sidebar-nav-groups'

beforeEach(() => {
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useAuthStore.getState().auth.reset()
})

function sidebarFor(admin?: object, user?: object, canConfigure = true) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  client.setQueryData(['status'], {
    SidebarModulesAdmin: admin ? JSON.stringify(admin) : '',
  })
  useAuthStore.getState().auth.setUser({
    id: 1,
    username: 'alice',
    role: 1,
    permissions: { sidebar_settings: canConfigure },
    sidebar_modules: user ? JSON.stringify(user) : '',
  })
  function Wrapper(props: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        {props.children}
      </QueryClientProvider>
    )
  }
  const result = renderHook(
    () => useSidebarConfig(useSidebarData().navGroups),
    { wrapper: Wrapper }
  )
  return result
}

describe('account settings sidebar entry', () => {
  const shows = (...args: Parameters<typeof sidebarFor>) =>
    sidebarFor(...args)
      .result.current.flatMap((group) => group.items)
      .some((item) => item.title === 'Account settings')

  it('old configurations show one account entry and keep API Keys', () => {
    const { result } = sidebarFor(
      { personal: { enabled: true, personal: true, topup: true } },
      { personal: { enabled: true, personal: true } }
    )
    expect(
      result.current
        .find((group) => group.id === 'personal')
        ?.items.map((item) => item.title)
    ).toEqual([
      'Overview',
      'Wallet',
      'Referral Program',
      'Billing Records',
      'Account settings',
    ])
    expect(
      result.current
        .flatMap((group) => group.items)
        .some((item) => item.title === 'API Keys')
    ).toBe(true)
  })

  it.each([
    [{ personal: { enabled: true, security: false } }, undefined],
    [{ personal: { enabled: true, personal: false } }, undefined],
    [undefined, { personal: { enabled: true, security: false } }],
  ])('stays while either half is switched on (%j, %j)', (admin, user) => {
    expect(shows(admin, user)).toBe(true)
  })

  it.each([
    [{ personal: { enabled: false } }, { personal: { security: true } }],
    [
      { personal: { enabled: true, personal: false, security: false } },
      undefined,
    ],
    [undefined, { personal: { enabled: false } }],
  ])('goes when both halves are switched off (%j, %j)', (admin, user) => {
    expect(shows(admin, user)).toBe(false)
  })

  it('users without sidebar configuration permission retain the admin view', () => {
    expect(
      shows(
        undefined,
        { personal: { personal: false, security: false } },
        false
      )
    ).toBe(true)
  })
})

describe('audit log sidebar entry', () => {
  it('admin settings default Audit Logs to visible and preserve its independent toggle when saved', () => {
    const config = parseSidebarModulesAdmin(
      '{"console":{"enabled":true,"log":true}}'
    )
    expect(config.console.audit).toBe(true)
    config.console.audit = false
    const saved = parseSidebarModulesAdmin(serializeSidebarModulesAdmin(config))
    const { result } = sidebarFor(saved)
    const titles = result.current
      .flatMap((group) => group.items)
      .map((item) => item.title)
    expect(titles).not.toContain('Audit Logs')
    expect(titles).toContain('Usage Logs')
  })

  it('legacy configurations show a separate Audit Logs link immediately after Call records', () => {
    const { result } = sidebarFor(
      { console: { enabled: true, log: true } },
      { console: { enabled: true, log: true } }
    )
    const items =
      result.current.find((group) => group.id === 'general')?.items ?? []
    const usageIndex = items.findIndex((item) => item.title === 'Call records')
    expect(items[usageIndex + 1]).toMatchObject({
      title: 'Audit Logs',
      url: '/usage-logs/audit',
    })
    const selected = items.filter((item) =>
      checkIsActive('/usage-logs/audit', item)
    )
    expect(selected.map((item) => item.title)).toEqual(['Audit Logs'])
  })

  it.each([
    [{ console: { enabled: true, audit: false } }, undefined],
    [{ console: { enabled: false } }, { console: { audit: true } }],
    [undefined, { console: { enabled: true, audit: false } }],
    [undefined, { console: { enabled: false } }],
  ])(
    'admin and personal visibility rules can hide Audit Logs (%j, %j)',
    (admin, user) => {
      const { result } = sidebarFor(admin, user)
      expect(
        result.current
          .flatMap((group) => group.items)
          .some((item) => item.title === 'Audit Logs')
      ).toBe(false)
    }
  )

  it('customers get one entry for all calls, kept while logs or tasks are on', () => {
    const titles = (admin?: Parameters<typeof sidebarFor>[0]) =>
      sidebarFor(admin)
        .result.current.find((group) => group.id === 'general')
        ?.items.map((item) => item.title) ?? []
    expect(titles()).toContain('Call records')
    expect(titles()).not.toContain('Usage Logs')
    expect(titles()).not.toContain('Task Logs')
    expect(titles({ console: { enabled: true, log: false } })).toContain(
      'Call records'
    )
    expect(
      titles({ console: { enabled: true, log: false, task: false } })
    ).not.toContain('Call records')
  })

  it('hiding Usage Logs does not hide the independently configured Audit Logs entry', () => {
    const { result } = sidebarFor({ console: { enabled: true, log: false } })
    const titles = result.current
      .flatMap((group) => group.items)
      .map((item) => item.title)
    expect(titles).not.toContain('Usage Logs')
    expect(titles).toContain('Audit Logs')
  })
})

describe('admin sidebar group', () => {
  function adminItems(role: number) {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    client.setQueryData(['status'], { SidebarModulesAdmin: '' })
    useAuthStore.getState().auth.setUser({ id: 1, username: 'alice', role })
    const { result } = renderHook(() => useSidebarNavGroups(), {
      wrapper: (props: { children: ReactNode }) => (
        <QueryClientProvider client={client}>
          {props.children}
        </QueryClientProvider>
      ),
    })
    return result.current.find((group) => group.id === 'admin')?.items
  }

  it('super admins reach system status and subscriptions from settings', () => {
    const items = adminItems(ROLE.SUPER_ADMIN) ?? []
    expect(items.map((item) => item.title)).toEqual([
      'Users',
      'Redemption Codes',
      'Models',
      'Channels',
      'Task Plugins',
      'Usage Logs',
      'Task Logs',
      'System Settings',
    ])
    for (const path of [
      '/system-settings',
      '/system-settings/billing/payment',
      '/system-info',
      '/subscriptions',
    ]) {
      expect(
        items.filter((item) => checkIsActive(path, item)).map((i) => i.title)
      ).toEqual(['System Settings'])
    }
  })

  it('other administrators keep Subscriptions, and users see no group', () => {
    expect(adminItems(ROLE.ADMIN)?.map((item) => item.title)).toEqual([
      'Users',
      'Redemption Codes',
      'Models',
      'Channels',
      'Usage Logs',
      'Task Logs',
      'Subscriptions',
    ])
    expect(adminItems(ROLE.USER)).toBeUndefined()
  })
})
