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
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useTurnstile } from '../use-turnstile'

const statusMock = vi.hoisted(() => ({
  status: { turnstile_check: true, turnstile_site_key: 'site-key' } as Record<
    string,
    unknown
  >,
}))

vi.mock('@/hooks/use-status', () => ({
  useStatus: () => ({ status: statusMock.status }),
}))

describe('useTurnstile token use', () => {
  beforeEach(() => {
    statusMock.status = { turnstile_check: true, turnstile_site_key: 'k' }
  })

  it('taking the token hands it out once and asks for a fresh widget', () => {
    const { result } = renderHook(() => useTurnstile())
    act(() => result.current.setTurnstileToken('token-1'))
    const keyBefore = result.current.turnstileWidgetKey

    let taken = ''
    act(() => {
      taken = result.current.takeTurnstileToken()
    })

    expect(taken).toBe('token-1')
    expect(result.current.turnstileToken).toBe('')
    expect(result.current.turnstileWidgetKey).not.toBe(keyBefore)
  })

  it('taking the token when the check is off keeps the widget as it is', () => {
    statusMock.status = { turnstile_check: false }
    const { result } = renderHook(() => useTurnstile())
    const keyBefore = result.current.turnstileWidgetKey

    let taken = 'unset'
    act(() => {
      taken = result.current.takeTurnstileToken()
    })

    expect(taken).toBe('')
    expect(result.current.turnstileWidgetKey).toBe(keyBefore)
  })
})
