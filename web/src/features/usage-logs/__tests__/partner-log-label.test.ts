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

import {
  formatMarginPercent,
  getPartnerPricing,
} from '../components/columns/common-logs-columns'

describe('partner log label', () => {
  it('reads the partner group and margin from the admin details', () => {
    expect(
      getPartnerPricing({
        group_ratio: 1 / 0.72,
        admin_info: { partner_group: 'bigco', partner_margin: 0.28 },
      })
    ).toEqual({ group: 'bigco', margin: 0.28 })
    expect(formatMarginPercent(0.28)).toBe('28%')
    expect(formatMarginPercent(0.125)).toBe('12.5%')
  })

  it('is absent for other requests', () => {
    expect(getPartnerPricing({ group_ratio: 1.3 })).toBeNull()
    expect(getPartnerPricing(null)).toBeNull()
  })
})
