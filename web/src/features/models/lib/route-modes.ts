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
import type {
  ModelRoute,
  ModelRouteMode,
  ModelRouteSessionMode,
} from '../types'

/**
 * The route modes with their labels and hints, as i18n keys: render them
 * through t(). The first is the default, which a model without a route of its
 * own follows.
 */
export const ROUTE_MODES: {
  value: ModelRouteMode
  label: string
  hint: string
}[] = [
  {
    value: 'success',
    label: 'Highest success rate first',
    hint: 'The line with the best recent success rate goes first; a failed attempt moves to the next.',
  },
  {
    value: 'failover',
    label: 'Primary and backup',
    hint: 'Lines are tried in the order below; a failed attempt moves to the next.',
  },
  {
    value: 'weighted',
    label: 'Split by weight',
    hint: 'Requests are shared among the lines by weight; equal when all weights are 0. Lines under the success floor are tried last.',
  },
  {
    value: 'tiered',
    label: 'Tiers with weights',
    hint: 'Lines of the lowest tier share requests by weight; once all of them failed, the next tier takes over. Lines under the success floor are tried last.',
  },
  {
    value: 'cost',
    label: 'Lowest cost first',
    hint: 'The line with the lowest supply cost goes first; a failed attempt moves to the next.',
  },
]

/** The label i18n key of a route mode. */
export function routeModeLabel(mode: ModelRouteMode): string {
  return (ROUTE_MODES.find((item) => item.value === mode) ?? ROUTE_MODES[0])
    .label
}

/** The session behaviors with their labels and hints, as i18n keys. */
export const SESSION_MODES: {
  value: ModelRouteSessionMode
  label: string
  hint: string
  shortHint: string
}[] = [
  {
    value: 'off',
    label: 'Do not keep sessions',
    hint: 'Every request follows the route, whatever session it belongs to.',
    shortHint: 'Every request chooses its line again.',
  },
  {
    value: 'prefer',
    label: 'Prefer the original channel, allow switching',
    hint: 'A session stays on the line that last served it, which helps prompt caching; a failed attempt moves to another line.',
    shortHint: 'May switch when the original line fails.',
  },
  {
    value: 'strict',
    label: 'Require the original channel',
    hint: 'A session never leaves its line: a failed attempt is not retried elsewhere.',
    shortHint: 'Fails when the original line fails.',
  },
]

/** Whether a model sets anything the shared routing settings also set. */
export function hasOwnRouteSettings(route: ModelRoute): boolean {
  return (
    route.mode !== ROUTE_MODES[0].value ||
    route.min_margin_percent !== undefined ||
    route.retry_times !== undefined ||
    route.max_wait_seconds !== undefined ||
    route.session_mode !== undefined ||
    Object.keys(route.group_routes ?? {}).length > 0
  )
}
