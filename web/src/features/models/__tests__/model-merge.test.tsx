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
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import { ModelMergeDialog } from '../components/dialogs/model-merge-dialog'
import { suggestMergedName } from '../lib'
import type { ModelMergePreview } from '../types'

const sources = ['clip-YH', 'clip-MF']

function preview(overrides: Partial<ModelMergePreview> = {}) {
  const data: ModelMergePreview = {
    target: 'clip',
    target_priced: false,
    target_has_metadata: false,
    sources: [
      { model_name: 'clip-YH', has_metadata: true, priced: true, misfit: [] },
      { model_name: 'clip-MF', has_metadata: true, priced: true, misfit: [] },
    ],
    lines: [
      {
        channel_id: 11,
        channel_name: 'North',
        enabled: true,
        sources: ['clip-YH'],
        plugins: ['North'],
        serves: false,
        ready: true,
      },
      {
        channel_id: 14,
        channel_name: 'South',
        enabled: true,
        sources: ['clip-MF'],
        plugins: ['South'],
        serves: false,
        ready: true,
      },
    ],
    missing_plugins: [],
    ...overrides,
  }
  return data
}

function mount(data: ModelMergePreview) {
  const post = vi.spyOn(api, 'post').mockImplementation(async (url) => {
    if (url === '/api/models/merges/preview') {
      return { data: { success: true, data } }
    }
    return { data: { success: true, data: {} } }
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const onClose = vi.fn()
  const onSuccess = vi.fn()
  render(
    <QueryClientProvider client={client}>
      <ModelMergeDialog
        models={sources}
        onClose={onClose}
        onSuccess={onSuccess}
      />
    </QueryClientProvider>
  )
  return { post, onClose, onSuccess }
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  useAuthStore.getState().auth.reset()
})

describe('suggested merged name', () => {
  it('drops the supplier suffix the selected models share', () => {
    expect(suggestMergedName(['clip-YH', 'clip-MF'])).toBe('clip')
    expect(suggestMergedName(['clip-2.0-YH'])).toBe('clip-2.0')
  })

  it('suggests nothing when the models differ or one already has the name', () => {
    expect(suggestMergedName(['clip-YH', 'movie-MF'])).toBe('')
    expect(suggestMergedName(['clip', 'clip-MF'])).toBe('')
  })
})

describe('model merge dialog', () => {
  it('merges under the suggested name with the first usable price and hides the old names', async () => {
    const { post, onSuccess, onClose } = mount(preview())
    const user = userEvent.setup()

    expect(screen.getByLabelText('Merged model name')).toHaveValue('clip')
    expect(await screen.findByText('North')).toBeInTheDocument()
    expect(screen.getAllByText('Ready')).toHaveLength(2)
    expect(screen.getByRole('radio', { name: /clip-YH/ })).toBeChecked()

    await user.click(screen.getByRole('radio', { name: /clip-MF/ }))
    await user.click(screen.getByRole('button', { name: 'Merge' }))

    await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce())
    expect(post).toHaveBeenCalledWith('/api/models/merges', {
      target: 'clip',
      sources,
      price_from: 'clip-MF',
      hide_sources: true,
    })
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('cannot merge while no supplier line can serve the name', async () => {
    mount(
      preview({
        lines: preview().lines.map((line) => ({
          ...line,
          ready: false,
          reason: 'plugin' as const,
        })),
        missing_plugins: ['North', 'South'],
      })
    )

    expect(
      await screen.findByText('No supplier line can serve this name yet')
    ).toBeInTheDocument()
    expect(screen.getAllByText('Plugin update needed')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Merge' })).toBeDisabled()
  })

  it('offers only prices every ready supplier can charge', async () => {
    mount(
      preview({
        sources: [
          {
            model_name: 'clip-YH',
            has_metadata: true,
            priced: true,
            misfit: ['South'],
          },
          {
            model_name: 'clip-MF',
            has_metadata: true,
            priced: false,
            misfit: [],
          },
        ],
      })
    )

    expect(await screen.findByText('North')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /clip-YH/ })).toHaveAttribute(
      'aria-disabled',
      'true'
    )
    expect(screen.getByRole('radio', { name: /clip-MF/ })).toHaveAttribute(
      'aria-disabled',
      'true'
    )
    expect(screen.getByText('Does not fit supplier South')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Merge' })).toBeDisabled()
  })

  it('reports a name that cannot be used', async () => {
    mount(preview({ target_error: 'source' }))

    expect(
      await screen.findByText(
        'The merged name must differ from the models it merges.'
      )
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Merge' })).toBeDisabled()
  })
})
