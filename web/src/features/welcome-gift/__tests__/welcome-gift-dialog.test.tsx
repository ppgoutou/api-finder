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
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  GIFT_SHAKE_MS,
  WelcomeGiftDialog,
} from '../components/welcome-gift-dialog'
import type { WelcomeGiftPrize } from '../types'

function renderDialog(onDraw: () => Promise<WelcomeGiftPrize>) {
  const onUsePrize = vi.fn()
  render(
    <WelcomeGiftDialog
      open
      onDraw={onDraw}
      onClose={vi.fn()}
      onUsePrize={onUsePrize}
    />
  )
  return { onUsePrize }
}

describe('WelcomeGiftDialog', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows the drawn VIP prize only after the box has shaken', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const onDraw = vi.fn().mockResolvedValue({ kind: 'vip', days: 7 })
    const { onUsePrize } = renderDialog(onDraw)

    await user.click(screen.getByRole('button', { name: 'Open the gift box' }))
    expect(onDraw).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('7-day VIP')).not.toBeInTheDocument()

    await act(() => vi.advanceTimersByTimeAsync(GIFT_SHAKE_MS))
    expect(screen.getByText('7-day VIP')).toBeInTheDocument()

    await user.click(
      screen.getByRole('button', { name: 'Make my first video' })
    )
    expect(onUsePrize).toHaveBeenCalledWith({ kind: 'vip', days: 7 })
  })

  it('draws once when the box is tapped again while it opens', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const onDraw = vi.fn().mockResolvedValue({ kind: 'credit', amount: '¥5' })
    renderDialog(onDraw)

    const box = screen.getByRole('button', { name: 'Open the gift box' })
    await user.click(box)
    await user.click(box)
    await act(() => vi.advanceTimersByTimeAsync(GIFT_SHAKE_MS))

    expect(onDraw).toHaveBeenCalledTimes(1)
    expect(screen.getByText('¥5 test credit')).toBeInTheDocument()
  })

  it('tells the winner how long a credit prize lasts', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderDialog(
      vi.fn().mockResolvedValue({ kind: 'credit', amount: '¥5', validDays: 7 })
    )

    await user.click(screen.getByRole('button', { name: 'Open the gift box' }))
    await act(() => vi.advanceTimersByTimeAsync(GIFT_SHAKE_MS))

    expect(
      screen.getByText('The credit is in your wallet. Use it within 7 days.')
    ).toBeInTheDocument()
  })

  it('lets the box be tapped again when the draw fails', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const onDraw = vi.fn().mockRejectedValue(new Error('network'))
    renderDialog(onDraw)

    const box = screen.getByRole('button', { name: 'Open the gift box' })
    await user.click(box)
    await act(() => vi.advanceTimersByTimeAsync(GIFT_SHAKE_MS))

    expect(box).toBeEnabled()
    expect(screen.queryByText(/test credit$/)).not.toBeInTheDocument()
  })

  it('shows a no-prize result without a prize to use', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const onDraw = vi.fn().mockResolvedValue({ kind: 'none' })
    renderDialog(onDraw)

    await user.click(screen.getByRole('button', { name: 'Open the gift box' }))
    await act(() => vi.advanceTimersByTimeAsync(GIFT_SHAKE_MS))

    expect(screen.getByText('No prize this time')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Thanks for taking part' })
    ).toBeInTheDocument()
  })
})
