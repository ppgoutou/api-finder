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

import { LOG_TYPE_ENUM } from '../../constants'
import { balanceRefusalCount, isBalanceRefusalLog } from '../balance-refusal'

describe('isBalanceRefusalLog', () => {
  it('recognizes an error log marked as a balance refusal', () => {
    expect(
      isBalanceRefusalLog(LOG_TYPE_ENUM.ERROR, { balance_refusal: true })
    ).toBe(true)
  })

  it('recognizes older logs by the gateway or classified error code', () => {
    for (const code of [
      'insufficient_user_quota',
      'balance_insufficient',
      'balance_insufficient_detail',
    ]) {
      expect(
        isBalanceRefusalLog(LOG_TYPE_ENUM.ERROR, { error_code: code })
      ).toBe(true)
    }
  })

  it('leaves other errors and other log types alone', () => {
    expect(
      isBalanceRefusalLog(LOG_TYPE_ENUM.ERROR, {
        error_code: 'bad_response_status_code',
      })
    ).toBe(false)
    expect(
      isBalanceRefusalLog(LOG_TYPE_ENUM.CONSUME, { balance_refusal: true })
    ).toBe(false)
    expect(isBalanceRefusalLog(LOG_TYPE_ENUM.ERROR, null)).toBe(false)
  })
})

describe('balanceRefusalCount', () => {
  it('reads the merged count and treats a missing or invalid one as a single refusal', () => {
    expect(balanceRefusalCount({ balance_refusal_count: 37 })).toBe(37)
    expect(balanceRefusalCount({})).toBe(1)
    expect(balanceRefusalCount({ balance_refusal_count: 0 })).toBe(1)
    expect(balanceRefusalCount(null)).toBe(1)
  })
})
