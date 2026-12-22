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
 * The columns of a route row on wide screens, shared with the list's header
 * so the two line up: model, mode, lines, success, requests, margin, alerts
 * and the settings button. They share the row's whole width instead of
 * crowding at its end.
 */
export const ROUTE_ROW_GRID =
  'xl:grid xl:grid-cols-[minmax(10rem,2.2fr)_minmax(5.5rem,1fr)_minmax(4.5rem,0.8fr)_minmax(10rem,2.6fr)_3.5rem_minmax(7.5rem,1.2fr)_minmax(8.5rem,1.4fr)_5.5rem] 2xl:grid-cols-[minmax(14rem,2.2fr)_minmax(6.5rem,1fr)_minmax(4.5rem,0.8fr)_minmax(13rem,2.6fr)_minmax(4rem,0.6fr)_minmax(8.5rem,1.2fr)_minmax(9rem,1.4fr)_5.5rem]'

/** The gap between a route row's columns, the same in the row and header. */
export const ROUTE_ROW_GAP =
  'gap-x-4 xl:gap-x-3 2xl:gap-x-5 min-[1800px]:gap-x-8'
