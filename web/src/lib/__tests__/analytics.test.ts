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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { trackPurchase, trackSignUp } from '@/lib/analytics'

const gtag = vi.fn()
const nowSeconds = () => Math.floor(Date.now() / 1000)

beforeEach(() => {
  ;(window as unknown as { gtag: typeof gtag }).gtag = gtag
})

afterEach(() => {
  gtag.mockReset()
  window.localStorage.clear()
  delete (window as unknown as { gtag?: typeof gtag }).gtag
})

describe('trackSignUp', () => {
  it('counts the first login of a new account once', () => {
    const user = { id: 7, created_at: nowSeconds() - 60 }
    trackSignUp(user, 'google')
    trackSignUp(user, 'google')
    expect(gtag).toHaveBeenCalledTimes(1)
    expect(gtag).toHaveBeenCalledWith('event', 'sign_up', { method: 'google' })
  })

  it('ignores logins of older accounts and payloads without created_at', () => {
    trackSignUp({ id: 8, created_at: nowSeconds() - 2 * 60 * 60 }, 'password')
    trackSignUp({ id: 9 }, 'password')
    expect(gtag).not.toHaveBeenCalled()
  })
})

describe('trackPurchase', () => {
  it('sends the credited quota as a USD value', () => {
    trackPurchase(2_500_000, 'online')
    expect(gtag).toHaveBeenCalledWith('event', 'purchase', {
      currency: 'USD',
      value: 5,
      payment_type: 'online',
    })
  })

  it('sends nothing when no credit arrived', () => {
    trackPurchase(0, 'online')
    expect(gtag).not.toHaveBeenCalled()
  })
})
