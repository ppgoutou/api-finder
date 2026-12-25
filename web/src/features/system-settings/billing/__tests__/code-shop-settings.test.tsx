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
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import { SettingsPageProvider } from '../../components/settings-page-context'
import { CodeShopSettingsSection } from '../code-shop-settings-section'

function Fixture() {
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  return (
    <>
      <div ref={setContainer} />
      <SettingsPageProvider actionsContainer={container}>
        <CodeShopSettingsSection stored='[{"price_cny":10,"cards":0,"url":"https://shop.test/item/a"}]' />
      </SettingsPageProvider>
    </>
  )
}

async function renderSettings() {
  const router = createRouter({
    routeTree: createRootRoute({ component: Fixture }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  await screen.findByRole('button', { name: /Add a product: Video card codes/ })
}

beforeEach(() => {
  vi.spyOn(api, 'put').mockResolvedValue({ data: { success: true } })
})
afterEach(() => {
  vi.restoreAllMocks()
})

test('a card product is saved with its cards, next to the balance ones', async () => {
  const user = userEvent.setup()
  await renderSettings()

  await user.click(
    screen.getByRole('button', { name: /Add a product: Video card codes/ })
  )
  await user.type(
    screen.getByLabelText('Price (yuan), Video card codes 1'),
    '68'
  )
  await user.type(
    screen.getByLabelText('Number of cards, Video card codes 1'),
    '19'
  )
  await user.click(screen.getByLabelText('Product link, Video card codes 1'))
  await user.paste('https://shop.test/item/b')
  await user.click(screen.getByRole('button', { name: 'Save Changes' }))

  await vi.waitFor(() => expect(api.put).toHaveBeenCalledTimes(1))
  const request = vi.mocked(api.put).mock.calls[0][1] as {
    key: string
    value: string
  }
  expect(request.key).toBe('code_shop_setting.items')
  expect(JSON.parse(request.value)).toEqual([
    { price_cny: 10, cards: 0, url: 'https://shop.test/item/a' },
    { price_cny: 68, cards: 19, url: 'https://shop.test/item/b' },
  ])
  await vi.waitFor(() =>
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeDisabled()
  )
})

test('a product without an https link is not saved', async () => {
  const user = userEvent.setup()
  await renderSettings()

  const link = screen.getByLabelText('Product link, Balance codes 1')
  await user.clear(link)
  await user.paste('javascript:alert(1)')
  await user.click(screen.getByRole('button', { name: 'Save Changes' }))

  expect(api.put).not.toHaveBeenCalled()
  expect(link).toHaveValue('javascript:alert(1)')
})
