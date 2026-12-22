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
import { readFileSync } from 'node:fs'

import { afterEach, expect, it } from 'vitest'

import { readPasswordResetLink } from '../reset-link'

const page = readFileSync('index.html', 'utf8')
const firstScript = /<script>([\s\S]*?)<\/script>/.exec(page)

function openPage(url: string) {
  window.history.replaceState(null, '', url)
  // oxlint-disable-next-line no-new-func -- runs the real inline script
  new Function(firstScript?.[1] ?? '')()
}

afterEach(() => {
  delete window.__passwordResetQuery
  window.history.replaceState(null, '', '/')
})

it('takes the reset token out of the address before analytics loads', () => {
  expect(firstScript?.index).toBeLessThan(page.indexOf('googletagmanager'))
  openPage('/user/reset?email=a%2Bb%40example.com&token=abc')

  expect(window.location.href).not.toContain('token')
  expect(readPasswordResetLink()).toEqual({
    email: 'a+b@example.com',
    token: 'abc',
  })
})

it('leaves the address of other pages alone', () => {
  openPage('/sign-up?aff=AB12')
  expect(window.location.search).toBe('?aff=AB12')
})
