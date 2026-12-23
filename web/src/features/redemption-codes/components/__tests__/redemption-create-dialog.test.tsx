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
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'
import {
  DEFAULT_CURRENCY_CONFIG,
  useSystemConfigStore,
} from '@/stores/system-config-store'

import { redemptionCsvRow } from '../../lib'
import { RedemptionCreateDialog } from '../redemption-create-dialog'
import { RedemptionsProvider } from '../redemptions-provider'

type Download = { filename: string; blob: Blob }

function captureDownloads() {
  const downloads: Download[] = []
  let currentBlob: Blob
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, {
      createObjectURL: vi.fn((blob: Blob) => {
        currentBlob = blob
        return 'blob:redemption-export'
      }),
      revokeObjectURL: vi.fn(),
    })
  )
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    downloads.push({ filename: this.download, blob: currentBlob })
  })
  return downloads
}

function readDownload(download: Download): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => resolve(String(reader.result)), {
      once: true,
    })
    reader.addEventListener('error', () => reject(reader.error), { once: true })
    reader.readAsText(download.blob)
  })
}

function CreateDialog() {
  const [open, setOpen] = useState(true)
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } })
  )
  return (
    <QueryClientProvider client={client}>
      <RedemptionsProvider>
        <RedemptionCreateDialog open={open} onOpenChange={setOpen} />
      </RedemptionsProvider>
    </QueryClientProvider>
  )
}

beforeEach(() => {
  vi.spyOn(api, 'get').mockResolvedValue({ data: { success: true, data: [] } })
  useSystemConfigStore.getState().setConfig({
    currency: {
      ...DEFAULT_CURRENCY_CONFIG,
      quotaDisplayType: 'CNY',
      quotaPerUnit: 500000,
      usdExchangeRate: 7.2,
    },
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  useSystemConfigStore
    .getState()
    .setConfig({ currency: { ...DEFAULT_CURRENCY_CONFIG } })
  localStorage.clear()
})

test('creates several codes from the chosen amount and hands all of them over', async () => {
  const downloads = captureDownloads()
  const user = userEvent.setup()
  const post = vi.spyOn(api, 'post').mockResolvedValue({
    data: { success: true, data: ['createdA', 'createdB', 'createdC'] },
  })
  render(<CreateDialog />)
  await user.click(screen.getByRole('button', { name: '¥100' }))
  fireEvent.change(screen.getByLabelText('How many'), {
    target: { value: '3' },
  })
  expect(screen.getByText('Codes: 3, worth ¥300 in all')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Never expires' }))
  await user.click(screen.getByRole('button', { name: 'Create' }))

  const done = await screen.findByRole('dialog', {
    name: 'Redemption codes created: 3',
  })
  expect(post).toHaveBeenCalledWith('/api/redemption/', {
    name: '¥100',
    quota: Math.round((100 / 7.2) * 500000),
    expired_time: 0,
    count: 3,
  })
  expect(done).toHaveTextContent('¥100 each, never expires')
  for (const code of ['createdA', 'createdB', 'createdC']) {
    expect(within(done).getByText(code)).toBeVisible()
  }
  expect(
    screen.queryByRole('dialog', { name: 'Create Redemption Code' })
  ).not.toBeInTheDocument()
  await user.click(
    within(done).getByRole('button', { name: 'Download text file' })
  )
  expect(downloads[0].filename).toMatch(/^redemption-codes-[\d-]+\.txt$/)
  expect(await readDownload(downloads[0])).toBe(
    'createdA\ncreatedB\ncreatedC\n'
  )
})

test('a custom amount, a week of validity and a name reach the server', async () => {
  const user = userEvent.setup()
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true, data: ['createdA'] } })
  render(<CreateDialog />)
  await user.click(
    within(screen.getByRole('group', { name: 'Amount per code' })).getByRole(
      'button',
      { name: 'Custom' }
    )
  )
  fireEvent.change(screen.getByLabelText('Quota (CNY)'), {
    target: { value: '7.2' },
  })
  await user.click(screen.getByRole('button', { name: '1 week' }))
  fireEvent.change(screen.getByLabelText('Name'), {
    target: { value: 'Launch' },
  })
  await user.click(screen.getByRole('button', { name: 'Create' }))
  await waitFor(() => expect(post).toHaveBeenCalled())
  const payload = post.mock.calls[0][1] as Record<string, number>
  expect(payload).toMatchObject({ name: 'Launch', quota: 500000, count: 1 })
  expect(payload.expired_time - Date.now() / 1000).toBeCloseTo(7 * 86400, -3)
})

