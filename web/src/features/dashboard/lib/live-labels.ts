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

/**
 * The operator's failure categories, as the server names them, and the text
 * each is shown with. The values are i18n keys.
 */
export const LIVE_FAILURE_CATEGORY_LABELS: Record<string, string> = {
  upstream_wallet: 'Supplier wallet empty',
  upstream_auth: 'Supplier key refused',
  settlement: 'Billing settlement error',
  internal: 'Internal error',
  no_line: 'No line can serve the request',
  unavailable: 'Supplier unavailable',
  timeout: 'Timed out',
  generation: 'Generation failed',
  balance: 'Customer balance too low',
  parameter: 'Request parameters refused',
  material: 'Reference material problem',
  moderation: 'Content review refused',
  cancelled: 'Cancelled',
  unrecognized: 'Unrecognized error',
}
