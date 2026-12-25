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
import { fireEvent, render, screen, within } from '@testing-library/react'
import { createInstance } from 'i18next'
import type { ReactNode } from 'react'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { beforeEach, expect, it, vi } from 'vitest'

import type { MembershipInfo } from '@/features/membership'
import zh from '@/i18n/locales/zh.json'
import { formatQuota } from '@/lib/format'

import { WalletOverviewCard } from '../components/wallet-overview-card'
import type { UserWalletData } from '../types'

vi.mock('@tanstack/react-router', () => ({
  Link: (props: { to: string; className?: string; children: ReactNode }) => (
    <a href={props.to} className={props.className}>
      {props.children}
    </a>
  ),
}))

vi.mock('@/features/video-studio/hooks/use-typical-video-cost', () => ({
  useTypicalVideoCost: () => ({ costUSD: 0.2, resolution: '720P' }),
}))

vi.mock('@/lib/currency', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/currency')>()
  return {
    ...actual,
    getCurrencyDisplay: () => ({
      ...actual.getCurrencyDisplay(),
      config: { ...actual.getCurrencyDisplay().config, quotaPerUnit: 500_000 },
    }),
  }
})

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
      used_quota: 1_000_000,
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

it('shows the test credit left in the balance with its expiry date', () => {
  renderCard({
    testCredit: {
      quota: 500_000,
      expires_at: Date.UTC(2026, 11, 30, 4) / 1000,
    },
  })
  expect(
    screen.getByText(/其中 .+ 测试金将于 12月30日到期/)
  ).toBeInTheDocument()
})