test('a video card code carries its pack, not the amount left in the form', async () => {
  vi.mocked(api.get).mockResolvedValue({
    data: {
      success: true,
      data: [
        { cards: 10, quota: 3_000_000 },
        { cards: 30, quota: Math.round((100 / 7.2) * 500000) },
      ],
    },
  })
  const user = userEvent.setup()
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true, data: ['createdA'] } })
  render(<CreateDialog />)
  await user.click(
    within(screen.getByRole('group', { name: 'Amount per code' })).getByRole(
      'button',
      { name: 'Custom' }
    )
  )
  fireEvent.change(screen.getByLabelText('Quota (CNY)'), {
    target: { value: '' },
  })
  await user.click(await screen.findByRole('button', { name: 'Video cards' }))
  await user.click(screen.getByRole('button', { name: '30 cards · ¥100' }))
  fireEvent.change(screen.getByLabelText('How many'), {
    target: { value: '2' },
  })
  expect(screen.getByText('Codes: 2, worth ¥200 in all')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Never expires' }))
  await user.click(screen.getByRole('button', { name: 'Create' }))

  const done = await screen.findByRole('dialog', {
    name: 'Redemption codes created: 1',
  })
  expect(done).toHaveTextContent('30 video cards each, never expires')
  expect(post).toHaveBeenCalledWith('/api/redemption/', {
    name: '30 video cards',
    quota: Math.round((100 / 7.2) * 500000),
    video_cards: 30,
    expired_time: 0,
    count: 2,
  })
})

test('a missing amount or count is refused before anything is sent', async () => {
  const user = userEvent.setup()
  const post = vi.spyOn(api, 'post')
  render(<CreateDialog />)
  await user.click(
    within(screen.getByRole('group', { name: 'Amount per code' })).getByRole(
      'button',
      { name: 'Custom' }
    )
  )
  fireEvent.change(screen.getByLabelText('Quota (CNY)'), {
    target: { value: '' },
  })
  fireEvent.change(screen.getByLabelText('How many'), {
    target: { value: '101' },
  })
  await user.click(screen.getByRole('button', { name: 'Create' }))
  expect(
    await screen.findByText('Quota must be a positive number')
  ).toBeVisible()
  expect(screen.getByText('Count must be between 1 and 100')).toBeVisible()
  expect(post).not.toHaveBeenCalled()
})

test('a refused creation keeps the form open', async () => {
  const user = userEvent.setup()
  vi.spyOn(api, 'post').mockResolvedValue({
    data: { success: false, message: 'Creation failed' },
  })
  render(<CreateDialog />)
  await user.click(screen.getByRole('button', { name: 'Create' }))
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Create' })).toBeEnabled()
  )
  expect(
    screen.getByRole('dialog', { name: 'Create Redemption Code' })
  ).toBeVisible()
  // The next attempt may use another amount, so its name is not filled in.
  expect(screen.getByLabelText('Name')).toHaveValue('')
  expect(screen.queryByText(/codes created/)).not.toBeInTheDocument()
})

test('an exported code names its redeemer and reports expiry', () => {
  const base = {
    id: 5,
    user_id: 1,
    key: 'full-code',
    name: 'Launch',
    status: 1,
    quota: 500000,
    created_time: 1,
    redeemed_time: 0,
    expired_time: 0,
    used_user_id: 0,
  }
  const t = ((key: string) => key) as never
  expect(
    redemptionCsvRow(
      { ...base, status: 3, used_user_id: 9, used_username: 'alice' },
      t
    )
  ).toContain('"full-code","Launch","¥7.2","Used"')
  expect(
    redemptionCsvRow(
      { ...base, status: 3, used_user_id: 9, used_username: 'alice' },
      t
    )
  ).toContain('alice')
  expect(redemptionCsvRow({ ...base, expired_time: 2 }, t)).toContain('Expired')
})
