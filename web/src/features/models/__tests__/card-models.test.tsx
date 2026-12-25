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
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import type {
  VideoCardPoolItem,
  VideoCardSettings,
} from '@/features/video-cards/api'
import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'
import { usePricingPreferencesStore } from '@/stores/pricing-preferences-store'

import { CardModelsSection } from '../components/card-models-section'
import { CardModelAddDialog } from '../components/dialogs/card-model-add-dialog'
import { ModelsProvider } from '../components/models-provider'

const SETTINGS: VideoCardSettings = {
  enabled: true,
  open_to_all: false,
  tester_user_ids: [],
  wallet_user_ids: [],
  stop_at_loss: true,
  // 5 yuan to the dollar, so a card brings in 5 yuan and no fee in USDT.
  cny_per_usd: 5,
  packs: [{ cards: 10, price_usd: 10 }],
  purchase_valid_days: 90,
  gift_valid_days: 30,
  pool: [
    { model: 'model-a', cards: 0, resolution_cards: { '720p': 1, '1080p': 2 } },
    { model: 'model-gone', cards: 1 },
  ],
  models: [
    {
      model: 'model-a',
      display_name: 'Seedance 2.5 Flat',
      resolutions: ['720p', '1080p', '4k'],
      costs: [
        { resolution: '720p', low_cny: 2, high_cny: 4 },
        { resolution: '1080p', low_cny: 5, high_cny: 5 },
      ],
      min_margin_percent: 25,
    },
    { model: 'model-b', resolutions: ['720p', '1080p'] },
  ],
}

let saved: VideoCardPoolItem[] | undefined
let settings: VideoCardSettings

function show(ui: React.ReactNode) {
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <RouterContextProvider router={router}>
        <ModelsProvider>{ui}</ModelsProvider>
      </RouterContextProvider>
    </QueryClientProvider>
  )
}

beforeEach(() => {
  saved = undefined
  settings = SETTINGS
  usePricingPreferencesStore.setState({ cardCurrency: 'CNY' })
  useAuthStore.getState().auth.setUser({ id: 1, username: 'admin', role: 100 })
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/video-card/settings') {
      return { data: { success: true, data: settings } }
    }
    if (url === '/api/models/lines') {
      return { data: { success: true, data: {} } }
    }
    return { data: { success: true, data: { items: [], total: 0 } } }
  })
  vi.spyOn(api, 'put').mockImplementation(async (_url, body) => {
    saved = (body as { pool: VideoCardPoolItem[] }).pool
    return { data: { success: true, data: SETTINGS } }
  })
})

