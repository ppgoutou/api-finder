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
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { useStudioHandoff } from '@/stores/studio-handoff-store'

import { ModeDemo } from '../components/sections/mode-demo'

vi.mock('@tanstack/react-router', () => ({
  Link: (props: {
    to: string
    className?: string
    onClick?: () => void
    children: ReactNode
  }) => (
    <a
      href={props.to}
      className={props.className}
      onClick={(event) => {
        event.preventDefault()
        props.onClick?.()
      }}
    >
      {props.children}
    </a>
  ),
}))

function renderModeDemo() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <ModeDemo />
    </QueryClientProvider>
  )
}

// An admin image-to-video pair, so the image mode has an example to show.
const PAIR = {
  image_to_video: {
    title: 'Jump',
    image: 'https://cdn.example.com/jump.jpg',
    video: 'https://cdn.example.com/jump.mp4',
  },
}

beforeEach(() => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: JSON.stringify(PAIR) },
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  useStudioHandoff.getState().set(null)
})

describe('ModeDemo', () => {
  it('starts on image to video, showing the input image beside the clip made from it', async () => {
    renderModeDemo()

    expect(
      screen.getByRole('button', { name: 'Image to video' })
    ).toHaveAttribute('aria-pressed', 'true')
    expect(
      await screen.findByRole('img', { name: 'Input: an image' })
    ).toHaveAttribute('src', 'https://cdn.example.com/jump.jpg')
  })

  it('switches to first and last frames, listing both frames as the input and hiding the image example', async () => {
    renderModeDemo()

    await screen.findByRole('img', { name: 'Input: an image' })
    await userEvent.click(
      screen.getByRole('button', { name: 'First and last frames' })
    )

    expect(screen.getByText('First frame')).toBeVisible()
    expect(screen.getByText('Last frame')).toBeVisible()
    expect(
      screen.queryByRole('img', { name: 'Input: an image' })
    ).not.toBeInTheDocument()
  })

  it('shows the first showcase clip with its own prompt under text to video', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        success: true,
        data: JSON.stringify({
          ...PAIR,
          showcase: [
            {
              title: 'Shark',
              prompt: 'A speedboat meets a great white.',
              video: 'https://cdn.example.com/shark.mp4',
            },
          ],
        }),
      },
    })
    renderModeDemo()

    await screen.findByRole('img', { name: 'Input: an image' })
    await userEvent.click(screen.getByRole('button', { name: 'Text to video' }))

    expect(screen.getByText('“A speedboat meets a great white.”')).toBeVisible()
    expect(screen.getByText('A few lines of text')).toBeVisible()
    expect(
      screen.queryByText(/A silver sports car glides/)
    ).not.toBeInTheDocument()
  })

  it('shows both uploaded frames as the input of the first and last frames example', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        success: true,
        data: JSON.stringify({
          first_last_frames: {
            prompt: 'Day turns to night.',
            image: 'https://cdn.example.com/day.jpg',
            last_image: 'https://cdn.example.com/night.jpg',
            video: 'https://cdn.example.com/day-night.mp4',
          },
        }),
      },
    })
    renderModeDemo()

    await userEvent.click(
      screen.getByRole('button', { name: 'First and last frames' })
    )

    expect(
      await screen.findByRole('img', { name: 'First frame' })
    ).toHaveAttribute('src', 'https://cdn.example.com/day.jpg')
    expect(screen.getByRole('img', { name: 'Last frame' })).toHaveAttribute(
      'src',
      'https://cdn.example.com/night.jpg'
    )
    expect(screen.getByText('“Day turns to night.”')).toBeVisible()
  })

  it('hands the shown example to AI Studio in the chosen mode', async () => {
    renderModeDemo()

    await userEvent.click(
      screen.getByRole('button', { name: 'Reference image, video or audio' })
    )
    await userEvent.click(
      screen.getByRole('link', { name: /Use this example/ })
    )

    const handoff = useStudioHandoff.getState().handoff
    expect(handoff?.draft.mode).toBe('reference')
    expect(handoff?.draft.prompt).toBe(
      'The character dances to the moves of the reference video, on the beat of the music.'
    )
  })
})
