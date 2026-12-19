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
import { afterEach, describe, expect, it, vi } from 'vitest'

import { pricingOptions } from '@/features/model-pricing/pricing'
import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import { PartnerPricingSection } from '../components/partner-pricing-section'
import type { PartnerPricing } from '../types'

const report = {
  groups: {
    bigco: { margin: 0.28, channel_group: 'default' },
    smallco: { margin: 0.3, channel_group: 'default' },
  } as Record<string, PartnerPricing>,
  group_names: ['bigco', 'default', 'newco', 'smallco', 'vip'],
  user_counts: { bigco: 3, newco: 2 },
  live_models: { default: ['image-a', 'hand-priced'] },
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
              {
                model_name: 'not-on-sale',
                version: 'v1',
                configured: { ModelPrice: 0.3 },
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

async function openPartner(name: string) {
  await userEvent.click(
    await screen.findByRole('button', { name: new RegExp(`^${name}`) })
  )
}

/** Picks an item from a model's adjust price menu. */
async function adjust(modelName: string, item: string) {
  await userEvent.click(
    await screen.findByRole('button', { name: `${modelName} Adjust price` })
  )
  await userEvent.click(await screen.findByRole('menuitem', { name: item }))
}

async function confirmSave() {
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  const dialog = await screen.findByRole('alertdialog')
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Confirm and save' })
  )
  return dialog
}

describe('PartnerPricingSection', () => {
  it('lists every partner as its own card and opens one to show its prices', async () => {
    mockApi()
    renderSection()

    expect(await screen.findByRole('button', { name: /^bigco/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^smallco/ })).toBeTruthy()
    expect(screen.queryByText('image-a')).toBeNull()

    await openPartner('bigco')
    expect(await screen.findByText('image-a')).toBeTruthy()
    // 0.036 / (1 - 0.28) = 0.05
    expect(screen.getByText('$0.0500/image')).toBeTruthy()
    // The site price: 0.036 × 1.3
    expect(screen.getByText('$0.0468/image')).toBeTruthy()
    // A model without a current supply price keeps the standard price.
    expect(screen.getByText('hand-priced')).toBeTruthy()
    // A model no channel of the shared group sells is not listed at all.
    expect(screen.queryByText(/not-on-sale/)).toBeNull()
  })

  it('previews a changed partner price and saves it only after confirming', async () => {
    const bigco = {
      margin: 0.28,
      channel_group: 'default',
      prices: { 'image-a': { base_price: 0.05 } },
    }
    const put = mockApi({ ...report.groups, bigco })
    renderSection()
    await openPartner('bigco')

    const input = await screen.findByLabelText(
      'image-a Per image Partner price'
    )
    expect((input as HTMLInputElement).value).toBe('0.0500')
    await userEvent.clear(input)
    await userEvent.type(input, '0.06{Enter}')
    // The margin over the 0.036 supply price, shown before anything is saved.
    expect(screen.getByText('40.00%')).toBeTruthy()
    expect(put).not.toHaveBeenCalled()

    const dialog = await confirmSave()
    expect(within(dialog).getByText('image-a · Partner price')).toBeTruthy()
    expect(within(dialog).getByText('$0.0600/image')).toBeTruthy()

    await waitFor(() => expect(put).toHaveBeenCalled())
    expect(put.mock.calls[0][1]).toEqual({
      group: 'bigco',
      pricing: {
        margin: 0.28,
        channel_group: 'default',
        prices: { 'image-a': { base_price: 0.05, per_request: 0.01 } },
      },
      previous: bigco,
    })
  })

  it('gives one model its own minimum margin', async () => {
    const bigco = {
      margin: 0.28,
      channel_group: 'default',
      prices: { 'image-a': { base_price: 0.05 } },
    }
    const put = mockApi({ ...report.groups, bigco })
    renderSection()
    await openPartner('bigco')

    // Under the group's 28%, 0.04 is refused; under its own 5% it is taken.
    const floor = await screen.findByLabelText('image-a Minimum margin (%)')
    expect((floor as HTMLInputElement).placeholder).toBe('28')
    await userEvent.type(floor, '5{Enter}')
    const input = screen.getByLabelText('image-a Per image Partner price')
    await userEvent.clear(input)
    await userEvent.type(input, '0.04{Enter}')
    expect(screen.getByText('10.00%')).toBeTruthy()

    const dialog = await confirmSave()
    expect(within(dialog).getByText('image-a · Minimum margin')).toBeTruthy()
    await waitFor(() => expect(put).toHaveBeenCalled())
    expect(put.mock.calls[0][1]).toEqual({
      group: 'bigco',
      pricing: {
        margin: 0.28,
        channel_group: 'default',
        prices: { 'image-a': { base_price: 0.05, per_request: -0.01 } },
        floors: { 'image-a': 0.05 },
      },
      previous: bigco,
    })
  })

  it('refuses a partner price under the minimum margin', async () => {
    const bigco = {
      margin: 0.28,
      channel_group: 'default',
      prices: { 'image-a': { base_price: 0.05 } },
    }
    mockApi({ ...report.groups, bigco })
    renderSection()
    await openPartner('bigco')

    const input = await screen.findByLabelText(
      'image-a Per image Partner price'
    )
    await userEvent.clear(input)
    // 0.036 / 0.04 earns only 10%, under the 28% minimum.
    await userEvent.type(input, '0.04{Enter}')
    expect(screen.queryByText(/unsaved changes/)).toBeNull()
    expect(screen.getByText('28.00%')).toBeTruthy()
  })

  it('shows the margin of a price while it is typed, coloured against the minimum', async () => {
    const bigco = {
      margin: 0.28,
      channel_group: 'default',
      prices: { 'image-a': { base_price: 0.06 } },
    }
    mockApi({ ...report.groups, bigco })
    renderSection()
    await openPartner('bigco')

    // 0.036 / 0.06 earns 40%, above the 28% minimum.
    expect((await screen.findByText('40.00%')).className).toContain(
      'text-success'
    )
    const input = screen.getByLabelText('image-a Per image Partner price')
    await userEvent.clear(input)
    await userEvent.type(input, '0.05')
    expect(screen.getByText('28.00%').className).toContain('text-warning')
    await userEvent.clear(input)
    await userEvent.type(input, '0.045')
    expect(screen.getByText('20.00%').className).toContain('text-destructive')
  })

  it('sets a model to its minimum margin price from the adjust menu', async () => {
    const bigco = {
      margin: 0.28,
      channel_group: 'default',
      prices: { 'image-a': { base_price: 0.06 } },
    }
    const put = mockApi({ ...report.groups, bigco })
    renderSection()
    await openPartner('bigco')

    await adjust('image-a', 'Set to the minimum margin price')
    expect(screen.getByText('28.00%')).toBeTruthy()
    await confirmSave()
    await waitFor(() => expect(put).toHaveBeenCalled())
    expect(put.mock.calls[0][1]).toMatchObject({
      pricing: {
        prices: { 'image-a': { base_price: 0.06, per_request: -0.01 } },
      },
    })
  })

  it('leaves the minimum margin price out of the menu when the price is already there', async () => {
    mockApi()
    renderSection()
    await openPartner('bigco')

    await userEvent.click(
      await screen.findByRole('button', { name: 'image-a Adjust price' })
    )
    expect(
      await screen.findByRole('menuitem', {
        name: 'Change to the standard price',
      })
    ).toBeTruthy()
    expect(
      screen.queryByRole('menuitem', {
        name: 'Set to the minimum margin price',
      })
    ).toBeNull()
  })

  it('keeps one partner’s edits away from another partner', async () => {
    const put = mockApi()
    renderSection()
    await openPartner('bigco')

    await adjust('image-a', 'Change to the standard price')
    expect(screen.getByText('1 unsaved changes')).toBeTruthy()
    expect(
      (screen.getByRole('button', { name: /^smallco/ }) as HTMLButtonElement)
        .disabled
    ).toBe(true)

    await userEvent.click(
      screen.getByRole('button', { name: 'Discard changes' })
    )
    expect(put).not.toHaveBeenCalled()
    await openPartner('smallco')
    expect(await screen.findByText('$0.0514/image')).toBeTruthy()
  })

  it('moves a model to the standard price after confirming', async () => {
    const put = mockApi()
    renderSection()
    await openPartner('bigco')

    await adjust('image-a', 'Change to the standard price')
    await confirmSave()

    await waitFor(() => expect(put).toHaveBeenCalled())
    expect(put.mock.calls[0][1]).toEqual({
      group: 'bigco',
      pricing: {
        margin: 0.28,
        channel_group: 'default',
        standard_models: ['image-a'],
      },
      previous: { margin: 0.28, channel_group: 'default' },
    })
  })

  it('brings a model left at the standard price back to the partner price', async () => {
    const bigco = {
      margin: 0.28,
      channel_group: 'default',
      standard_models: ['image-a'],
    }
    const put = mockApi({ ...report.groups, bigco })
    renderSection()
    await openPartner('bigco')

    expect(await screen.findByText('Left at the standard price')).toBeTruthy()
    expect(screen.queryByText('$0.0500/image')).toBeNull()
    // Same columns as priced models: supply, standard, what the customer
    // pays (the standard price) and its margin, 1 − 0.036 / 0.0468.
    expect(screen.getByText('$0.0360/image')).toBeTruthy()
    expect(screen.getAllByText('$0.0468/image')).toHaveLength(2)
    expect(screen.getByText('23.08%')).toBeTruthy()
    await adjust('image-a', 'Set to the minimum margin price')
    await confirmSave()

    await waitFor(() => expect(put).toHaveBeenCalled())
    expect(put.mock.calls[0][1]).toEqual({
      group: 'bigco',
      pricing: {
        margin: 0.28,
        channel_group: 'default',
        models: { 'image-a': 0.28 },
      },
      previous: bigco,
    })
  })

  it('creates a new partner price only after confirming', async () => {
    const put = mockApi()
    renderSection()

    await userEvent.click(
      await screen.findByRole('button', { name: 'New partner price' })
    )
    await userEvent.click(await screen.findByText('Choose a group'))
    await userEvent.click(await screen.findByRole('option', { name: 'newco' }))
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))
    expect(put).not.toHaveBeenCalled()

    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText(/Its 2 users/)).toBeTruthy()
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Confirm and create' })
    )

    await waitFor(() => expect(put).toHaveBeenCalled())
    expect(put.mock.calls[0][1]).toEqual({
      group: 'newco',
      pricing: { margin: 0.28, channel_group: 'default' },
      previous: null,
    })
  })
})
