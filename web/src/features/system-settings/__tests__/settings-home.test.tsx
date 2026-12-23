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
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import zh from '@/i18n/locales/zh.json'
import { api } from '@/lib/api'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import { AUTH_SECTION_IDS } from '../auth/section-registry'
import { BILLING_SECTION_IDS } from '../billing/section-registry'
import { findSettingsEntry, searchSettings } from '../catalog'
import { SettingsHome } from '../components/settings-home'
import { SettingsPage } from '../components/settings-page'
import { CONTENT_SECTION_IDS } from '../content/section-registry'
import { MODELS_SECTION_IDS } from '../models/section-registry'
import { OPERATIONS_SECTION_IDS } from '../operations/section-registry'
import { POLICY_SECTION_IDS } from '../request-policies/section-registry'
import { SECURITY_SECTION_IDS } from '../security/section-registry'
import { SITE_SECTION_IDS } from '../site/section-registry'

const SECTIONS = {
  auth: AUTH_SECTION_IDS,
  billing: BILLING_SECTION_IDS,
  content: CONTENT_SECTION_IDS,
  models: MODELS_SECTION_IDS,
  operations: OPERATIONS_SECTION_IDS,
  'request-policies': POLICY_SECTION_IDS,
  security: SECURITY_SECTION_IDS,
  site: SITE_SECTION_IDS,
}

const chinese = (key: string) =>
  (zh.translation as Record<string, string>)[key] ?? key

