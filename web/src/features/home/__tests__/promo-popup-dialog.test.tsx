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
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { PromoPopup } from '../components/promo-popup/promo-popup'

// The popup reads the page it is on from the router; tests set it here.
const route = vi.hoisted(() => ({ pathname: '/pricing' }))
vi.mock('@tanstack/react-router', () => ({
  useRouterState: (options: {
    select: (state: { location: { pathname: string } }) => unknown
  }) => options.select({ location: { pathname: route.pathname } }),
}))

// Tests open the popup at once unless they set a delay to wait out.
const delay = vi.hoisted(() => ({ ms: 0 }))
vi.mock('../lib/promo-popup', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/promo-popup')>()),
  get PROMO_POPUP_DELAY_MS() {
    return delay.ms
  },
}))

const SETTINGS = JSON.stringify({
  enabled: true,
  cards: [
    {
      kind: 'model',
      title: 'Video model sale',
      model_name: 'Seedance 2.5',
      sale_price: '¥0.10',
      original_price: '¥0.20',
      unit: '/s',
    },
    {
      kind: 'recharge',
      description: 'Bonus credit arrives with the top-up.',
      tiers: [{ pay: '¥100', bonus: '¥10' }],
    },
    {
      kind: 'list',
      title: 'Seedance sale',
      description: 'Prices compared with official rates.',
      deals: [
        {
          model_name: 'Wan 3.0',
          sale_price: '¥0.15',
          original_price: '¥0.20',
          unit: '/s',
        },
      ],
    },
  ],
})

function mockSettings(value: string) {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: value },
  })
}

const LIVE_SETTINGS = JSON.stringify({
  enabled: true,
  cards: [
    {
      kind: 'model',
      model_name: 'Seedance 2.5',
      sale_price: 'stored price',
      original_price: 'stored original',
      unit: '/s',
      auto_price: true,
      price_option: '',
    },
  ],
})

function renderPopup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <PromoPopup />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  localStorage.clear()
  route.pathname = '/pricing'
  delay.ms = 0
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    }))
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('promo popup live prices', () => {
  it('shows the current price once loaded when a card follows its model', async () => {
    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url === '/api/pricing') {
        return {
          data: {
            success: true,
            vendors: [],
            group_ratio: { default: 1 },
            data: [
              {
                id: 1,
                model_name: 'Seedance 2.5',
                quota_type: 1,
                model_price: 3,
                model_ratio: 1,
                completion_ratio: 1,
                enable_groups: ['default'],
              },
            ],
          },
        }
      }
      if (url === '/api/status') return { data: { success: true, data: {} } }
      return { data: { success: true, data: LIVE_SETTINGS } }
    })

    renderPopup()

    expect(await screen.findByText(/Seedance 2\.5/)).toBeInTheDocument()
    expect(screen.queryByText(/stored price/)).not.toBeInTheDocument()
    expect(screen.getByText('$3')).toBeInTheDocument()
  })
})

describe('promo popup single-model deals', () => {
  it('names a deals card for one model once and tabs it by that model', async () => {
    mockSettings(
      JSON.stringify({
        enabled: true,
        cards: [
          {
            kind: 'list',
            title: 'PixVerse V7 is live',
            deals: [
              {
                model_name: 'PixVerse V7',
                sale_price: '¥0.16',
                unit: '/s · 480p',
              },
              {
                model_name: 'PixVerse V7',
                sale_price: '¥0.21',
                unit: '/s · 720p',
              },
            ],
          },
          { kind: 'recharge', tiers: [{ pay: '¥100', bonus: '¥10' }] },
        ],
      })
    )
    renderPopup()

    const dialog = await screen.findByRole('dialog')
    const names = within(dialog).getAllByText('PixVerse V7', {
      selector: 'span',
    })
    // Once in the card, once on its tab.
    expect(names).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'PixVerse V7' })).toHaveAttribute(
      'aria-current',
      'true'
    )
    expect(screen.getByText('480p')).toBeVisible()
    expect(screen.getByText('720p')).toBeVisible()
    expect(screen.getByText('Lowest')).toBeVisible()
  })
})

