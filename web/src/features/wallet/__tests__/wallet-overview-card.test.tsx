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
import { fireEvent, render, screen } from '@testing-library/react'
import { createInstance } from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { beforeEach, expect, it, vi } from 'vitest'

import type { MembershipInfo } from '@/features/membership'
import zh from '@/i18n/locales/zh.json'

import { WalletOverviewCard } from '../components/wallet-overview-card'
import type { UserWalletData } from '../types'

const i18n = createInstance()

beforeEach(async () => {
  await i18n.use(initReactI18next).init({
    lng: 'zh',
    fallbackLng: false,
    nsSeparator: false,
    resources: { zh },
    interpolation: { escapeValue: false },
  })
})

const standard: MembershipInfo = {
  enabled: true,
  signed_in: true,
  is_vip: false,
  total_threshold_quota: 400_000_000,
  single_threshold_quota: 250_000_000,
  paid_total_quota: 100_000_000,
  vip_price_rate: 0.92,
  standard_concurrency: 10,
  vip_concurrency: 100,
}

const days = Array.from({ length: 30 }, (_, index) => ({
  start: 1_765_900_000 + index * 86400,
  quota: index === 29 ? 500_000 : 0,
}))

function renderCard(
  overrides: Partial<Parameters<typeof WalletOverviewCard>[0]> = {}
) {
  const props = {
    user: {
      quota: 5_000_000,
      used_quota: 0,
      request_count: 3,
    } as UserWalletData,
    membership: standard,
    spendDays: days,
    spendTotalQuota: 500_000,
    spendAverageQuota: 500_000 / 30,
    onTopUp: vi.fn(),
    onRedeem: vi.fn(),
    onBecomeVip: vi.fn(),
    ...overrides,
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nextProvider i18n={i18n}>
        <WalletOverviewCard {...props} />
      </I18nextProvider>
    </QueryClientProvider>
  )
  return props
}

it('offers both ways to buy from the balance', () => {
  const props = renderCard()
  fireEvent.click(screen.getByRole('button', { name: /在线充值/ }))
  fireEvent.click(screen.getByRole('button', { name: /兑换码充值/ }))
  expect(props.onTopUp).toHaveBeenCalled()
  expect(props.onRedeem).toHaveBeenCalled()
})

it('estimates how many days the balance lasts at the recent pace', () => {
  renderCard()
  expect(screen.getByText('按近 30 天用量约可用 300 天')).toBeInTheDocument()
})

it('draws the 30-day chart with a table for screen readers', () => {
  renderCard()
  expect(
    screen.getByRole('table', { name: '近 30 天每日消费' })
  ).toBeInTheDocument()
  expect(screen.getAllByRole('row')).toHaveLength(31)
})

it('hides the chart when nothing was spent in 30 days', () => {
  renderCard({ spendTotalQuota: 0, spendAverageQuota: 0 })
  expect(screen.queryByRole('table')).toBeNull()
})

it('shows a standard member the way to VIP and picks the VIP amount on click', () => {
  const props = renderCard()
  expect(screen.getByText('两种方式成为 VIP')).toBeInTheDocument()
  expect(screen.getByText('25%')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /立即成为 VIP/ }))
  expect(props.onBecomeVip).toHaveBeenCalled()
})

it('gives a VIP member the VIP stage with the money VIP prices saved', () => {
  renderCard({
    membership: { ...standard, is_vip: true },
    vipSavings: { spentQuota: 920_000, savedQuota: 80_000 },
  })
  expect(screen.getByText('您的 VIP 权益')).toBeInTheDocument()
  expect(screen.getByText(/VIP 价已为你节省/)).toBeInTheDocument()
  expect(screen.queryByText('两种方式成为 VIP')).toBeNull()
})
