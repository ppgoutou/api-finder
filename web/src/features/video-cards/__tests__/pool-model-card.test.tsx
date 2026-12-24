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
import { render, screen, within } from '@testing-library/react'
import { expect, test, vi } from 'vitest'

import type { StudioModel } from '@/features/video-studio/constants'

import type { VideoCardPoolItem } from '../api'
import { PoolModelCard } from '../components/pool-model-card'

vi.mock('@/lib/api', () => ({ api: {} }))
vi.mock('@tanstack/react-router', () => ({
  Link: (props: {
    to: string
    search?: { model?: string }
    children?: React.ReactNode
  }) => (
    <a href={`${props.to}?model=${props.search?.model}`}>{props.children}</a>
  ),
}))

const item: VideoCardPoolItem = {
  model: 'seedance-2.5-flat',
  cards: 1,
  resolution_cards: { '1080p': 2, '4k': 0 },
}
const studio = {
  name: 'seedance-2.5-flat',
  label: 'Seedance 2.5 Flat',
  icon: 'Doubao.Color',
  resolutions: ['720p', '1080p', '4k'],
  duration: [4, 30],
  referenceLimits: { image: 30 },
} as unknown as StudioModel

test('a model on offer shows its official name, limits and cards per resolution', () => {
  render(<PoolModelCard item={item} studio={studio} />)

  const card = screen.getByRole('article', { name: 'Seedance 2.5' })
  // On the card, and under it for where the card is too small to print on.
  expect(within(card).getByText('ByteDance')).toBeInTheDocument()
  expect(within(card).getByText('4–30 s · Up to 30 images')).toBeInTheDocument()
  expect(within(card).getByText('4–30 s')).toBeInTheDocument()
  expect(
    within(card)
      .getAllByRole('listitem')
      .map((row) => row.textContent)
  ).toEqual(['720P1 cards', '1080P2 cards'])
  expect(
    within(card).getByRole('link', { name: 'Generate with it' })
  ).toHaveAttribute('href', '/video-studio?model=seedance-2.5-flat')
})

test('a model under maintenance cannot be opened', () => {
  render(
    <PoolModelCard item={item} studio={{ ...studio, unavailable: true }} />
  )

  expect(screen.queryByRole('link')).not.toBeInTheDocument()
  expect(
    screen.getByRole('button', { name: 'Under maintenance' })
  ).toBeDisabled()
})

test('a model the studio does not list is shown as not on offer', () => {
  render(<PoolModelCard item={item} />)

  expect(screen.queryByRole('link')).not.toBeInTheDocument()
  expect(
    screen.getByRole('button', { name: 'Not on offer right now' })
  ).toBeDisabled()
})
