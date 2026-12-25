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
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'

import { PurchaseSwitch } from '../components/purchase-switch'

it('marks what is on sale below and changes to the other product on a click', async () => {
  const onChange = vi.fn()
  render(<PurchaseSwitch value='standard' onChange={onChange} />)

  expect(screen.getByRole('tab', { name: 'Buy credit' })).toHaveAttribute(
    'aria-selected',
    'true'
  )
  const cards = screen.getByRole('tab', { name: 'Buy video cards' })
  expect(cards).toHaveAttribute('aria-selected', 'false')
  await userEvent.click(cards)
  expect(onChange).toHaveBeenCalledWith('cards')
})
