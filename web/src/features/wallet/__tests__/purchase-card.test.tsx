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
import { fireEvent, render, screen } from '@testing-library/react'
import { createInstance } from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { beforeEach, expect, it, vi } from 'vitest'

import zh from '@/i18n/locales/zh.json'

import { PurchaseCard } from '../components/purchase-card'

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

function renderCard(
  overrides: Partial<Parameters<typeof PurchaseCard>[0]> = {}
) {
  const props = {
    method: 'online' as const,
    onMethodChange: vi.fn(),
    onlineAvailable: true,
    usdtBonusPercent: 8,
    onOpenBilling: vi.fn(),
    online: <p>online form</p>,
    code: <p>code form</p>,
    ...overrides,
  }
  render(
    <I18nextProvider i18n={i18n}>
      <PurchaseCard {...props} />
    </I18nextProvider>
  )
  return props
}

it('offers online top-up and redemption codes as two equal options', () => {
  renderCard()
  const options = screen.getAllByRole('radio')
  expect(options).toHaveLength(2)
  expect(options[0]).toHaveAccessibleName(/在线充值/)
  expect(options[1]).toHaveAccessibleName(/兑换码充值/)
  expect(options[0]).toHaveAttribute('aria-checked', 'true')
  expect(screen.getByText('online form')).toBeVisible()
  expect(screen.queryByText('code form')).toBeNull()
})

it('names WeChat Pay and Alipay on the code option and the USDT bonus on the online one', () => {
  renderCard()
  expect(screen.getByText('微信支付')).toBeInTheDocument()
  expect(screen.getByText('支付宝')).toBeInTheDocument()
  expect(screen.getByText('USDT 最高送 8%')).toBeInTheDocument()
})

it('switches to the code form when the code option is picked', () => {
  const props = renderCard()
  fireEvent.click(screen.getByRole('radio', { name: /兑换码充值/ }))
  expect(props.onMethodChange).toHaveBeenCalledWith('code')
})

it('shows only the code option while online top-up is off', () => {
  renderCard({ onlineAvailable: false })
  expect(screen.getAllByRole('radio')).toHaveLength(1)
  expect(screen.getByText('code form')).toBeVisible()
})

it('opens the order history from the header', () => {
  const props = renderCard()
  fireEvent.click(screen.getByRole('button', { name: '订单历史' }))
  expect(props.onOpenBilling).toHaveBeenCalled()
})

it('shows the card packs in place of the ways to buy credit once switched over', () => {
  renderCard({
    productSwitch: <p>switch</p>,
    cardPacks: <p>card packs</p>,
  })
  expect(screen.getByText('switch')).toBeVisible()
  expect(screen.getByText('card packs')).toBeVisible()
  expect(screen.getByRole('region', { name: '充值视频卡' })).toBeVisible()
  expect(screen.queryAllByRole('radio')).toHaveLength(0)
  expect(screen.getByRole('button', { name: '订单历史' })).toBeVisible()
})
