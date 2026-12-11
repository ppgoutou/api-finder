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
import { afterEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { getServerErrorMessage } from '@/lib/server-error-message'

import { generateImages } from '../api'
import { isOutcomeUnknown } from '../lib/pending-images'

vi.mock('@/lib/api', () => ({ api: { post: vi.fn() } }))

const body = {
  model: 'seedream-5.0-pro',
  prompt: 'a red fox',
  size: '1024x1024',
  n: 2,
  response_format: 'url' as const,
}

afterEach(() => {
  vi.clearAllMocks()
})

describe('generateImages', () => {
  it('keeps the small version, expiry and task of images the server stored and none for the others', async () => {
    vi.mocked(api.post).mockResolvedValue({
      data: {
        data: [
          {
            url: 'https://media.example/images/a.png',
            thumbnail_url: 'https://media.example/images/a_thumb.jpg',
            media_expires_at: 1_900_000_000,
            task_id: 'task_1',
          },
          { b64_json: 'AAAA' },
        ],
      },
    })

    await expect(generateImages(body)).resolves.toEqual([
      {
        url: 'https://media.example/images/a.png',
        thumbnailUrl: 'https://media.example/images/a_thumb.jpg',
        expiresAt: 1_900_000_000,
        taskId: 'task_1',
      },
      { url: 'data:image/png;base64,AAAA' },
    ])
  })

  it('fails when the response holds no image', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { data: [] } })

    await expect(generateImages(body)).rejects.toThrow(
      'Image generation failed'
    )
  })

  it('fails with the server reason when a kept-alive reply carries an error', async () => {
    vi.mocked(api.post).mockResolvedValue({
      status: 200,
      data: { error: { message: 'prompt did not pass review', code: 'x' } },
    })

    const failure = await generateImages(body).catch((error: unknown) => error)

    expect(getServerErrorMessage(failure)).toBe('prompt did not pass review')
    expect(isOutcomeUnknown(failure)).toBe(false)
  })

  it('keeps waiting when a kept-alive reply says the image is still drawing', async () => {
    vi.mocked(api.post).mockResolvedValue({
      status: 200,
      data: { error: { message: 'still running', code: 'task_timeout' } },
    })

    const failure = await generateImages(body).catch((error: unknown) => error)

    expect(isOutcomeUnknown(failure)).toBe(true)
  })
})
