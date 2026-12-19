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
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { PlaygroundInput } from '../playground-input'

const toastError = vi.hoisted(() => vi.fn())
vi.mock('sonner', () => ({
  toast: { error: toastError, info: vi.fn(), success: vi.fn() },
}))

const notesDataUrl = `data:text/plain;base64,${btoa('Scene one')}`

function renderInput(options: {
  imageInput: boolean
  onSubmit?: (...args: unknown[]) => void
}) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <PlaygroundInput
        config={{
          model: 'chat-model',
          group: 'default',
          temperature: 0.7,
          top_p: 1,
          max_tokens: 4096,
          frequency_penalty: 0,
          presence_penalty: 0,
          seed: null,
          stream: true,
        }}
        groups={[{ label: 'default', value: 'default', ratio: 1 }]}
        groupValue='default'
        imageInput={options.imageInput}
        modelValue='chat-model'
        models={[{ label: 'Chat model', value: 'chat-model' }]}
        onConfigChange={() => undefined}
        onGroupChange={() => undefined}
        onModelChange={() => undefined}
        onParameterEnabledChange={() => undefined}
        onSubmit={options.onSubmit ?? (() => undefined)}
        parameterEnabled={{
          temperature: false,
          top_p: false,
          max_tokens: false,
          frequency_penalty: false,
          presence_penalty: false,
          seed: false,
        }}
      />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  // jsdom has no object URLs; a data URL lets the submit skip blob reading.
  vi.spyOn(URL, 'createObjectURL').mockReturnValue(notesDataUrl)
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
  toastError.mockClear()
})

describe('PlaygroundInput attachments', () => {
  test('a text-only model disables the image actions and explains why', async () => {
    const user = userEvent.setup()
    renderInput({ imageInput: false })

    await user.click(screen.getByRole('button', { name: 'Attach' }))

    expect(
      screen.getByRole('menuitem', { name: 'Upload photo' })
    ).toHaveAttribute('aria-disabled', 'true')
    expect(
      screen.getByRole('menuitem', { name: 'Upload file' })
    ).not.toHaveAttribute('aria-disabled', 'true')
    expect(
      screen.getByText(
        'This model reads text only. Pick a model that reads images to send pictures.'
      )
    ).toBeInTheDocument()
  })

  test('an image added for a text-only model is removed with a notice', async () => {
    const user = userEvent.setup()
    renderInput({ imageInput: false })

    await user.upload(
      screen.getByLabelText('Upload photo', { selector: 'input' }),
      new File(['png'], 'shot.png', { type: 'image/png' })
    )

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        'This model reads text only, so the images were removed.'
      )
    )
    expect(screen.queryByText('shot.png')).not.toBeInTheDocument()
  })

  test('sending with a text file passes its contents with the question', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    renderInput({ imageInput: false, onSubmit })

    await user.upload(
      screen.getByLabelText('Upload file', { selector: 'input' }),
      new File(['Scene one'], 'notes.txt', { type: 'text/plain' })
    )
    expect(await screen.findByText('notes.txt')).toBeInTheDocument()
    await user.type(screen.getByRole('textbox'), 'Summarize{Enter}')

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith('Summarize', [
        { kind: 'text', name: 'notes.txt', text: 'Scene one' },
      ])
    )
    await waitFor(() =>
      expect(screen.queryByText('notes.txt')).not.toBeInTheDocument()
    )
  })
})
