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
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { NewUserBonusOffer } from '../components/new-user-bonus-offer'

vi.mock('@/lib/currency', () => ({
  formatBillingCurrencyFromUSD: (usd: number) => `$${usd.toFixed(2)}`,
}))

const now = () => Math.floor(Date.now() / 1000)

afterEach(() => {
  cleanup()
})

describe('NewUserBonusOffer', () => {
  it('shows the bonus, its cap and the time left while the offer runs', () => {
    render(
      <NewUserBonusOffer
        offer={{ percent: 20, max_bonus_usd: 10, ends_at: now() + 90 * 60 }}
      />
    )

    expect(
      screen.getByText('Your first top-up gets 20% extra credit, up to $10.00')
    ).toBeTruthy()
    expect(screen.getByText('1 h 30 min left')).toBeTruthy()
  })

  it('leaves out the cap when the bonus has none', () => {
    render(
      <NewUserBonusOffer
        offer={{ percent: 20, max_bonus_usd: 0, ends_at: now() + 3600 }}
      />
    )

    expect(
      screen.getByText('Your first top-up gets 20% extra credit')
    ).toBeTruthy()
  })

  it('renders nothing once the offer has ended or when there is none', () => {
    const { container } = render(
      <NewUserBonusOffer
        offer={{ percent: 20, max_bonus_usd: 10, ends_at: now() - 1 }}
      />
    )
    render(<NewUserBonusOffer offer={null} />, { container })

    expect(container.textContent).toBe('')
  })
})
