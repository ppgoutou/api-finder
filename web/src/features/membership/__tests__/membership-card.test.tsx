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
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { MembershipCard } from '../components/membership-card'
import { useVipCompare } from '../hooks/use-vip-compare'
import type { MembershipInfo } from '../types'

const membership = vi.hoisted(() => ({ current: undefined as unknown }))
vi.mock('../hooks/use-membership', () => ({
  useMembership: () => ({ data: membership.current }),
}))

const standard: MembershipInfo = {
  enabled: true,
  total_threshold_quota: 500_000_000,
  single_threshold_quota: 250_000_000,
  vip_price_rate: 0.85,
  standard_concurrency: 10,
  vip_concurrency: 100,
  signed_in: true,
  is_vip: false,
  paid_total_quota: 100_000_000,
  paid_single_quota: 100_000_000,
}
membership.current = standard

describe('membership card', () => {
  it('shows a standard user the progress toward VIP and a top-up button', async () => {
    const onTopUp = vi.fn()
    const user = userEvent.setup()
    render(<MembershipCard info={standard} onTopUp={onTopUp} />)

    expect(screen.getByText('Standard member')).toBeInTheDocument()
    expect(
      screen.getByRole('progressbar', { name: 'Progress toward VIP' })
    ).toHaveAttribute('aria-valuenow', '20')
    expect(screen.getByText('15% off every model')).toBeInTheDocument()
    expect(screen.getByText('High concurrency')).toBeInTheDocument()

    await user.click(
      screen.getByRole('button', { name: 'Top up and become VIP' })
    )
    expect(onTopUp).toHaveBeenCalledOnce()
  })

  it('shows a standard user the VIP concurrency next to their own', () => {
    render(<MembershipCard info={standard} />)

    const concurrency = screen.getByText('High concurrency').closest('li')
    expect(concurrency).toHaveTextContent('10 → 100')
  })

  it('hides the top-up button when the card has no top-up action', () => {
    render(<MembershipCard info={standard} />)

    expect(
      screen.queryByRole('button', { name: 'Top up and become VIP' })
    ).not.toBeInTheDocument()
  })

  it('opens the standard-vs-VIP comparison from the card', async () => {
    const user = userEvent.setup()
    render(<MembershipCard info={standard} />)

    await user.click(
      screen.getByRole('button', { name: /Compare VIP benefits/ })
    )
    expect(useVipCompare.getState()).toMatchObject({
      open: true,
      source: 'wallet-card',
    })
    useVipCompare.getState().closeCompare()
  })

  it('shows a VIP user the VIP support account instead of progress', () => {
    render(
      <MembershipCard
        info={{ ...standard, is_vip: true, vip_support_telegram: 'vip_desk' }}
      />
    )

    expect(screen.getByText('VIP member')).toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Open Telegram/ })).toHaveAttribute(
      'href',
      'https://t.me/vip_desk'
    )
  })

  it('opens all VIP benefits from the VIP card', async () => {
    const user = userEvent.setup()
    render(<MembershipCard info={{ ...standard, is_vip: true }} />)

    expect(screen.getByText('15%')).toBeInTheDocument()
    await user.click(
      screen.getByRole('button', { name: /See all VIP benefits/ })
    )
    expect(useVipCompare.getState()).toMatchObject({
      open: true,
      source: 'wallet-card-vip',
    })
    useVipCompare.getState().closeCompare()
  })

  it('leaves out the price saving when VIP prices are not lower', () => {
    render(<MembershipCard info={{ ...standard, vip_price_rate: 1 }} />)

    expect(screen.queryByText(/% off/)).not.toBeInTheDocument()
    expect(screen.getByText('24/7 dedicated support')).toBeInTheDocument()
  })
})
