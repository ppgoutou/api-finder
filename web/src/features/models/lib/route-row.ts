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
 * Column widths of a route row on wide screens, shared with the list's
 * header so the two line up.
 */
export const ROUTE_ROW_COLUMNS = {
  mode: 'xl:w-28',
  lines: 'xl:w-16',
  success: 'xl:w-52',
  requests: 'xl:w-16',
  margin: 'xl:w-28',
  alerts: 'xl:w-32',
  action: 'xl:w-20',
} as const
