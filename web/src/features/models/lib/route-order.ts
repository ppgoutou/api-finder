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
  ModelRouteLine,
  ModelRouteMode,
  ModelRouteView,
} from '../types'

/** Where a line stands in the order requests try the lines, 1 first. */
export type RouteLineRank = {
  rank: number
  /** Other lines stand at the same place and share it by weight. */
  shared: boolean
}

/** The mode a user group's requests follow: its own, else the model's. */
export function routeModeOfGroup(
  route: ModelRoute,
  group: string | undefined
): ModelRouteMode {
  return (group && route.group_routes?.[group]?.mode) ?? route.mode
}

/**
 * Each line's place for a user group, by channel id. A paused line, a
 * disabled channel and a line outside the group have none. A primary and
 * backup route follows the lines as edited; the other modes follow the order
 * the server worked out, less the lines just turned off.
 */
export function routeLineRanks(
  view: ModelRouteView,
  route: ModelRoute,
  group: string | undefined
): Map<number, RouteLineRank> {
  const off = new Set(group ? route.group_routes?.[group]?.off : undefined)
  for (const line of route.lines ?? []) {
    if (line.off) off.add(line.channel_id)
  }
  let tiers = view.orders.find((item) => item.group === group)?.order ?? []
  if (group && routeModeOfGroup(route, group) === 'failover') {
    const serving = new Set(
      view.lines
        .filter((line) => line.enabled && line.groups.includes(group))
        .map((line) => line.channel_id)
    )
    tiers = (route.lines ?? [])
      .filter((line) => serving.has(line.channel_id))
      .map((line) => [line.channel_id])
  }
  const ranks = new Map<number, RouteLineRank>()
  let rank = 0
  for (const tier of tiers) {
    const used = tier.filter((id) => !off.has(id))
    if (used.length === 0) continue
    rank += 1
    for (const id of used) ranks.set(id, { rank, shared: used.length > 1 })
  }
  return ranks
}

/**
 * The lines in the order requests try them: by place, the heavier first where
 * lines share one, then the lines without a place. A primary and backup route
 * keeps its own order, which its move buttons edit.
 */
export function sortRouteLines(
  view: ModelRouteView,
  route: ModelRoute,
  group: string | undefined
): ModelRouteLine[] {
  const lines = route.lines ?? []
  const mode = routeModeOfGroup(route, group)
  if (mode === 'failover') return lines
  const ranks = routeLineRanks(view, route, group)
  const place = (line: ModelRouteLine) =>
    ranks.get(line.channel_id)?.rank ?? Number.MAX_SAFE_INTEGER
  // The saved weights, so a row does not move while its weight is typed.
  const weights = new Map(
    mode === 'weighted'
      ? (view.route.lines ?? []).map((line) => [
          line.channel_id,
          line.weight ?? 0,
        ])
      : view.lines.map((line) => [line.channel_id, line.weight])
  )
  const weight = (line: ModelRouteLine) => weights.get(line.channel_id) ?? 0
  return [...lines].sort((a, b) => place(a) - place(b) || weight(b) - weight(a))
}
