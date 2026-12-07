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
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { KitGuide } from '../components/kit-guide'
import type { KitGuideData } from '../lib/kit-access'

const guide: KitGuideData = {
  templates: [
    {
      id: 'product-talk',
      title: 'Talking product video',
      summary: 'The full workflow.',
      lessons: [
        {
          id: 'hook',
          title: 'Pick one product and one hook',
          body: 'Body',
          example: { type: 'image', src: '/ugc-kit-media/ex-master.jpg' },
        },
        { id: 'post', title: 'Edit and post', body: 'Body' },
      ],
    },
    {
      id: 'reaction',
      title: 'Surprised reaction',
      summary: 'Reaction first, reveal second.',
      lessons: [
        {
          id: 'reaction.react',
          title: 'Film the reaction',
          body: 'Body',
          prompt: 'Vertical 9:16 selfie video.',
        },
      ],
    },
  ],
  tips: ['One tip'],
}

describe('KitGuide', () => {
  it('opens on the first template and shows only its steps', () => {
    render(<KitGuide guide={guide} done={[]} onDoneChange={() => undefined} />)

    expect(screen.getByText('The full workflow.')).toBeInTheDocument()
    expect(
      screen.getByText('Pick one product and one hook')
    ).toBeInTheDocument()
    expect(screen.queryByText('Film the reaction')).not.toBeInTheDocument()
  })

  it('switches to the steps of the template the user picks', () => {
    render(<KitGuide guide={guide} done={[]} onDoneChange={() => undefined} />)

    fireEvent.click(screen.getByRole('button', { name: 'Surprised reaction' }))

    expect(screen.getByText('Film the reaction')).toBeInTheDocument()
    expect(screen.getByText('Vertical 9:16 selfie video.')).toBeInTheDocument()
    expect(
      screen.queryByText('Pick one product and one hook')
    ).not.toBeInTheDocument()
    expect(screen.getByText('0 of 1 steps done')).toBeInTheDocument()
  })

  it('marks a template whose steps are all done', () => {
    render(
      <KitGuide
        guide={guide}
        done={['reaction.react']}
        onDoneChange={() => undefined}
      />
    )

    expect(
      screen.getByRole('button', { name: 'Surprised reaction (Done)' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Talking product video' })
    ).toBeInTheDocument()
  })

  it('shows a step example next to its text', () => {
    render(<KitGuide guide={guide} done={[]} onDoneChange={() => undefined} />)

    expect(
      screen.getByRole('img', {
        name: 'Example result: Pick one product and one hook',
      })
    ).toHaveAttribute('src', '/ugc-kit-media/ex-master.jpg')
    expect(screen.getAllByText('Example result')).toHaveLength(1)
  })
})
