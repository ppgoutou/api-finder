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
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, test } from 'vitest'

import type { PerVideoModel } from '@/features/video-cards/api'

import { VideoCardPoolEditor } from '../video-card-pool-editor'
import type { PoolRowDraft } from '../video-card-settings'

const MODELS: PerVideoModel[] = [
  { model: 'model-a', resolutions: ['720p', '1080p'] },
  { model: 'model-b', resolutions: ['4k'] },
]

function Editor(props: { rows?: PoolRowDraft[]; models?: PerVideoModel[] }) {
  const [rows, setRows] = useState(props.rows ?? [])
  return (
    <VideoCardPoolEditor
      rows={rows}
      models={props.models ?? MODELS}
      sales={[]}
      onChange={setRows}
    />
  )
}

describe('video card pool editor', () => {
  test('adds a picked model with a card count for each resolution', async () => {
    const user = userEvent.setup()
    render(<Editor />)

    await user.click(screen.getByRole('combobox', { name: 'Add a model' }))
    await user.click(await screen.findByRole('option', { name: /model-a/ }))

    expect(
      screen.getByRole('combobox', { name: 'model-a 720p' })
    ).toHaveTextContent('1 cards')
    await user.click(screen.getByRole('combobox', { name: 'model-a 1080p' }))
    await user.click(await screen.findByRole('option', { name: '2 cards' }))
    expect(
      screen.getByRole('combobox', { name: 'model-a 1080p' })
    ).toHaveTextContent('2 cards')
  })

  test('does not offer a model that is already in the pool', async () => {
    const user = userEvent.setup()
    render(<Editor rows={[{ model: 'model-a', cards: 1, resolutions: [] }]} />)

    await user.click(screen.getByRole('combobox', { name: 'Add a model' }))

    expect(await screen.findByRole('option', { name: /model-b/ })).toBeVisible()
    expect(screen.queryByRole('option', { name: /model-a/ })).toBeNull()
  })

  test('marks a pool model that is no longer sold per video', () => {
    render(
      <Editor rows={[{ model: 'model-gone', cards: 1, resolutions: [] }]} />
    )

    expect(screen.getByText('No longer sold per video')).toBeInTheDocument()
  })

  test('has nothing to pick when no model is sold per video', () => {
    render(<Editor models={[]} />)

    expect(screen.getByRole('combobox', { name: 'Add a model' })).toBeDisabled()
  })

  test('lists the cost and margin range of each resolution in its own row', () => {
    render(
      <VideoCardPoolEditor
        rows={[
          {
            model: 'model-a',
            cards: 0,
            resolutions: [
              { resolution: '720p', cards: 1 },
              { resolution: '1080p', cards: 0 },
              { resolution: '4k', cards: 1 },
            ],
          },
        ]}
        models={[
          {
            ...MODELS[0],
            costs: [
              { resolution: '720p', low_cny: 1, high_cny: 1.5 },
              { resolution: '1080p', low_cny: 2, high_cny: 2 },
            ],
            min_margin_percent: 60,
          },
        ]}
        sales={[{ cny: 3, fee: 0 }]}
        onChange={() => undefined}
      />
    )

    const cells = (name: RegExp) =>
      within(screen.getByRole('row', { name }))
        .getAllByRole('cell')
        .map((cell) => cell.textContent)
    expect(cells(/720p/)).toEqual(
      expect.arrayContaining(['¥1.00 – ¥1.50', '50% – 67%'])
    )
    expect(screen.getByText('50% – 67%')).toHaveClass('text-destructive')
    expect(cells(/1080p/)).toEqual(expect.arrayContaining(['¥2.00', '-']))
    expect(cells(/4k/)).toEqual(expect.arrayContaining(['Unknown', '-']))
  })
})