async function renderAt(path: string) {
  const root = createRootRoute()
  const authenticated = createRoute({
    getParentRoute: () => root,
    id: '_authenticated',
  })
  const router = createRouter({
    routeTree: root.addChildren([
      authenticated.addChildren([
        createRoute({
          getParentRoute: () => authenticated,
          path: '/system-settings/',
          component: SettingsHome,
        }),
        createRoute({
          getParentRoute: () => authenticated,
          path: '/system-settings/models/$section',
          component: () => (
            <SettingsPage
              routePath='/_authenticated/system-settings/models/$section'
              defaultSettings={{}}
              defaultSection='global'
              getSectionContent={(section: string) => (
                <p>{`open: ${section}`}</p>
              )}
            />
          ),
        }),
      ]),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  return router
}

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
  vi.spyOn(api, 'get').mockImplementation(async (url) => ({
    data:
      url === '/api/option/'
        ? {
            success: true,
            data: [
              { key: 'RegisterEnabled', value: 'true' },
              { key: 'passkey.enabled', value: 'false' },
              { key: 'TelegramOAuthEnabled', value: 'true' },
            ],
          }
        : { success: true, data: {} },
  }))
  useAuthStore.getState().auth.setUser({
    id: 1,
    username: 'root',
    role: ROLE.SUPER_ADMIN,
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  useAuthStore.getState().auth.reset()
})

describe('settings catalog', () => {
  it.each(Object.entries(SECTIONS))(
    'every %s section has a place on the settings home',
    (group, ids) => {
      const missing = ids.filter(
        (id) => !findSettingsEntry(`/system-settings/${group}/${id}`)
      )
      expect(missing).toEqual([])
    }
  )

  it.each([
    ['汇率', 'Currency display'],
    ['飞书', 'Feishu alerts'],
    ['水印', 'Media storage'],
    ['卡池', 'Video cards'],
    // Names the pages had before.
    ['系统信息', 'Site information'],
    ['支付网关', 'Payment channels'],
    ['机器人保护', 'Human verification'],
    ['ssrf', 'Private network protection'],
    ['令牌 限制', 'API key limit'],
    ['监控与警报', 'Performance'],
    ['分组定价', 'Default prices and groups'],
    ['订阅管理', 'Subscription plans'],
  ])('searching %s in Chinese finds %s', (query, title) => {
    expect(
      searchSettings(query, chinese).map((entry) => entry.titleKey)
    ).toContain(title)
  })
})

describe('settings home', () => {
  it('shows whether sign-in features are on and folds rare settings away', async () => {
    await renderAt('/system-settings')

    const signUp = await screen.findByRole('link', { name: /^Sign-up and/ })
    expect(await within(signUp).findByText('Turned on')).toBeVisible()
    expect(
      screen.getByRole('link', { name: /^Third-party/ })
    ).toHaveTextContent('Turned on')
    expect(screen.getByRole('link', { name: /^Passkeys/ })).toHaveTextContent(
      'Turned off'
    )
    expect(screen.queryByRole('link', { name: /^FAQ/ })).toBeNull()

    await userEvent.click(
      screen.getByRole('button', { name: /^Rarely used settings/ })
    )
    expect(await screen.findByRole('link', { name: /^FAQ/ })).toHaveTextContent(
      'Page retired'
    )
  })

  it('names the group next to a search result, but not when browsing', async () => {
    await renderAt('/system-settings')
    const passkeys = await screen.findByRole('link', { name: /^Passkeys/ })
    expect(passkeys).not.toHaveTextContent('Login and security')

    await userEvent.type(screen.getByRole('searchbox'), 'passkey')
    expect(screen.getByRole('link', { name: /^Passkeys/ })).toHaveTextContent(
      'Login and security'
    )

    await userEvent.clear(screen.getByRole('searchbox'))
    await userEvent.type(screen.getByRole('searchbox'), 'uptime')
    expect(screen.getByRole('link', { name: /^Uptime/ })).toHaveTextContent(
      'Rarely used'
    )
  })

  it('states how many settings each group has', async () => {
    await renderAt('/system-settings')
    const group = await screen.findByRole('heading', {
      name: 'Alerts and email',
    })
    const card = group.closest<HTMLElement>('[data-slot=card]')
    expect(card).toHaveTextContent('2 settings')
    expect(within(card as HTMLElement).getAllByRole('link')).toHaveLength(2)
  })

  it('typing narrows the list, and a word nothing matches says so', async () => {
    await renderAt('/system-settings')
    const search = await screen.findByRole('searchbox')

    await userEvent.type(search, 'uptime')
    expect(
      screen.getAllByRole('link').map((link) => link.getAttribute('href'))
    ).toEqual(['/system-settings/content/uptime-kuma'])

    await userEvent.clear(search)
    await userEvent.type(search, 'zzz')
    expect(
      await screen.findByText('No settings match your search')
    ).toBeVisible()
  })
})

describe('settings home height', () => {
  it('spare height is shared by the number of rows in each group', async () => {
    await renderAt('/system-settings')
    await screen.findByRole('searchbox')
    const growOf = (title: string) =>
      screen
        .getByRole('heading', { name: title })
        .closest<HTMLElement>('[data-slot=card]')?.style.flexGrow

    expect(growOf('Alerts and email')).toBe('1')
    expect(growOf('Website')).toBe('3')
  })
})

describe('settings page', () => {
  it('joined sections share a title, switch by tab and link back home', async () => {
    const router = await renderAt('/system-settings/models/claude')

    expect(await screen.findByText('open: claude')).toBeVisible()
    expect(
      screen.getByRole('heading', { name: 'Provider-specific parameters' })
    ).toBeVisible()
    expect(
      screen.getByText('Parameters of Gemini, Claude and Grok')
    ).toBeVisible()
    expect(screen.getByRole('tab', { name: 'Claude' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    await userEvent.click(screen.getByRole('tab', { name: 'Grok' }))
    expect(await screen.findByText('open: grok')).toBeVisible()
    expect(router.state.location.pathname).toBe('/system-settings/models/grok')

    await userEvent.click(screen.getByRole('link', { name: 'System Settings' }))
    expect(await screen.findByRole('searchbox')).toBeVisible()
  })

  it('a section on its own page shows no tabs', async () => {
    await renderAt('/system-settings/models/global')
    expect(await screen.findByText('open: global')).toBeVisible()
    expect(screen.queryByRole('tab')).toBeNull()
  })
})
