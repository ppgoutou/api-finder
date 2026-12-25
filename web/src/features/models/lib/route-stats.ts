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
import type { ModelRouteSpec, ModelRouteView, RouteLineHour } from '../types'

/** Successes and attempts over a run of hours. */
export type RouteTotals = { successes: number; total: number }

export function sumRouteHours(hours: RouteLineHour[] | undefined): RouteTotals {
  const totals = { successes: 0, total: 0 }
  for (const hour of hours ?? []) {
    totals.successes += hour.successes
    totals.total += hour.total
  }
  return totals
}

/** Success rate in percent with one decimal, NaN without attempts. */
export function routeSuccessRate(totals: RouteTotals): number {
  if (totals.total <= 0) return Number.NaN
  return Math.round((totals.successes / totals.total) * 1000) / 10
}

/** The model's results by hour: its lines' hours added up, oldest first. */
export function modelRouteHours(view: ModelRouteView): RouteLineHour[] {
  const byTs = new Map<number, RouteLineHour>()
  for (const line of view.lines) {
    for (const hour of line.hourly ?? []) {
      const sum = byTs.get(hour.ts) ?? { ts: hour.ts, successes: 0, total: 0 }
      sum.successes += hour.successes
      sum.total += hour.total
      byTs.set(hour.ts, sum)
    }
  }
  return [...byTs.values()].sort((a, b) => a.ts - b.ts)
}

/** Generation times of a line's tasks over a run of hours, in seconds. */
export type RouteGenerationTime = {
  /** Successful tasks the times come from. */
  tasks: number
  average: number
  slowest: number
}

/** Undefined when no success of the hours came with a generation time. */
export function routeGenerationTime(
  hours: RouteLineHour[] | undefined
): RouteGenerationTime | undefined {
  let tasks = 0
  let seconds = 0
  let slowest = 0
  for (const hour of hours ?? []) {
    tasks += hour.timed ?? 0
    seconds += hour.seconds ?? 0
    slowest = Math.max(slowest, hour.slowest ?? 0)
  }
  if (tasks <= 0) return undefined
  return { tasks, average: seconds / tasks, slowest }
}

/**
 * The options of a model in rows for its price table: options with the same
 * price and the same cost on every line shown share a row, in the order
 * they first appear.
 */
export function groupRouteSpecs(
  specs: ModelRouteSpec[],
  channelIds: number[]
): { labels: string[]; spec: ModelRouteSpec }[] {
  const rows = new Map<string, { labels: string[]; spec: ModelRouteSpec }>()
  for (const spec of specs) {
    const key = JSON.stringify([
      spec.price ?? null,
      spec.card_charge ?? null,
      ...channelIds.map((id) => spec.costs[String(id)] ?? null),
    ])
    const row = rows.get(key)
    if (row) {
      row.labels.push(spec.label)
    } else {
      rows.set(key, { labels: [spec.label], spec })
    }
  }
  return [...rows.values()]
}

/**
 * Gross margin, as a fraction, of one option on one line for a user group:
 * what the group pays against what the line costs. A model sold for video
 * cards alone earns what its cards bring in, whatever the group. Undefined
 * when the price or the line's cost is unknown, or the cards do not pay for
 * the option.
 */
export function routeSpecMargin(
  spec: ModelRouteSpec,
  channelId: number,
  groupRatio: number,
  cardsAlone = false
): number | undefined {
  const cost = spec.costs[String(channelId)]
  const charge = cardsAlone
    ? (spec.card_charge ?? 0)
    : (spec.price ?? 0) * groupRatio
  if (cost === undefined || charge <= 0) return undefined
  return 1 - cost / charge
}

/** The lines a route may use: routable, their channel on, not paused. */
export function activeRouteLineIds(view: ModelRouteView): number[] {
  const paused = new Set(
    (view.route.lines ?? []).filter((line) => line.off).map((l) => l.channel_id)
  )
  return view.lines
    .filter((line) => line.routable && line.enabled)
    .map((line) => line.channel_id)
    .filter((id) => !paused.has(id))
}

/** What the collapsed row says about a model's margins for one group. */
export type RouteMarginSummary = {
  /** Lowest and highest margin over every option and active line. */
  min?: number
  max?: number
  /** Option and line pairs under the floor. */
  belowFloor: number
}

export function routeMarginSummary(
  view: ModelRouteView,
  group: string,
  floor: number
): RouteMarginSummary {
  const ratio = view.group_ratios?.[group] ?? 1
  const summary: RouteMarginSummary = { belowFloor: 0 }
  for (const spec of view.specs ?? []) {
    for (const id of activeRouteLineIds(view)) {
      const margin = routeSpecMargin(spec, id, ratio, view.cards_alone)
      if (margin === undefined) continue
      summary.min = Math.min(summary.min ?? margin, margin)
      summary.max = Math.max(summary.max ?? margin, margin)
      if (margin < floor) summary.belowFloor += 1
    }
  }
  return summary
}

/** The margin floor of a model as a fraction: its own, else the settings'. */
export function routeMarginFloor(
  view: ModelRouteView,
  defaultPercent: number | undefined
): number {
  return (view.route.min_margin_percent ?? defaultPercent ?? 0) / 100
}

/** A margin fraction as a percent with one decimal, such as 13.3. */
export function marginPercent(margin: number): number {
  return Math.round(margin * 1000) / 10
}

/** Success rate under which a model with enough attempts needs a look. */
const LOW_SUCCESS_RATE = 80
const LOW_SUCCESS_MIN_ATTEMPTS = 10

/**
 * Whether a model needs the admin's attention: an option under the margin
 * floor, a paused line, a disabled channel, or a low success rate.
 */
export function routeNeedsAttention(
  view: ModelRouteView,
  groups: string[],
  defaultFloorPercent: number | undefined
): boolean {
  const floor = routeMarginFloor(view, defaultFloorPercent)
  if (
    groups.some((group) => routeMarginSummary(view, group, floor).belowFloor)
  ) {
    return true
  }
  if ((view.route.lines ?? []).some((line) => line.off)) return true
  if (view.lines.some((line) => line.routable && !line.enabled)) return true
  const totals = sumRouteHours(modelRouteHours(view))
  return (
    totals.total >= LOW_SUCCESS_MIN_ATTEMPTS &&
    routeSuccessRate(totals) < LOW_SUCCESS_RATE
  )
}
