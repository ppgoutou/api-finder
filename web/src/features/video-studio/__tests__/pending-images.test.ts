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
import { describe, expect, it } from 'vitest'

import { isOutcomeUnknown } from '../lib/pending-images'

function axiosError(fields: object) {
  return Object.assign(new Error('request failed'), {
    isAxiosError: true,
    ...fields,
  })
}

describe('isOutcomeUnknown', () => {
  it.each([
    ['a dropped connection', axiosError({ code: 'ERR_NETWORK' }), true],
    [
      "a proxy's timeout page",
      axiosError({ response: { status: 524, data: '<html></html>' } }),
      true,
    ],
    [
      "the site's still-drawing answer",
      axiosError({
        response: { status: 504, data: { error: { code: 'task_timeout' } } },
      }),
      true,
    ],
    [
      "the site's refusal",
      axiosError({
        response: {
          status: 503,
          data: { error: { code: 'system_cpu_overloaded' } },
        },
      }),
      false,
    ],
    [
      'a rejected request',
      axiosError({ response: { status: 400, data: '' } }),
      false,
    ],
    [
      'a request the page cancelled',
      axiosError({ code: 'ERR_CANCELED' }),
      false,
    ],
    ['a reply without images', new Error('Image generation failed'), false],
  ])('treats %s as %s', (_name, reason, expected) => {
    expect(isOutcomeUnknown(reason)).toBe(expected)
  })
})
