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
import { LOG_TYPE_ENUM } from '../constants'
import type { LogOtherData } from '../types'

// Error codes of a request refused for the user's balance: the gateway's own
// code in admin views, and the classified codes its owner reads.
const BALANCE_REFUSAL_ERROR_CODES = new Set([
  'insufficient_user_quota',
  'balance_insufficient',
  'balance_insufficient_detail',
])

/**
 * A request refused because the user's balance was too low. These are the
 * user's own doing, not a failure of the service, so they are shown apart
 * from other errors. Logs written since refusals are merged carry
 * `balance_refusal`; older ones are recognized by their error code.
 */
export function isBalanceRefusalLog(
  type: number | undefined,
  other: LogOtherData | null | undefined
): boolean {
  if (type !== LOG_TYPE_ENUM.ERROR || !other) return false
  if (other.balance_refusal) return true
  return BALANCE_REFUSAL_ERROR_CODES.has(other.error_code ?? '')
}

/** How many refused requests a balance refusal log stands for. */
export function balanceRefusalCount(
  other: LogOtherData | null | undefined
): number {
  const count = Number(other?.balance_refusal_count)
  return Number.isFinite(count) && count > 1 ? Math.floor(count) : 1
}
