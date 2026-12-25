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
import type { ReactNode } from 'react'
import { beforeEach, expect, test, vi } from 'vitest'

import { ProductCompare } from '../components/product-compare'
import { ProductSwitch } from '../components/product-switch'
import { WalletProducts } from '../components/wallet-products'

const cards = vi.hoisted(() => ({
  open: true,
  cards: 12,
  batches: [],
  pool: [
    { model: 'flat-a', cards: 0, resolution_cards: { '720p': 1, '4k': 0 } },
    { model: 'flat-b', cards: 2 },
  ],
}))
vi.mock('../hooks/use-video-cards', () => ({ useVideoCards: () => cards }))
vi.mock('@/features/video-studio/hooks/use-studio-models', () => ({
  useStudioModels: () => [
    { name: 'flat-a', label: 'MAGI-2 Flat' },
    { name: 'flat-b', label: 'MAGI-2 Stable' },
  ],
}))
vi.mock('@tanstack/react-router', () => ({
  Link: (props: { to: string; children?: ReactNode }) => (
    <a {...props} href={props.to}>
      {props.children}
    </a>
  ),
}))

beforeEach(() => {
  cards.open = true
})

test('an account outside the card pool sees neither product switch nor panels', () => {
  cards.open = false
  render(
    <>
      <ProductSwitch value='standard' />
      <WalletProducts quota={1} onRedeem={() => {}} />
    </>
  )
  expect(screen.queryByRole('group')).not.toBeInTheDocument()
  expect(screen.queryByText('Fun video cards')).not.toBeInTheDocument()
})

test('on a page the tiles link to each product and mark the one shown', () => {
  render(<ProductSwitch value='cards' />)
  expect(screen.getByRole('link', { name: /Model Square/ })).toHaveAttribute(
    'href',
    '/pricing'
  )
  const current = screen.getByRole('link', { name: /Fun video cards/ })
  expect(current).toHaveAttribute('href', '/video-cards')
  expect(current).toHaveAttribute('aria-current', 'page')
  expect(current).toHaveTextContent('from 1 per video')
})

test('in the studio a tile changes the product, and the shown one does nothing', async () => {
  const onChange = vi.fn()
  render(<ProductSwitch value='standard' onChange={onChange} />)
  await userEvent.click(screen.getByRole('button', { name: /Model Square/ }))
  expect(onChange).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: /Fun video/ }))
  expect(onChange).toHaveBeenCalledWith('cards')
})

test('in the studio each tile shows what there is to spend on its product', () => {
  render(
    <ProductSwitch
      value='cards'
      onChange={() => {}}
      funds={{ standard: '$12.40', cards: '12' }}
    />
  )
  expect(
    screen.getByRole('button', { name: /Model Square/ })
  ).toHaveTextContent('$12.40')
  expect(screen.getByRole('button', { name: /Fun video/ })).toHaveTextContent(
    /12$/
  )
})

test('the wallet names each model of the pool once, by its official name', () => {
  render(<WalletProducts quota={1} onRedeem={() => {}} />)
  expect(screen.getByText('Fun video card models: MAGI-2')).toBeInTheDocument()
})

test('each wallet card says what it pays for and what it does not', async () => {
  const onGetCards = vi.fn()
  render(
    <WalletProducts quota={1} onRedeem={() => {}} onGetCards={onGetCards} />
  )
  const balance = screen.getByRole('region', { name: 'Balance' })
  expect(balance).toHaveTextContent('Standard models: video, image and chat')
  expect(balance).toHaveTextContent('Does not pay for fun video card models')
  const held = screen.getByRole('region', { name: 'Fun video cards' })
  expect(held).toHaveTextContent('12 cards')
  expect(held).toHaveTextContent('cannot be turned into balance')
  // The packs are on the same page.
  await userEvent.click(screen.getByRole('button', { name: 'Get cards' }))
  expect(onGetCards).toHaveBeenCalledOnce()
})

test('the comparison says for both products what a failed video and time do', () => {
  render(<ProductCompare pool={cards.pool} validDays={30} canBuy />)
  const failed = screen.getByRole('row', { name: /When a video fails/ })
  expect(failed).toHaveTextContent('The charge goes back to your balance')
  expect(failed).toHaveTextContent('The cards come back')
  expect(
    screen.getByRole('row', { name: /How long it lasts/ })
  ).toHaveTextContent('30 days from purchase')
  expect(
    screen.getByRole('button', { name: 'Open Model Square' })
  ).toHaveAttribute('href', '/pricing')
  expect(
    screen.getByRole('button', { name: 'Get video cards' })
  ).toHaveAttribute('href', '/wallet')
})

test('the comparison offers no packs while none is on sale', () => {
  render(<ProductCompare pool={cards.pool} validDays={30} canBuy={false} />)
  expect(
    screen.queryByRole('button', { name: 'Get video cards' })
  ).not.toBeInTheDocument()
})