it('says nothing about test credit when none is left', () => {
  renderCard({ testCredit: { quota: 0, expires_at: 0 } })
  expect(screen.queryByText(/测试金/)).toBeNull()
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

const vip = { ...standard, is_vip: true, vip_support_telegram: '@help' }

it('gives a VIP member one card with the balance and the money VIP saved, and usage', () => {
  const props = renderCard({
    membership: vip,
    vipSavings: { spentQuota: 9_200_000, savedQuota: 800_000 },
  })
  expect(screen.queryByRole('region', { name: 'VIP' })).toBeNull()
  const balance = within(screen.getByRole('region', { name: /余额/ }))
  expect(balance.getByText('按近 30 天用量约可用 300 天')).toBeInTheDocument()
  fireEvent.click(balance.getByRole('button', { name: '充值' }))
  fireEvent.click(balance.getByRole('button', { name: '兑换码' }))
  expect(props.onTopUp).toHaveBeenCalled()
  expect(props.onRedeem).toHaveBeenCalled()

  expect(balance.getByText('近 30 天已省')).toBeInTheDocument()
  expect(balance.getByText(formatQuota(800_000))).toBeInTheDocument()
  expect(balance.getByText(formatQuota(10_000_000))).toBeInTheDocument()
  expect(balance.getByRole('button', { name: '全部权益' })).toBeInTheDocument()
  expect(balance.getByRole('link', { name: '联系客服' })).toHaveAttribute(
    'href',
    'https://t.me/help'
  )

  const usage = within(screen.getByRole('region', { name: '用量' }))
  expect(usage.getByRole('table')).toBeInTheDocument()
  expect(screen.queryByText('两种方式成为 VIP')).toBeNull()
})

it('shows a VIP member only usage when the balance card is above', () => {
  renderCard({ membership: vip, balanceShownAbove: true })
  expect(screen.queryByRole('region', { name: /余额/ })).toBeNull()
  expect(screen.queryByRole('region', { name: 'VIP' })).toBeNull()
  expect(screen.getByRole('region', { name: '用量' })).toBeInTheDocument()
})

it('names the discount on the balance of a VIP member who saved nothing yet', () => {
  renderCard({
    membership: vip,
    user: {
      quota: 5_000_000,
      used_quota: 0,
      request_count: 0,
    } as UserWalletData,
    spendTotalQuota: 0,
    spendAverageQuota: 0,
    vipSavings: { spentQuota: 0, savedQuota: 0 },
  })
  const balance = within(screen.getByRole('region', { name: /余额/ }))
  expect(balance.queryByText('近 30 天已省')).toBeNull()
  expect(balance.getByText('8%')).toBeInTheDocument()
  expect(balance.getByText('全站模型优惠')).toBeInTheDocument()
  expect(screen.getByText('约可生成 50 条 720P 视频')).toBeInTheDocument()
  expect(screen.getByText('暂无使用记录')).toBeInTheDocument()
  expect(screen.queryByRole('table')).toBeNull()
})

it('keeps the membership off the balance card of a standard member', () => {
  renderCard()
  expect(screen.queryByRole('button', { name: '全部权益' })).toBeNull()
  expect(screen.queryByRole('link', { name: '联系客服' })).toBeNull()
})

it('warns a VIP member whose balance ran out and suggests a month of top-up', () => {
  renderCard({
    membership: vip,
    user: {
      quota: 0,
      used_quota: 9_000_000,
      request_count: 40,
    } as UserWalletData,
  })
  const balance = within(screen.getByRole('region', { name: /余额/ }))
  expect(balance.getByText('余额不足')).toBeInTheDocument()
  expect(balance.getByText(/约够用 30 天/)).toBeInTheDocument()
})

it('shows a VIP member the test credit left in the balance', () => {
  renderCard({
    membership: vip,
    testCredit: {
      quota: 500_000,
      expires_at: Date.UTC(2026, 11, 30, 4) / 1000,
    },
  })
  expect(
    screen.getByText(/其中 .+ 测试金将于 12月30日到期/)
  ).toBeInTheDocument()
})

it('walks a first-time user with no credit to getting credit first', () => {
  const props = renderCard({
    user: { quota: 0, used_quota: 0, request_count: 0 } as UserWalletData,
    spendTotalQuota: 0,
    spendAverageQuota: 0,
    minTopupUSD: 10,
    minTopupLabel: '$10',
  })
  expect(screen.getByText('余额为 0，充值后即可使用。')).toBeInTheDocument()
  const steps = screen.getAllByRole('listitem')
  expect(steps[0]).toHaveAttribute('aria-current', 'step')
  expect(steps[0]).toHaveTextContent('充值余额')
  expect(steps[1]).toHaveTextContent('$10 约可生成 50 条 720P 视频')
  expect(steps[1]).toHaveTextContent('充值后可用')
  expect(screen.getByRole('link', { name: /新建/ })).toHaveAttribute(
    'href',
    '/keys'
  )
  fireEvent.click(screen.getByRole('button', { name: '兑换码' }))
  expect(props.onRedeem).toHaveBeenCalled()
  expect(screen.queryByText('余额不足')).toBeNull()
})

it('sends a first-time user with trial credit to the first video', () => {
  renderCard({
    user: {
      quota: 1_500_000,
      used_quota: 0,
      request_count: 0,
    } as UserWalletData,
    spendTotalQuota: 0,
    spendAverageQuota: 0,
  })
  const steps = screen.getAllByRole('listitem')
  expect(steps[0]).not.toHaveAttribute('aria-current')
  expect(steps[1]).toHaveAttribute('aria-current', 'step')
  expect(steps[1]).toHaveTextContent('约可生成 15 条 720P 视频')
  expect(screen.getByRole('link', { name: '开始创作' })).toHaveAttribute(
    'href',
    '/video-studio'
  )
})

it('flags a used-up balance and suggests a month of top-up instead of the list', () => {
  renderCard({
    user: {
      quota: 0,
      used_quota: 9_000_000,
      request_count: 40,
    } as UserWalletData,
  })
  expect(screen.getByText('余额不足')).toBeInTheDocument()
  expect(
    screen.getByText(/按近 30 天用量，充 .* 约够用 30 天/)
  ).toBeInTheDocument()
  expect(screen.queryByText('开始使用')).toBeNull()
  expect(screen.getByRole('table')).toBeInTheDocument()
})

it('shows neither the list nor the warning once the user has spent and has credit', () => {
  renderCard()
  expect(screen.queryByText('开始使用')).toBeNull()
  expect(screen.queryByText('余额不足')).toBeNull()
})
