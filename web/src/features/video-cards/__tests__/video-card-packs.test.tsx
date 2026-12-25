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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test, vi } from 'vitest'

import { redeemTopupCode } from '@/features/wallet/api'
import { useAuthStore } from '@/stores/auth-store'

import {
  getVideoCardLogs,
  getVideoCardOffer,
  getVideoCards,
  purchaseVideoCards,
  type VideoCardBatch,
} from '../api'
import { VideoCardHistory } from '../components/video-card-history'
import { VideoCardPacks } from '../components/video-card-packs'
import { VideoCardReturnNotice } from '../components/video-card-return-notice'
import { readCardPurchase, rememberCardPurchase } from '../lib/card-purchase'
import { packStackLayers } from '../lib/pack-stack'

vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api')>()),
  getVideoCardLogs: vi.fn(),
  getVideoCardOffer: vi.fn(),
  getVideoCards: vi.fn(),
  purchaseVideoCards: vi.fn(),
}))
vi.mock('@/lib/api', () => ({ api: {} }))
const site = vi.hoisted(() => ({ status: { video_cards_open: false } }))
vi.mock('@/hooks/use-status', () => ({ useStatus: () => site }))
vi.mock('@/features/wallet/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/wallet/api')>()),
  redeemTopupCode: vi.fn(),
}))
vi.mock('@/features/pricing/hooks', () => ({
  useModelDisplayName: () => (name: string) => name,
}))

const batch = (
  id: number,
  source: VideoCardBatch['source']
): VideoCardBatch => ({
  id,
  source,
  web_only: false,
  total: 3,
  remaining: 3,
  expires_at: 1_800_000_000,
  created_at: 1_790_000_000,
})

function renderWithClient(ui: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

beforeEach(() => {
  vi.clearAllMocks()
  window.sessionStorage.clear()
  useAuthStore.getState().auth.setUser({ id: 7, username: 'tester' } as never)
  vi.mocked(getVideoCards).mockResolvedValue({
    success: true,
    data: {
      open: true,
      cards: 3,
      batches: [batch(4, 'gift')],
      packs: [
        {
          cards: 20,
          price_cny: 50,
          price_usd: 7.36,
          quota: 1_000_000,
          new_user_bonus: 3,
          usdt_bonus: 2,
        },
      ],
      pay_methods: ['stripe', 'usdt'],
      new_user_ends_at: Math.floor(Date.now() / 1000) + 3600,
      purchase_valid_days: 90,
    },
  })
})

test('a pack shows both extras and is paid for in USDT with the total said first', async () => {
  vi.mocked(purchaseVideoCards).mockResolvedValue({
    message: 'success',
    data: { pay_link: 'https://pay.test/checkout' },
  })
  const assign = vi.fn()
  vi.stubGlobal('location', { ...window.location, assign })
  const user = userEvent.setup()
  renderWithClient(<VideoCardPacks returnPage='wallet' />)

  expect(await screen.findByText('First payment')).toBeVisible()
  // 20 cards, 3 for a first payment and 2 for USDT.
  expect(screen.getByText('Most you can get').parentElement).toHaveTextContent(
    '25 cards'
  )
  await user.click(screen.getByRole('button', { name: /Stripe \/ USDT$/ }))
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).getByText(/Cards cannot be refunded/)).toBeVisible()
  // Stripe comes first: 20 cards and 3 for a first payment.
  expect(within(dialog).getByText('23 cards')).toBeVisible()
  await user.click(within(dialog).getByRole('radio', { name: /USDT/ }))
  expect(within(dialog).getByText('25 cards')).toBeVisible()
  await user.click(within(dialog).getByRole('button', { name: /^Pay/ }))

  await vi.waitFor(() =>
    expect(assign).toHaveBeenCalledWith('https://pay.test/checkout')
  )
  expect(purchaseVideoCards).toHaveBeenCalledWith({
    cards: 20,
    quota: 1_000_000,
    payment_method: 'usdt',
    return_page: 'wallet',
  })
  expect(readCardPurchase(Date.now())).toMatchObject({
    lastBatchId: 4,
    quota: 1_000_000,
  })
  vi.unstubAllGlobals()
})

test('a code from the shop is redeemed next to the packs and the cards reload', async () => {
  const data = (await getVideoCards()).data
  vi.mocked(getVideoCards).mockResolvedValue({
    success: true,
    data: {
      ...data,
      open: true,
      code_enabled: true,
      code_shop_url: 'https://shop.test/',
    },
  })
  vi.mocked(redeemTopupCode).mockResolvedValue({
    success: true,
    data: 0,
    video_cards: 20,
  })
  const user = userEvent.setup()
  renderWithClient(<VideoCardPacks returnPage='wallet' />)

  expect(
    await screen.findByRole('link', { name: /Buy redemption code/ })
  ).toHaveAttribute('href', 'https://shop.test/')
  const input = screen.getByLabelText('Enter redemption code')
  await user.type(input, ' code-1 ')
  vi.mocked(getVideoCards).mockClear()
  await user.click(screen.getByRole('button', { name: 'Redeem' }))

  await vi.waitFor(() => expect(getVideoCards).toHaveBeenCalled())
  expect(redeemTopupCode).toHaveBeenCalledWith({ key: 'code-1' })
  expect(input).toHaveValue('')
})

