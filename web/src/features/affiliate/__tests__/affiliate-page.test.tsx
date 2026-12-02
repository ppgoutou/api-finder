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
import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import { AffiliatePage } from '..'

vi.mock('@/lib/api', () => ({
  api: { get: vi.fn() },
}))
vi.mock('@/components/layout', () => ({
  PublicLayout: (props: { children: ReactNode }) => (
    <main>{props.children}</main>
  ),
}))
vi.mock('@/components/layout/components/footer', () => ({
  Footer: () => null,
}))
vi.mock('@tanstack/react-router', () => ({
  Link: (props: { to: string; children?: ReactNode }) => (
    <a href={props.to}>{props.children}</a>
  ),
}))

const program = {
  rebate_percent: 10,
  window_days: 30,
  later_percent: 2,
  hold_days: 15,
  withdraw_enabled: true,
  withdraw_min_quota: 500000,
  withdraw_methods: ['alipay'],
  promo_ends_at: 0,
  promo_name: '',
}

function renderPage(data: Partial<typeof program>) {
  vi.mocked(api.get).mockResolvedValue({
    data: { success: true, data: { ...program, ...data } },
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <AffiliatePage />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  vi.mocked(api.get).mockReset()
  useAuthStore.getState().auth.reset?.()
})

test('shows the first-days rate, the later rate and the arrival days', async () => {
  renderPage({})

  expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
    '10'
  )
  expect(screen.getAllByText('10%').length).toBeGreaterThan(0)
  expect(screen.getAllByText('2%').length).toBeGreaterThan(0)
  expect(
    screen.getByText('Commission after that, for life')
  ).toBeInTheDocument()
  expect(
    screen.getAllByRole('link', { name: 'Join for free' })[0]
  ).toHaveAttribute('href', '/sign-up')
})

test('leaves out the later rate when there is no higher-rate window', async () => {
  renderPage({ window_days: 0, later_percent: 0 })

  expect(await screen.findByText('Commission rate')).toBeInTheDocument()
  expect(screen.queryByText('Commission after that, for life')).toBeNull()
})

test('says the program is closed when the rebate is 0', async () => {
  renderPage({ rebate_percent: 0 })

  expect(
    await screen.findByText('The affiliate program is not open right now.')
  ).toBeInTheDocument()
})

test('shows the promotion name, end time, rules and dated examples while it runs', async () => {
  // 2026-12-31 23:59:59 is the last moment; the promotion ends at 2027-01-01 00:00 UTC.
  renderPage({
    promo_ends_at: Date.UTC(2027, 0, 1) / 1000,
    promo_name: '<!-- lang:en -->Christmas special',
  })

  expect(
    (await screen.findAllByText('Christmas special')).length
  ).toBeGreaterThan(0)
  expect(screen.getAllByRole('timer').length).toBeGreaterThan(0)
  expect(screen.getByRole('heading', { name: /rules/ })).toBeInTheDocument()
  expect(
    screen.getByText(/User B signs up on .* but first tops up on/)
  ).toBeInTheDocument()
})

test('hides the promotion banner and rules when there is no end time', async () => {
  renderPage({})

  await screen.findByText('Commission after that, for life')
  expect(screen.queryByRole('timer')).toBeNull()
})

test('keeps the sticky countdown bar hidden until the visitor scrolls', async () => {
  renderPage({ promo_ends_at: Math.floor(Date.now() / 1000) + 3 * 86_400 })

  const label = await screen.findByText(/commission ends in/)
  expect(label.closest('[aria-hidden="true"]')).not.toBeNull()
})

test('estimates commission from the calculator inputs', async () => {
  renderPage({})

  expect(
    (await screen.findAllByText('People you refer')).length
  ).toBeGreaterThan(0)
  expect(screen.getByText(/Your commission at/)).toBeInTheDocument()
})
