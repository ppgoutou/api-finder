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
import { render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Turnstile } from '../turnstile'

function installTurnstile() {
  const api = {
    render: vi.fn(
      (_el: HTMLElement, _options: Record<string, unknown>) => 'widget-1'
    ),
    remove: vi.fn(),
  }
  window.turnstile = api
  return api
}

describe('Turnstile widget', () => {
  beforeEach(() => {
    document.getElementById('cf-turnstile')?.remove()
  })

  afterEach(() => {
    delete window.turnstile
    document.getElementById('cf-turnstile')?.remove()
  })

  it('new callback props neither render a second widget nor go stale', () => {
    const api = installTurnstile()
    const first = vi.fn()
    const second = vi.fn()

    const view = render(<Turnstile siteKey='k' onVerify={first} />)
    view.rerender(<Turnstile siteKey='k' onVerify={second} />)

    expect(api.render).toHaveBeenCalledTimes(1)
    const options = api.render.mock.calls[0][1] as {
      callback: (token: string) => void
    }
    options.callback('token-1')
    expect(second).toHaveBeenCalledWith('token-1')
    expect(first).not.toHaveBeenCalled()
  })

  it('unmounting removes the widget so it stops issuing tokens', () => {
    const api = installTurnstile()

    const view = render(<Turnstile siteKey='k' onVerify={vi.fn()} />)
    view.unmount()

    expect(api.remove).toHaveBeenCalledWith('widget-1')
  })

  it('a widget mounted while the script is still loading renders once it loads', () => {
    const firstView = render(<Turnstile siteKey='k' onVerify={vi.fn()} />)
    firstView.unmount()
    render(<Turnstile siteKey='k' onVerify={vi.fn()} />)

    const api = installTurnstile()
    document.getElementById('cf-turnstile')?.dispatchEvent(new Event('load'))

    expect(api.render).toHaveBeenCalledTimes(1)
  })
})