test('a pack the shop sells too is also paid for there, other shop products are listed below', async () => {
  const data = (await getVideoCards()).data
  vi.mocked(getVideoCards).mockResolvedValue({
    success: true,
    data: {
      ...data,
      open: true,
      code_enabled: true,
      code_shop_url: 'https://shop.test/',
      packs: [{ cards: 20, price_cny: 50, price_usd: 7.36, quota: 1_000_000 }],
      code_shop_items: [
        { price_cny: 50, cards: 20, url: 'https://shop.test/item/a' },
        { price_cny: 68, cards: 25, url: 'https://shop.test/item/b' },
      ],
    },
  })
  renderWithClient(<VideoCardPacks returnPage='wallet' />)

  expect(
    await screen.findByRole('button', { name: /Stripe \/ USDT$/ })
  ).toBeVisible()
  expect(
    screen.getByRole('link', { name: '¥50 WeChat / Alipay' })
  ).toHaveAttribute('href', 'https://shop.test/item/a')
  expect(screen.getByText('You get a code. Redeem it below.')).toBeVisible()
  expect(screen.getByRole('link', { name: /25 cards/ })).toHaveAttribute(
    'href',
    'https://shop.test/item/b'
  )
  expect(screen.queryByRole('link', { name: /20 cards/ })).toBeNull()
  expect(screen.queryByRole('link', { name: /Buy redemption code/ })).toBeNull()
})

test('a pack the shop does not sell says nothing about codes, and one that cannot be paid online is off', async () => {
  const data = (await getVideoCards()).data
  vi.mocked(getVideoCards).mockResolvedValue({
    success: true,
    data: {
      ...data,
      open: true,
      code_enabled: true,
      packs: [{ cards: 20, price_cny: 50, price_usd: 7.36, quota: 1_000_000 }],
      pay_methods: [],
    },
  })
  renderWithClient(<VideoCardPacks returnPage='wallet' />)

  expect(await screen.findByText('20 cards')).toBeVisible()
  expect(
    screen.getByText('Online payment is not available right now.')
  ).toBeVisible()
  expect(screen.queryByText('You get a code. Redeem it below.')).toBeNull()
  expect(screen.queryByRole('link', { name: /WeChat/ })).toBeNull()
  // The redeem button waits for a code; the pack's button has nothing to open.
  for (const button of screen.getAllByRole('button')) {
    expect(button).toBeDisabled()
  }
})

test('the way back waits for the bought cards, not for others', async () => {
  rememberCardPurchase([batch(4, 'gift')], 1_000_000)
  vi.mocked(getVideoCards).mockResolvedValue({
    success: true,
    data: {
      open: true,
      cards: 6,
      batches: [batch(4, 'gift'), batch(5, 'gift')],
    },
  })
  const view = renderWithClient(
    <VideoCardReturnNotice status='success' onDismiss={vi.fn()} />
  )
  expect(
    await screen.findByText('Payment received, confirming the credit')
  ).toBeVisible()
  view.unmount()

  vi.mocked(getVideoCards).mockResolvedValue({
    success: true,
    data: {
      open: true,
      cards: 31,
      batches: [{ ...batch(6, 'purchase'), total: 25, bonus: 5 }],
    },
  })
  renderWithClient(
    <VideoCardReturnNotice status='success' onDismiss={vi.fn()} />
  )
  expect(
    await screen.findByText(
      '25 video cards added to your account, 5 of them extra'
    )
  ).toBeVisible()
  expect(readCardPurchase(Date.now())).toBeNull()
})

test('the history signs cards that came in and went out, and pages on', async () => {
  const log = { batch_id: 1, ref: '', created_at: 1_790_000_000 }
  vi.mocked(getVideoCardLogs).mockImplementation(async (page) => ({
    success: true,
    data: {
      total: 12,
      items:
        page === 1
          ? [
              {
                ...log,
                id: 3,
                kind: 'refund',
                cards: 2,
                model_name: 'magi-2',
                resolution: '1080p',
              },
              {
                ...log,
                id: 2,
                kind: 'consume',
                cards: 2,
                model_name: 'magi-2',
                resolution: '1080p',
              },
            ]
          : [
              {
                ...log,
                id: 1,
                kind: 'grant',
                cards: 5,
                model_name: '',
                resolution: '',
              },
            ],
    },
  }))
  const user = userEvent.setup()
  renderWithClient(<VideoCardHistory />)

  const rows = await screen.findAllByRole('listitem')
  expect(rows[0]).toHaveTextContent('Cards returned · magi-2 · 1080P')
  expect(rows[0]).toHaveTextContent('+2 cards')
  expect(rows[1]).toHaveTextContent('Cards used · magi-2 · 1080P')
  expect(rows[1]).toHaveTextContent('-2 cards')

  await user.click(screen.getByRole('button', { name: 'Next page' }))
  expect(await screen.findByText('Cards received')).toBeVisible()
})

test('a bigger pack is drawn as a thicker pile, within what a tile can hold', () => {
  const layers = [1, 19, 38, 98, 200, 100_000].map(packStackLayers)
  expect(layers).toEqual([3, 5, 8, 14, 20, 22])
})

test('a visitor reads the offer once cards are open to everyone, not cards of their own', async () => {
  useAuthStore.getState().auth.setUser(null)
  site.status.video_cards_open = true
  vi.mocked(getVideoCardOffer).mockResolvedValue({
    success: true,
    data: {
      open: true,
      testing: false,
      packs: [{ cards: 20, price_cny: 50, price_usd: 7.36, quota: 1_000_000 }],
      pay_methods: ['stripe'],
      code_enabled: true,
    },
  })
  renderWithClient(<VideoCardPacks returnPage='wallet' />)

  expect(await screen.findByRole('button', { name: /Stripe$/ })).toBeVisible()
  expect(getVideoCards).not.toHaveBeenCalled()
  site.status.video_cards_open = false
})

test('a visitor asks for no packs while cards are in testing', () => {
  useAuthStore.getState().auth.setUser(null)
  renderWithClient(<VideoCardPacks returnPage='wallet' />)

  expect(getVideoCardOffer).not.toHaveBeenCalled()
  expect(screen.queryByRole('button', { name: /Stripe/ })).toBeNull()
})
