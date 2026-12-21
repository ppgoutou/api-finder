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
import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { NewYearCountdown } from '../components/new-year-countdown'
import { newYearCountdown } from '../lib/new-year-countdown'

afterEach(() => {
  vi.useRealTimers()
})

describe('newYearCountdown', () => {
  it('counts the days, hours, minutes and seconds left until 1 January', () => {
    expect(newYearCountdown(new Date(2026, 11, 21, 9, 27, 30))).toEqual({
      phase: 'counting',
      year: 2027,
      days: 10,
      hours: 14,
      minutes: 32,
      seconds: 30,
    })
  })

  it('reaches one second on the last second of the year', () => {
    expect(newYearCountdown(new Date(2026, 11, 31, 23, 59, 59))).toEqual({
      phase: 'counting',
      year: 2027,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 1,
    })
  })

  it.each([
    ['at midnight on 1 January', new Date(2027, 0, 1, 0, 0, 0)],
    ['later in January', new Date(2027, 0, 6, 18, 0, 0)],
  ])('celebrates the new year %s', (_label, now) => {
    expect(newYearCountdown(now)).toEqual({ phase: 'celebrating', year: 2027 })
  })
})

describe('NewYearCountdown', () => {
  it('ticks every second and wishes a happy new year once midnight passes', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 58))
    render(<NewYearCountdown />)

    const timer = screen.getByRole('timer', { name: 'Time left until 2027' })
    expect(timer).toHaveTextContent('02')

    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(timer).toHaveTextContent('01')

    act(() => {
      vi.advanceTimersByTime(2000)
    })
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
    expect(screen.getByText('Happy New Year 2027')).toBeVisible()
  })
})
