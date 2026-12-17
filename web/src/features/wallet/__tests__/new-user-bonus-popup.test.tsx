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
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { NewUserBonusDialog } from '../components/new-user-bonus-popup'
import { countdownParts, formatCountdown } from '../lib/new-user-bonus'

vi.mock('@/lib/currency', () => ({
  formatBillingCurrencyFromUSD: (usd: number) => `$${usd}`,
}))

afterEach(() => {
  cleanup()
})

describe('NewUserBonusDialog', () => {
  it('shows the bonus, an example that earns all of it and a countdown', async () => {
    const onTopUp = vi.fn()
    render(
      <NewUserBonusDialog
        open
        offer={{
          percent: 10,
          max_bonus_usd: 20,
          ends_at: Math.floor(Date.now() / 1000) + 3600 + 61,
        }}
        onClose={() => {}}
        onTopUp={onTopUp}
      />
    )

    expect(screen.getByRole('heading').textContent).toBe(
      'First top-up bonus 10%'
    )
    expect(screen.getByText('Up to $20 extra')).toBeTruthy()
    expect(screen.getByText('Pay $100')).toBeTruthy()
    expect(screen.getByText('Get $110')).toBeTruthy()
    const timer = screen.getByRole('timer')
    expect(timer.textContent).toMatch(/^01Hrs:01Mins:0[01]Secs$/)

    await userEvent.click(
      screen.getByRole('button', { name: 'Top up now and claim it' })
    )
    expect(onTopUp).toHaveBeenCalled()
  })

  it('uses the amount that reaches a small cap as the example', () => {
    render(
      <NewUserBonusDialog
        open
        offer={{
          percent: 20,
          max_bonus_usd: 10,
          ends_at: Date.now() / 1000 + 60,
        }}
        onClose={() => {}}
        onTopUp={() => {}}
      />
    )

    expect(screen.getByText('Get $60')).toBeTruthy()
  })
})

describe('formatCountdown', () => {
  it('pads hours, minutes and seconds and stops at zero', () => {
    expect(formatCountdown(23 * 3600 + 5 * 60 + 9)).toBe('23:05:09')
    expect(formatCountdown(-5)).toBe('00:00:00')
    expect(countdownParts(22 * 3600 + 13 * 60 + 7)).toEqual({
      hours: 22,
      minutes: 13,
      seconds: 7,
    })
  })
})
