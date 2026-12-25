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
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import { SettingsPageProvider } from '../../components/settings-page-context'
import { WelcomeGiftSettingsSection } from '../welcome-gift-settings-section'

const PRIZES =
  '[{"kind":"vip","vip_days":1,"percent":40},{"kind":"vip","vip_days":7,"percent":10},{"kind":"credit","credit_cny":5,"percent":30}]'

function Fixture(props: {
  enabled: boolean
  startTime: number
  prizes: string
}) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  return (
    <>
      <div ref={setContainer} />
      <SettingsPageProvider actionsContainer={container}>
        <WelcomeGiftSettingsSection
          defaultValues={{
            enabled: props.enabled,
            startTime: props.startTime,
            endTime: 0,
            prizes: props.prizes,
            creditEmailDomains: 'gmail.com,qq.com',
            creditIPDays: 30,
            creditDailyCNY: 200,
            cardDailyLimit: 100,
            creditValidDays: 7,
            cardValidDays: 30,
          }}
        />
      </SettingsPageProvider>
    </>
  )
}

async function renderSettings(
  enabled: boolean,
  startTime: number,
  prizes = PRIZES
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <Fixture enabled={enabled} startTime={startTime} prizes={prizes} />
      ),
    }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  await screen.findByText('Welcome gift box')
}

function savedValue(key: string): string | undefined {
  const call = vi
    .mocked(api.put)
    .mock.calls.find(([, body]) => (body as { key: string }).key === key)
  return (call?.[1] as { value: string } | undefined)?.value
}

beforeEach(() => {
  vi.spyOn(api, 'put').mockResolvedValue({ data: { success: true } })
})
afterEach(() => {
  vi.restoreAllMocks()
})

test('the share the prizes leave out is shown as no prize', async () => {
  await renderSettings(true, 1_700_000_000)

  expect(
    screen.getByText('Prizes add up to 80%, so 20% of draws win nothing.')
  ).toBeInTheDocument()
})

test('chances over 100% show an error and are not saved', async () => {
  const user = userEvent.setup()
  await renderSettings(true, 1_700_000_000)

  const chances = screen.getAllByRole('spinbutton', { name: 'Chance (%)' })
  await user.clear(chances[0])
  await user.type(chances[0], '70')
  await user.click(
    screen.getByRole('button', { name: 'Save welcome gift settings' })
  )

  expect(
    await screen.findByText('The chances add up to more than 100%')
  ).toBeInTheDocument()
  expect(api.put).not.toHaveBeenCalled()
})

test('prizes saved with the old weight field load as percentages', async () => {
  await renderSettings(
    true,
    1_700_000_000,
    '[{"kind":"credit","credit_cny":5,"weight":25}]'
  )

  expect(screen.getByRole('spinbutton', { name: 'Chance (%)' })).toHaveValue(25)
})

test('turning the gift on without a start time starts it now', async () => {
  const user = userEvent.setup()
  await renderSettings(false, 0)
  const before = Math.floor(Date.now() / 1000)

  await user.click(screen.getByRole('switch'))
  await user.click(
    screen.getByRole('button', { name: 'Save welcome gift settings' })
  )

  await waitFor(() =>
    expect(savedValue('welcome_gift_setting.enabled')).toBe('true')
  )
  expect(
    Number(savedValue('welcome_gift_setting.start_time'))
  ).toBeGreaterThanOrEqual(before)
})

test('removing a prize saves the remaining prizes as JSON', async () => {
  const user = userEvent.setup()
  await renderSettings(true, 1_700_000_000)

  await user.click(screen.getAllByRole('button', { name: 'Remove prize' })[1])
  await user.click(
    screen.getByRole('button', { name: 'Save welcome gift settings' })
  )

  await waitFor(() =>
    expect(savedValue('welcome_gift_setting.prizes')).toBeDefined()
  )
  expect(JSON.parse(savedValue('welcome_gift_setting.prizes') ?? '')).toEqual([
    { kind: 'vip', vip_days: 1, credit_cny: 0, cards: 0, percent: 40 },
    { kind: 'credit', vip_days: 0, credit_cny: 5, cards: 0, percent: 30 },
  ])
  expect(savedValue('welcome_gift_setting.enabled')).toBeUndefined()
})

test('the credit rules sit in the gift section and save only what changed', async () => {
  const user = userEvent.setup()
  await renderSettings(true, 1_700_000_000)

  expect(
    screen.getByText('Who can win test credit or video cards')
  ).toBeInTheDocument()
  const domains = screen.getByRole('textbox', {
    name: 'Email domains that can win credit or video cards',
  })
  await user.clear(domains)
  await user.type(domains, 'gmail.com')
  const cap = screen.getByRole('spinbutton', {
    name: 'Credit handed out in 24 hours, at most (CNY)',
  })
  await user.clear(cap)
  await user.type(cap, '100')
  await user.click(
    screen.getByRole('button', { name: 'Save welcome gift settings' })
  )

  await waitFor(() => expect(api.put).toHaveBeenCalledTimes(2))
  expect(savedValue('welcome_gift_setting.credit_email_domains')).toBe(
    'gmail.com'
  )
  expect(savedValue('welcome_gift_setting.credit_daily_cny')).toBe('100')
})

test('a video cards prize loads with its count and saves it with the validity and daily limit', async () => {
  const user = userEvent.setup()
  await renderSettings(
    true,
    1_700_000_000,
    '[{"kind":"cards","cards":3,"percent":50}]'
  )

  const count = screen.getByRole('spinbutton', { name: 'Video cards (count)' })
  expect(count).toHaveValue(3)
  await user.clear(count)
  await user.type(count, '5')
  const fields: Array<[string, string]> = [
    ['Video cards handed out in 24 hours, at most', '60'],
    ['Test credit lasts (days)', '3'],
    ['Video cards last (days)', '14'],
  ]
  for (const [name, value] of fields) {
    const input = screen.getByRole('spinbutton', { name })
    await user.clear(input)
    await user.type(input, value)
  }
  await user.click(
    screen.getByRole('button', { name: 'Save welcome gift settings' })
  )

  await waitFor(() => expect(api.put).toHaveBeenCalledTimes(4))
  expect(JSON.parse(savedValue('welcome_gift_setting.prizes') ?? '')).toEqual([
    { kind: 'cards', vip_days: 0, credit_cny: 0, cards: 5, percent: 50 },
  ])
  expect(savedValue('welcome_gift_setting.card_daily_limit')).toBe('60')
  expect(savedValue('welcome_gift_setting.credit_valid_days')).toBe('3')
  expect(savedValue('welcome_gift_setting.card_valid_days')).toBe('14')
})

test('a fraction of a video card shows an error and is not saved', async () => {
  const user = userEvent.setup()
  await renderSettings(
    true,
    1_700_000_000,
    '[{"kind":"cards","cards":3,"percent":50}]'
  )

  const count = screen.getByRole('spinbutton', { name: 'Video cards (count)' })
  await user.clear(count)
  await user.type(count, '2.5')
  await user.click(
    screen.getByRole('button', { name: 'Save welcome gift settings' })
  )

  expect(
    await screen.findByText(
      'Enter a whole number of video cards, 10,000 at most'
    )
  ).toBeInTheDocument()
  expect(api.put).not.toHaveBeenCalled()
})
