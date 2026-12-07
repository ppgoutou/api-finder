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
import { useState } from 'react'
import { describe, expect, it } from 'vitest'

import { KitUnlock } from '../components/kit-unlock'
import type { KitStage } from '../lib/kit-access'

function Harness() {
  const [stage, setStage] = useState<KitStage>(0)
  return (
    <>
      <KitUnlock stage={stage} onAdvance={setStage} />
      <output data-testid='stage'>{stage}</output>
    </>
  )
}

describe('KitUnlock', () => {
  it('keeps the first step open when the post is from another account', () => {
    render(<Harness />)

    fireEvent.change(screen.getByLabelText('X post link'), {
      target: { value: 'https://x.com/someone/status/1' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Verify post' }))

    expect(screen.getByTestId('stage')).toHaveTextContent('0')
    expect(screen.getByLabelText('X post link')).toHaveAttribute(
      'aria-invalid',
      'true'
    )
  })

  it('confirms the follow only after the profile was opened', () => {
    render(<Harness />)
    fireEvent.change(screen.getByLabelText('X post link'), {
      target: { value: 'https://x.com/APIfinder_AI/status/1' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Verify post' }))

    const confirm = screen.getByRole('button', { name: 'I followed' })
    expect(confirm).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: /Open @APIfinder_AI/ }))
    expect(confirm).toBeEnabled()
    fireEvent.click(confirm)
    fireEvent.click(screen.getByRole('button', { name: 'Open the kit' }))

    expect(screen.getByTestId('stage')).toHaveTextContent('3')
  })
})