describe('models paid with video cards', () => {
  test('names a model once and lists cost, cards and margin per resolution', async () => {
    show(<CardModelsSection />)

    expect(await screen.findAllByText('Seedance 2.5')).toHaveLength(1)
    const cells = (name: RegExp) =>
      within(screen.getByRole('row', { name }))
        .getAllByRole('cell')
        .map((cell) => cell.textContent)
    // 4 of 5 yuan leaves 20%, under the 25% the model must earn; 2 of 5 leaves
    // 60%. No payment fee is taken off.
    expect(cells(/720p/)).toEqual(expect.arrayContaining(['¥2.00 – ¥4.00']))
    expect(screen.getByText('20% – 60%')).toHaveClass('text-destructive')
    // 1080p takes two cards and still shows the cost of the video alone.
    expect(cells(/1080p/)).toEqual(expect.arrayContaining(['¥5.00']))
    expect(cells(/4k/)).toEqual(expect.arrayContaining(['Unknown', '-']))
    expect(screen.getByText('No longer sold per video')).toBeInTheDocument()
  })

  test('shows every amount in dollars once switched, with the same margins', async () => {
    const user = userEvent.setup()
    show(<CardModelsSection />)

    expect(await screen.findByText('A card brings in ¥5.00')).toBeVisible()
    expect(screen.getByText(/^¥50 for 10 cards/)).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Dollars ($)' }))
    expect(screen.getByRole('button', { name: 'Dollars ($)' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(screen.getByText('A card brings in $1.00')).toBeVisible()
    expect(screen.getByText(/^\$10 for 10 cards/)).toBeVisible()
    expect(screen.getByText('$0.40 – $0.80')).toBeVisible()
    expect(screen.getByText('20% – 60%')).toBeVisible()
  })

  test('saves changed card counts together and leaves the rest alone', async () => {
    const user = userEvent.setup()
    show(<CardModelsSection />)

    const save = await screen.findByRole('button', {
      name: 'Save cards per video',
    })
    expect(save).toBeDisabled()
    await user.click(screen.getByRole('combobox', { name: 'model-a 720p' }))
    await user.click(await screen.findByRole('option', { name: '3 cards' }))
    expect(screen.getByRole('status')).toHaveTextContent('1 changes not saved')
    await user.click(save)

    await waitFor(() =>
      expect(saved).toEqual([
        {
          model: 'model-a',
          cards: 0,
          resolution_cards: { '720p': 3, '1080p': 2, '4k': 0 },
        },
        { model: 'model-gone', cards: 1 },
      ])
    )
  })

  test('does not save a model left without a resolution on offer', async () => {
    const user = userEvent.setup()
    show(<CardModelsSection />)

    await user.click(
      await screen.findByRole('combobox', { name: 'model-gone Each video' })
    )
    await user.click(await screen.findByRole('option', { name: 'Not offered' }))

    expect(
      screen.getByRole('button', { name: 'Save cards per video' })
    ).toBeDisabled()
    expect(screen.getByRole('status')).toHaveTextContent('model-gone')
  })

  test('moves a model out only after a yes', async () => {
    const user = userEvent.setup()
    show(<CardModelsSection />)

    await user.click(
      await screen.findByRole('button', { name: 'Move model-gone out' })
    )
    const dialog = await screen.findByRole('alertdialog')
    expect(saved).toBeUndefined()
    await user.click(within(dialog).getByRole('button', { name: 'Move out' }))

    await waitFor(() =>
      expect(saved?.map((item) => item.model)).toEqual(['model-a'])
    )
  })

  test('adds a model that is not paid with cards yet, at one card a video', async () => {
    const user = userEvent.setup()
    show(<CardModelAddDialog onClose={vi.fn()} />)

    await user.click(await screen.findByRole('combobox', { name: 'Model' }))
    expect(screen.queryByRole('option', { name: /model-a/ })).toBeNull()
    await user.click(await screen.findByRole('option', { name: /model-b/ }))
    // Customers buy it already, so it cannot be kept for the testers.
    expect(
      screen.queryByRole('switch', { name: 'Testers only for now' })
    ).toBeNull()
    await user.click(screen.getByRole('combobox', { name: 'model-b 1080p' }))
    await user.click(await screen.findByRole('option', { name: '2 cards' }))
    await user.click(screen.getByRole('button', { name: 'Add model' }))

    await waitFor(() =>
      expect(saved).toEqual([
        ...SETTINGS.pool,
        {
          model: 'model-b',
          cards: 0,
          resolution_cards: { '720p': 1, '1080p': 2 },
        },
      ])
    )
  })

  test('starts a model named for video cards with the testers alone', async () => {
    const user = userEvent.setup()
    settings = {
      ...SETTINGS,
      models: [{ model: 'model-new-card', resolutions: ['720p', '1080p'] }],
    }
    show(<CardModelAddDialog onClose={vi.fn()} />)

    await user.click(await screen.findByRole('combobox', { name: 'Model' }))
    await user.click(
      await screen.findByRole('option', { name: /model-new-card/ })
    )
    await user.click(screen.getByRole('button', { name: 'Add model' }))

    await waitFor(() =>
      expect(saved).toEqual([
        ...SETTINGS.pool,
        {
          model: 'model-new-card',
          cards: 0,
          resolution_cards: { '720p': 1, '1080p': 1 },
          testers_only: true,
        },
      ])
    )
  })

  test('keeps a card model for testers only after a yes, and its cards as they are', async () => {
    const pool = [...SETTINGS.pool, { model: 'model-c-card', cards: 2 }]
    settings = { ...SETTINGS, pool }
    const user = userEvent.setup()
    show(<CardModelsSection />)

    await user.click(
      await screen.findByRole('switch', {
        name: 'Keep model-c-card for testers only',
      })
    )
    const dialog = await screen.findByRole('alertdialog')
    expect(saved).toBeUndefined()
    await user.click(
      within(dialog).getByRole('button', { name: 'Testers only' })
    )

    await waitFor(() =>
      expect(saved).toEqual([
        ...SETTINGS.pool,
        { ...pool[2], testers_only: true },
      ])
    )
  })

  test('has no testers switch for a model customers already buy, unless it is on', async () => {
    settings = {
      ...SETTINGS,
      pool: [SETTINGS.pool[0], { ...SETTINGS.pool[1], testers_only: true }],
    }
    show(<CardModelsSection />)

    expect(
      await screen.findByRole('switch', {
        name: 'Keep model-gone for testers only',
      })
    ).toBeChecked()
    expect(
      screen.getAllByRole('switch', { name: /testers only/ })
    ).toHaveLength(1)
  })

  test('has no testers switch once cards are open to everyone', async () => {
    settings = { ...SETTINGS, open_to_all: true }
    show(<CardModelsSection />)

    expect(await screen.findByText('Seedance 2.5')).toBeInTheDocument()
    expect(screen.queryByRole('switch', { name: /testers only/ })).toBeNull()
  })

  test('sets the cards of a model that joined before it went live', async () => {
    settings = {
      ...SETTINGS,
      pool: [
        ...SETTINGS.pool,
        { model: 'model-b', cards: 0, testers_only: true },
      ],
    }
    const user = userEvent.setup()
    show(<CardModelAddDialog modelName='model-b' onClose={vi.fn()} />)

    expect(
      await screen.findByRole('switch', { name: 'Testers only for now' })
    ).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(saved?.at(-1)).toEqual({
        model: 'model-b',
        cards: 0,
        resolution_cards: { '720p': 1, '1080p': 1 },
        testers_only: true,
      })
    )
  })

  test('lets other changes be saved while a model waits for its cards', async () => {
    settings = {
      ...SETTINGS,
      pool: [...SETTINGS.pool, { model: 'model-b', cards: 0 }],
    }
    const user = userEvent.setup()
    show(<CardModelsSection />)

    expect(
      await screen.findByText('Cards per video not set yet')
    ).toBeInTheDocument()
    await user.click(screen.getByRole('combobox', { name: 'model-a 720p' }))
    await user.click(await screen.findByRole('option', { name: '3 cards' }))
    expect(
      screen.getByRole('button', { name: 'Save cards per video' })
    ).toBeEnabled()
  })

  test('fills in the fewest cards that keep the margin a new model must earn', async () => {
    const user = userEvent.setup()
    settings = {
      ...SETTINGS,
      models: [
        {
          model: 'model-new-card',
          resolutions: ['720p', '1080p'],
          // A card brings in 5 yuan: one keeps 40% at 720p, and 1080p needs
          // three to keep 30%.
          costs: [
            { resolution: '720p', low_cny: 3, high_cny: 3 },
            { resolution: '1080p', low_cny: 9, high_cny: 9 },
          ],
          min_margin_percent: 30,
        },
      ],
    }
    show(<CardModelAddDialog onClose={vi.fn()} />)

    await user.click(await screen.findByRole('combobox', { name: 'Model' }))
    await user.click(
      await screen.findByRole('option', { name: /model-new-card/ })
    )
    await user.click(screen.getByRole('button', { name: 'Add model' }))

    await waitFor(() =>
      expect(saved).toEqual([
        ...SETTINGS.pool,
        {
          model: 'model-new-card',
          cards: 0,
          resolution_cards: { '720p': 1, '1080p': 3 },
          testers_only: true,
        },
      ])
    )
  })

  test('sums up the models and opens the tested ones to everyone after a yes', async () => {
    const user = userEvent.setup()
    settings = {
      ...SETTINGS,
      pool: [
        ...SETTINGS.pool,
        { model: 'model-new-card', cards: 1, testers_only: true },
        { model: 'model-wait-card', cards: 0, testers_only: true },
      ],
    }
    show(<CardModelsSection />)

    expect(
      await screen.findByText(
        '4 models · 2 for testers only · 1 without cards set · 0 with issues to handle'
      )
    ).toBeVisible()
    await user.click(
      screen.getByRole('button', {
        name: 'Open 1 tested models to everyone',
      })
    )
    await user.click(screen.getByRole('button', { name: 'Show to everyone' }))

    await waitFor(() =>
      expect(saved).toEqual([
        ...SETTINGS.pool,
        { model: 'model-new-card', cards: 1, testers_only: false },
        { model: 'model-wait-card', cards: 0, testers_only: true },
      ])
    )
  })
})
