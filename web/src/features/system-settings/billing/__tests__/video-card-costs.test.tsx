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
import { afterEach, describe, expect, test } from 'vitest'

import {
  VIDEO_CARD_COSTS_QUERY_KEY,
  type VideoCardCosts,
} from '@/features/video-cards/api'
import { formatLogQuota, formatPercent } from '@/lib/format'

import { VideoCardCostOverview } from '../video-card-costs'

const queryClients: QueryClient[] = []

function renderCosts(costs: Partial<VideoCardCosts>): void {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  queryClient.setQueryData(VIDEO_CARD_COSTS_QUERY_KEY, {
    success: true,
    data: { days: 90, models: [], packs: [], ...costs },
  })
  queryClients.push(queryClient)
  render(
    <QueryClientProvider client={queryClient}>
      <VideoCardCostOverview />
    </QueryClientProvider>
  )
}

const cost = (resolution: string, cards: number, supply: number | null) => ({
  model_name: 'model-a',
  resolution,
  tasks: cards,
  cards,
  paid_quota: 0,
  costed_cards: supply == null ? 0 : cards,
  supply_quota: supply ?? 0,
})

afterEach(() => {
  for (const queryClient of queryClients) queryClient.clear()
  queryClients.length = 0
})

describe('video card cost overview', () => {
  test('names a model once above its resolutions', () => {
    renderCosts({ models: [cost('720p', 2, 1000), cost('1080p', 1, 2000)] })

    expect(screen.getAllByText('model-a')).toHaveLength(1)
    const row = screen.getByText('720p').closest('tr')
    if (!row) throw new Error('the 720p row is missing')
    expect(within(row).getByText(formatLogQuota(500))).toBeInTheDocument()
  })

  test('prices each pack at the average cost of the cards with a known cost', () => {
    renderCosts({
      models: [
        cost('720p', 2, 1000),
        cost('1080p', 1, 2000),
        cost('4k', 5, null),
      ],
      packs: [{ cards: 10, price_usd: 4, quota: 20_000 }],
    })

    // 3,000 over 3 cards is 1,000 a card, half of the 2,000 it sells for.
    expect(
      screen.getByText((text) => text.includes(formatPercent(50)))
    ).toHaveTextContent('Pack of 10 for $4:')
    expect(screen.getByText('Unknown')).toBeInTheDocument()
    expect(
      screen.getByText((text) => text.startsWith('5 cards went to videos'))
    ).toBeInTheDocument()
  })

  test('says so when no video was paid for with cards', () => {
    renderCosts({})

    expect(
      screen.getByText('No video has been paid for with cards yet.')
    ).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })
})
