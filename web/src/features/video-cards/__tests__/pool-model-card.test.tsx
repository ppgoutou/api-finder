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
import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, test, vi } from 'vitest'

import type { StudioModel } from '@/features/video-studio/constants'

import type { VideoCardPoolItem } from '../api'
import { PoolModelCard } from '../components/pool-model-card'
import { PoolModelGrid } from '../components/pool-model-grid'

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
  expect(within(card).getAllByText('4–30 s')).toHaveLength(2)
  expect(within(card).getByText('Up to 30 images')).toBeInTheDocument()
  expect(
    within(card)
      .getAllByRole('listitem')
      .map((row) => row.textContent)
  ).toEqual(['720P1 cards', '1080P2 cards'])
  expect(within(card).getByRole('link', { name: 'Generate' })).toHaveAttribute(
    'href',
    '/video-studio?model=seedance-2.5-flat'
  )
})

test('resolutions that take the same cards share a cell', () => {
  const cells = (
    resolutions: string[],
    resolutionCards: Record<string, number>
  ) => {
    const view = render(
      <PoolModelCard
        item={{ ...item, resolution_cards: resolutionCards }}
        studio={{ ...studio, resolutions }}
      />
    )
    const texts = screen.getAllByRole('listitem').map((row) => row.textContent)
    view.unmount()
    return texts
  }

  // Three in a row read as a range, two are named.
  expect(cells(['480p', '720p', '1080p', '4k'], { '4k': 3 })).toEqual([
    '480P–1080P1 cards',
    '4K3 cards',
  ])
  expect(cells(['480p', '720p', '1080p'], { '1080p': 3 })).toEqual([
    '480P / 720P1 cards',
    '1080P3 cards',
  ])
  // A range never covers a resolution that costs something else.
  expect(cells(['480p', '720p', '1080p', '4k'], { '720p': 2 })).toEqual([
    '480P / 1080P / 4K1 cards',
    '720P2 cards',
  ])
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

test('only the card the pointer is on plays its whole effect', () => {
  const { container } = render(
    <>
      <PoolModelCard item={item} studio={studio} />
      <PoolModelCard
        item={{ ...item, model: 'kling-4.5' }}
        studio={{ ...studio, name: 'kling-4.5', label: 'Kling 4.5' }}
      />
    </>
  )
  const [first, second] = screen.getAllByRole('heading')
  const active = () =>
    [...container.querySelectorAll('[data-active="true"]')].map(
      (card) => within(card as HTMLElement).getByRole('heading').textContent
    )
  expect(active()).toEqual([])

  fireEvent.pointerEnter(first, { pointerType: 'mouse' })
  expect(active()).toEqual(['Seedance 2.5'])
  fireEvent.pointerLeave(first, { pointerType: 'mouse' })
  expect(active()).toEqual([])

  // A finger lifts right after the tap: the effect goes on until the next one.
  fireEvent.pointerEnter(first, { pointerType: 'touch' })
  fireEvent.pointerLeave(first, { pointerType: 'touch' })
  expect(active()).toEqual(['Seedance 2.5'])
  fireEvent.pointerEnter(second, { pointerType: 'touch' })
  expect(active()).toEqual(['Kling 4.5'])
})

test('models still loading are blanks, not raw names that read as not on offer', () => {
  const view = render(<PoolModelGrid pool={[item]} studioModels={[]} />)

  expect(screen.getByRole('status')).toHaveTextContent('Loading...')
  expect(screen.queryByRole('article')).not.toBeInTheDocument()
  expect(screen.queryByText('Not on offer right now')).not.toBeInTheDocument()

  view.rerender(<PoolModelGrid pool={[item]} studioModels={[studio]} />)
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  expect(
    screen.getByRole('article', { name: 'Seedance 2.5' })
  ).toBeInTheDocument()
})

test('a model the studio does not have is not on offer once the others are in', () => {
  render(
    <PoolModelGrid
      pool={[item, { model: 'retired-card', cards: 1 }]}
      studioModels={[studio]}
    />
  )

  expect(
    screen.getByRole('button', { name: 'Not on offer right now' })
  ).toBeDisabled()
  expect(screen.getByRole('link', { name: 'Generate' })).toBeInTheDocument()
})