describe('home promotion popup', () => {
  it('stays closed when no popup is configured', async () => {
    mockSettings('')
    renderPopup()

    await waitFor(() => expect(api.get).toHaveBeenCalled())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('moves between cards with the arrows and wraps around', async () => {
    const user = userEvent.setup()
    mockSettings(SETTINGS)
    renderPopup()

    expect(
      await screen.findByRole('heading', { name: 'Video model sale' })
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Next offer' }))
    expect(
      screen.getByText('Bonus credit arrives with the top-up.')
    ).toBeVisible()
    expect(
      screen.queryByRole('heading', { name: 'Video model sale' })
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Previous offer' }))
    await user.click(screen.getByRole('button', { name: 'Previous offer' }))
    expect(screen.getByRole('link', { name: 'View all deals' })).toBeVisible()
  })

  it('marks the tab of the shown card and opens a card from its tab', async () => {
    const user = userEvent.setup()
    mockSettings(SETTINGS)
    renderPopup()

    const tab = await screen.findByRole('button', { name: 'Seedance 2.5' })
    expect(tab).toHaveAttribute('aria-current', 'true')

    await user.click(screen.getByRole('button', { name: 'Top-up offer' }))

    expect(tab).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('link', { name: 'Top up now' })).toHaveAttribute(
      'href',
      '/wallet'
    )
  })

  it('tabs a list card by its first model and shows its title and description', async () => {
    const user = userEvent.setup()
    mockSettings(SETTINGS)
    renderPopup()

    await user.click(await screen.findByRole('button', { name: 'Wan 3.0' }))

    expect(screen.getByRole('heading', { name: 'Seedance sale' })).toBeVisible()
    expect(
      screen.getByText('Prices compared with official rates.')
    ).toBeVisible()
  })

  it('shows the admin title of a recharge card as its headline', async () => {
    mockSettings(
      JSON.stringify({
        enabled: true,
        cards: [
          {
            kind: 'recharge',
            title: 'Top up $500, get VIP',
            tiers: [{ pay: '$500', bonus: 'VIP' }],
          },
        ],
      })
    )
    renderPopup()

    expect(
      await screen.findByRole('heading', { name: 'Top up $500, get VIP' })
    ).toBeVisible()
    expect(screen.queryByText('Pay $500, get VIP free')).not.toBeInTheDocument()
  })

  it('keeps the line break the admin typed in a recharge title', async () => {
    const title = 'Top up $500 for VIP\n8% off everything'
    mockSettings(
      JSON.stringify({
        enabled: true,
        cards: [
          {
            kind: 'recharge',
            title,
            tiers: [{ pay: '$500', bonus: 'VIP' }],
          },
        ],
      })
    )
    renderPopup()

    const heading = await screen.findByRole('heading', {
      name: (name) =>
        name.replaceAll(/\s+/g, ' ') ===
        'Top up $500 for VIP 8% off everything',
    })
    expect(heading.textContent).toBe(title)
    expect(heading).toHaveClass('whitespace-pre-line')
  })

  it('shows every line of a recharge description without clamping', async () => {
    const description = 'Line one\nLine two\nLine three'
    mockSettings(
      JSON.stringify({
        enabled: true,
        cards: [
          {
            kind: 'recharge',
            description,
            tiers: [{ pay: '$500', bonus: 'VIP' }],
          },
        ],
      })
    )
    renderPopup()

    const text = await screen.findByText(
      (_content, element) =>
        element?.tagName === 'P' && element.textContent === description
    )
    expect(text).not.toHaveClass('line-clamp-2')
    expect(text.parentElement).toHaveClass('overflow-y-auto')
  })

  it('keeps the line breaks the admin typed in a description', async () => {
    const description = 'Seedance (F) at 39% of list\nOfficial channel at 75%'
    mockSettings(
      JSON.stringify({
        enabled: true,
        cards: [
          {
            kind: 'list',
            title: 'Seedance sale',
            description,
            deals: [{ model_name: 'Seedance 2.0', sale_price: '¥0.39' }],
          },
        ],
      })
    )
    renderPopup()

    const text = await screen.findByText(
      (_content, element) =>
        element?.tagName === 'P' && element.textContent === description
    )
    expect(text).toHaveClass('whitespace-pre-line')
  })

  it('hides the arrows and tabs for a single card', async () => {
    mockSettings(
      JSON.stringify({
        enabled: true,
        cards: [JSON.parse(SETTINGS).cards[0]],
      })
    )
    renderPopup()

    await screen.findByRole('dialog')
    expect(
      screen.queryByRole('button', { name: 'Next offer' })
    ).not.toBeInTheDocument()
  })

  it('stops showing once the default limit of one a day is reached', async () => {
    const user = userEvent.setup()
    mockSettings(SETTINGS)
    const first = renderPopup()

    await screen.findByRole('dialog')
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
    first.unmount()
    renderPopup()

    await waitFor(() => expect(api.get).toHaveBeenCalled())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows up to the configured limit in the same browser', async () => {
    const user = userEvent.setup()
    mockSettings(JSON.stringify({ ...JSON.parse(SETTINGS), daily_limit: 2 }))

    const first = renderPopup()
    await screen.findByRole('dialog')
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
    first.unmount()

    const second = renderPopup()
    await screen.findByRole('dialog')
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
    second.unmount()

    renderPopup()
    await waitFor(() => expect(api.get).toHaveBeenCalled())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('stays closed after being turned off for today, whatever the limit', async () => {
    const user = userEvent.setup()
    mockSettings(JSON.stringify({ ...JSON.parse(SETTINGS), daily_limit: 5 }))
    const first = renderPopup()

    await screen.findByRole('dialog')
    await user.click(
      screen.getByRole('checkbox', { name: "Don't show again today" })
    )
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
    first.unmount()
    renderPopup()

    await waitFor(() => expect(api.get).toHaveBeenCalled())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows again the next day after being turned off', async () => {
    localStorage.setItem('promo-popup-dismissed-day', '2000-01-01')
    localStorage.setItem(
      'promo-popup-views',
      JSON.stringify({ day: '2000-01-01', count: 9 })
    )
    mockSettings(SETTINGS)
    renderPopup()

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })
})

describe('VIP promotion card', () => {
  const VIP_SETTINGS = JSON.stringify({
    enabled: true,
    cards: [{ kind: 'vip' }],
  })
  const membershipOf = (isVip: boolean) => ({
    enabled: true,
    total_threshold_quota: 400_000_000,
    single_threshold_quota: 250_000_000,
    vip_price_rate: 0.85,
    standard_concurrency: 10,
    vip_concurrency: 100,
    signed_in: true,
    is_vip: isVip,
  })
  const mockVipApi = (isVip: boolean) =>
    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url === '/api/membership') {
        return { data: { success: true, data: membershipOf(isVip) } }
      }
      return { data: { success: true, data: VIP_SETTINGS } }
    })

  it('invites a standard member with the VIP saving and benefits', async () => {
    mockVipApi(false)
    renderPopup()

    expect(
      await screen.findByRole('heading', {
        name: 'Save 15% on every model as a VIP',
      })
    ).toBeInTheDocument()
    expect(screen.getByText('High concurrency')).toBeVisible()
    expect(
      screen.getByRole('link', { name: 'Learn about VIP' })
    ).toHaveAttribute('href', '/vip')
  })

  it('never shows the VIP card to a VIP member', async () => {
    mockVipApi(true)
    renderPopup()

    await waitFor(() => expect(api.get).toHaveBeenCalledWith('/api/membership'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('video cards promotion card', () => {
  const CARD_SETTINGS = JSON.stringify({
    enabled: true,
    cards: [
      { kind: 'video_cards' },
      { kind: 'recharge', tiers: [{ pay: '¥100', bonus: '¥10' }] },
    ],
  })
  const offer = {
    open: true,
    testing: false,
    pool: [
      { model: 'seedance-2.6-card', cards: 1 },
      { model: 'kling-4.5-card', cards: 0, resolution_cards: { '720p': 2 } },
    ],
    packs: [
      { cards: 19, price_cny: 68, price_usd: 10, quota: 5_000_000 },
      {
        cards: 38,
        price_cny: 136,
        price_usd: 20,
        quota: 10_000_000,
        new_user_bonus: 2,
        usdt_bonus: 3,
        recommended: true,
      },
    ],
    pay_methods: ['stripe', 'usdt'],
  }
  const mockCardApi = (cards: object) =>
    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url === '/api/status') {
        return { data: { success: true, data: { video_cards_open: true } } }
      }
      if (url === '/api/video-cards') {
        return { data: { success: true, data: cards } }
      }
      return { data: { success: true, data: CARD_SETTINGS } }
    })

  it('shows a visitor how many models a card plays and what each pack brings', async () => {
    mockCardApi(offer)
    renderPopup()

    expect(
      await screen.findByRole('heading', {
        name: 'One card plays 2 video models',
      })
    ).toBeVisible()
    const packs = within(
      document.querySelector('[data-slot="promo-card-packs"]') as HTMLElement
    ).getAllByRole('listitem')
    expect(packs).toHaveLength(2)
    expect(within(packs[0]).queryByText(/extra/)).not.toBeInTheDocument()
    expect(within(packs[1]).getByText('+5 extra')).toBeVisible()
    expect(within(packs[1]).getByText('Recommended')).toBeVisible()
    expect(
      screen.getByText('Extra cards on your first payment and with USDT')
    ).toBeVisible()
    expect(
      screen.getByRole('link', { name: 'Get video cards' })
    ).toHaveAttribute('href', '/video-cards')
  })

  it('leaves the card out for an account outside the card pool', async () => {
    mockCardApi({ open: false })
    renderPopup()

    expect(
      await screen.findByRole('heading', { name: 'Pay ¥100, get ¥10 free' })
    ).toBeVisible()
    expect(
      screen.queryByRole('heading', { name: /One card plays/ })
    ).not.toBeInTheDocument()
  })
})

describe('promo popup entry page', () => {
  it('waits until the visitor scrolls past the first screen, counting the view only then', async () => {
    delay.ms = 60_000
    mockSettings(SETTINGS)
    renderPopup()
    await waitFor(() => expect(api.get).toHaveBeenCalled())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    // The site status keeps its own snapshot there; the view is not counted yet.
    expect(localStorage.getItem('promo-popup-views')).toBeNull()

    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(window.innerHeight + 1)
    await waitFor(() => {
      window.dispatchEvent(new Event('scroll'))
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    })
    expect(localStorage.getItem('promo-popup-views')).not.toBeNull()
  })

  it('opens on the first page of a visit that is not the home page', async () => {
    route.pathname = '/video-api/seedance'
    mockSettings(SETTINGS)
    renderPopup()

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  it('waits on the sign-in page and opens on the next page', async () => {
    route.pathname = '/sign-in'
    mockSettings(SETTINGS)
    const view = renderPopup()
    await waitFor(() => expect(api.get).toHaveBeenCalled())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    route.pathname = '/dashboard'
    view.rerender(
      <QueryClientProvider client={new QueryClient()}>
        <PromoPopup />
      </QueryClientProvider>
    )

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })
})

describe('promo popup model cover', () => {
  it('shows the model square cover of the card model behind the header', async () => {
    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url === '/api/pricing') {
        return {
          data: {
            success: true,
            vendors: [],
            group_ratio: { default: 1 },
            data: [],
            categories: [
              { id: 1, name: 'Seedance 2.5', models: ['Seedance 2.5'] },
            ],
          },
        }
      }
      return {
        data: {
          success: true,
          data: JSON.stringify({
            enabled: true,
            cards: [JSON.parse(SETTINGS).cards[0]],
          }),
        },
      }
    })
    renderPopup()

    const dialog = await screen.findByRole('dialog')
    await waitFor(() =>
      expect(dialog.querySelector('[data-slot="promo-cover"]')).toHaveAttribute(
        'src',
        '/pricing-covers/seedance-2-5.svg'
      )
    )
  })
})

describe('promo popup deals of several models', () => {
  it('names each model once when it has several price options', async () => {
    mockSettings(
      JSON.stringify({
        enabled: true,
        cards: [
          {
            kind: 'list',
            title: 'Seedance 2.6 is live',
            deals: [
              {
                model_name: 'Seedance 2.6',
                sale_price: '¥0.55',
                price_option: '720p',
              },
              {
                model_name: 'Seedance 2.6',
                sale_price: '¥1.35',
                price_option: '1080p',
              },
              {
                model_name: 'Seedance 2.6 Flash',
                sale_price: '¥0.10',
                price_option: '720p',
              },
              {
                model_name: 'Seedance 2.6 Flash',
                sale_price: '¥0.39',
                price_option: '1080p',
              },
            ],
          },
        ],
      })
    )
    renderPopup()

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getAllByText('Seedance 2.6')).toHaveLength(1)
    expect(within(dialog).getAllByText('Seedance 2.6 Flash')).toHaveLength(1)
    expect(within(dialog).getAllByText('720p')).toHaveLength(2)
    expect(within(dialog).getByText('¥1.35')).toBeVisible()
  })
})
