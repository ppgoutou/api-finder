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
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { pricingOptions } from '@/features/model-pricing/pricing'
import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import { PartnerPricingSection } from '../components/partner-pricing-section'

const report = {
  groups: { bigco: { margin: 0.28, channel_group: 'default' } },
  group_names: ['bigco', 'default', 'solveladigital', 'vip'],
  supply: { 'image-a': { base_price: 0.036, tiers: null } },
  price_factor: 1.3,
}

function mockApi(groups: typeof report.groups = report.groups) {
  vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
    if (url === '/api/option/model_pricing') {
      return {
        data: {
          success: true,
          data: {
            entries: [
              {
                model_name: 'image-a',
                version: 'v1',
                configured: { ModelPrice: 0.05 },
              },
              {
                model_name: 'hand-priced',
                version: 'v1',
                configured: { ModelPrice: 0.2 },
              },
            ],
            options: pricingOptions({}),
            empty_version: 'empty',
          },
        },
      }
    }
    if (url === '/api/models/partner_pricing') {
      return { data: { success: true, data: { ...report, groups } } }
    }
    throw new Error(`unexpected GET ${url}`)
  })
  return vi
    .spyOn(api, 'put')
    .mockResolvedValue({ data: { success: true, data: report } })
}

function renderSection() {
  useAuthStore
    .getState()
    .auth.setUser({ id: 1, username: 'administrator', role: 100 })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <PartnerPricingSection />
    </QueryClientProvider>
  )
}

afterEach(() => {
  useAuthStore.getState().auth.setUser(null)
  vi.restoreAllMocks()
})

describe('PartnerPricingSection', () => {
  it('prices partners at supply over one minus the margin', async () => {
    mockApi()
    renderSection()

    expect(await screen.findByText('image-a')).toBeTruthy()
    // 0.036 / (1 - 0.28) = 0.05
    expect(screen.getByText('$0.0500/image')).toBeTruthy()
    // The site price: 0.036 × 1.3
    expect(screen.getByText('$0.0468/image')).toBeTruthy()
    // A model without a current supply price keeps the standard price.
    expect(screen.getByText('hand-priced')).toBeTruthy()
  })

  it('saves a model margin of its own', async () => {
    const put = mockApi()
    renderSection()

    const input = await screen.findByLabelText('Model margin (%)')
    await userEvent.type(input, '40')
    await userEvent.click(screen.getAllByRole('button', { name: 'Save' })[1])

    await waitFor(() => expect(put).toHaveBeenCalled())
    expect(put.mock.calls[0]).toEqual([
      '/api/models/partner_pricing',
      {
        group: 'bigco',
        pricing: {
          margin: 0.28,
          channel_group: 'default',
          models: { 'image-a': 0.4 },
        },
      },
    ])
  })
  it('moves a model to the standard price', async () => {
    const put = mockApi()
    renderSection()

    await userEvent.click(
      await screen.findByRole('button', { name: 'Use standard price' })
    )

    await waitFor(() => expect(put).toHaveBeenCalled())
    expect(put.mock.calls[0]).toEqual([
      '/api/models/partner_pricing',
      {
        group: 'bigco',
        pricing: {
          margin: 0.28,
          channel_group: 'default',
          standard_models: ['image-a'],
        },
      },
    ])
  })

  it('brings a model left at the standard price back to the partner price', async () => {
    const put = mockApi({
      bigco: {
        margin: 0.28,
        channel_group: 'default',
        standard_models: ['image-a'],
      },
    } as typeof report.groups)
    renderSection()

    expect(await screen.findByText('Left at the standard price')).toBeTruthy()
    expect(screen.queryByText('$0.0500/image')).toBeNull()
    await userEvent.click(
      screen.getByRole('button', { name: 'Back to partner price' })
    )

    await waitFor(() => expect(put).toHaveBeenCalled())
    expect(put.mock.calls[0][1]).toEqual({
      group: 'bigco',
      pricing: { margin: 0.28, channel_group: 'default', standard_models: [] },
    })
  })
})
