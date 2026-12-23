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
import type { ReactNode } from 'react'
import { beforeEach, expect, test, vi } from 'vitest'

import { getCurrencyDisplay } from '@/lib/currency'

import { BalanceCard } from '../balance-card'

const wallet = vi.hoisted(() => ({ quota: 0 }))
const videoCards = vi.hoisted(() => ({ open: false, cards: 0 }))

vi.mock('@tanstack/react-router', () => ({
  Link: (props: { to: string; children?: ReactNode }) => (
    <a href={props.to}>{props.children}</a>
  ),
}))

vi.mock('@/features/video-cards/hooks/use-video-cards', () => ({
  useVideoCards: () => videoCards,
}))

vi.mock('@/features/video-studio/hooks/use-studio-balance', () => ({
  useStudioBalance: () => ({
    quota: wallet.quota,
    shortfallUSD: null,
    refresh: vi.fn(),
  }),
}))

vi.mock('@/features/video-studio/hooks/use-typical-video-cost', () => ({
  useTypicalVideoCost: () => ({ costUSD: 0.5, resolution: '720P', seconds: 5 }),
}))

vi.mock('@/features/video-studio/hooks/use-starting-video-price', () => ({
  useStartingVideoPrice: () => ({
    label: '¥1.20',
    resolution: '480P',
    seconds: 5,
  }),
}))

beforeEach(() => {
  wallet.quota = 0
  Object.assign(videoCards, { open: false, cards: 0 })
})

test('a balance that pays for no video shows what the cheapest video costs', () => {
  render(<BalanceCard />)

  expect(
    screen.getByText('Videos from ¥1.20 each (480P, 5s)')
  ).toBeInTheDocument()
})

test('a balance that pays for videos shows how many instead of the starting price', () => {
  wallet.quota = getCurrencyDisplay().config.quotaPerUnit * 2
  render(<BalanceCard />)

  expect(screen.getByText('About 4 videos at 720P, 5s')).toBeInTheDocument()
  expect(screen.queryByText(/Videos from/)).not.toBeInTheDocument()
})

test('the cards held link to the plaza for an account in the card pool only', () => {
  const { rerender } = render(<BalanceCard />)
  expect(screen.queryByText(/video cards/)).not.toBeInTheDocument()

  Object.assign(videoCards, { open: true, cards: 12 })
  rerender(<BalanceCard />)
  expect(screen.getByRole('link', { name: '12 video cards' })).toHaveAttribute(
    'href',
    '/video-cards'
  )
})
