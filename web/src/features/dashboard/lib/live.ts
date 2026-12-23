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

import { CHART_COLORS } from '@/lib/colors'

import type {
  LiveTaskModel,
  LiveUsage,
  LiveUsageRow,
  OpsSupplierBalance,
  OpsUpstream,
} from '../types'
import { supplierRunwayDays } from './ops-insights'

/** How often each part of the live board asks the server again. */
export const LIVE_REFRESH_MS = {
  tasks: 10_000,
  usage: 60_000,
  balances: 600_000,
} as const

/** How wide one bar of the progress distribution is, in percent. */
export const LIVE_BIN_SIZES = [5, 1] as const
export type LiveBinSize = (typeof LIVE_BIN_SIZES)[number]

export const LIVE_TREND_WINDOWS = [6, 12, 24] as const
export type LiveTrendWindow = (typeof LIVE_TREND_WINDOWS)[number]

/** A wallet that runs out within this many days is flagged. */
export const LIVE_RUNWAY_WARNING_DAYS = 7
/** The days at which a wallet's meter is full. */
export const LIVE_RUNWAY_FULL_DAYS = 14
/** How many past samples a stat card's trend line keeps. */
export const LIVE_HISTORY_LIMIT = 30
const OTHER_COLOR = 'hsl(215, 16%, 62%)'

export interface LiveBin {
  /** The bin's first percent. */
  start: number
  count: number
  overdue: number
}

/** Running tasks of a model, gathered into bins of binSize percent. */
export function binLiveProgress(
  model: LiveTaskModel,
  binSize: LiveBinSize
): LiveBin[] {
  const bins = new Map<number, LiveBin>()
  for (const item of model.progress) {
    const start = Math.floor(item.progress / binSize) * binSize
    const bin = bins.get(start) ?? { start, count: 0, overdue: 0 }
    bin.count += item.count
    bin.overdue += item.overdue
    bins.set(start, bin)
  }
  return [...bins.values()].sort((a, b) => a.start - b.start)
}

export interface LiveStages {
  queued: number
  /** Running, under half way. */
  early: number
  /** Running, half way or more. */
  late: number
  /** Running for more than five minutes, whatever the progress. */
  overdue: number
}

/** A model's unfinished tasks in four stages that do not overlap. */
export function liveStages(model: LiveTaskModel): LiveStages {
  const stages = { queued: model.queued, early: 0, late: 0, overdue: 0 }
  for (const item of model.progress) {
    const onTime = item.count - item.overdue
    stages.overdue += item.overdue
    if (item.progress < 50) stages.early += onTime
    else stages.late += onTime
  }
  return stages
}

/** Share of today's finished tasks that succeeded, or null with none. */
export function liveSuccessRate(success: number, failure: number) {
  const finished = success + failure
  return finished > 0 ? (success / finished) * 100 : null
}

/**
 * One color per model, by name order, so a model keeps its color whichever
 * panel shows it and however the rankings move.
 */
export function liveModelColors(names: string[]) {
  const colors = new Map<string, string>()
  const sorted = [...new Set(names)].sort((a, b) => a.localeCompare(b))
  sorted.forEach((name, index) => {
    colors.set(name, CHART_COLORS[index % CHART_COLORS.length])
  })
  return colors
}

/** The history with one more sample, cut to the newest LIVE_HISTORY_LIMIT. */
export function pushLiveSample(history: number[], sample: number) {
  return [...history, sample].slice(-LIVE_HISTORY_LIMIT)
}

/**
 * The points of a trend line drawn in a width by height box, as an SVG
 * polyline needs them. A flat history runs through the middle.
 */
export function liveSparklinePoints(
  values: number[],
  width: number,
  height: number
) {
  if (values.length < 2) return ''
  const low = Math.min(...values)
  const span = Math.max(...values) - low
  return values
    .map((value, index) => {
      const x = (index * width) / (values.length - 1)
      const y =
        span === 0 ? height / 2 : height - ((value - low) / span) * height
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}

export type LiveShareMetric = 'count' | 'quota'

export interface LiveShareRow extends LiveUsageRow {
  color: string
  /** Share of the chosen metric, in percent. */
  share: number
  /** True for the row that sums the models past the limit. */
  other: boolean
}

/**
 * The models ranked by the metric, the ones past the limit summed into one
 * last row.
 */
export function liveModelShares(
  models: LiveUsageRow[],
  metric: LiveShareMetric,
  colors: Map<string, string>,
  limit: number
): LiveShareRow[] {
  const ranked = [...models].sort(
    (a, b) => b[metric] - a[metric] || a.name.localeCompare(b.name)
  )
  const total = ranked.reduce((sum, row) => sum + row[metric], 0)
  const share = (row: LiveUsageRow) =>
    total > 0 ? (row[metric] / total) * 100 : 0
  const rows: LiveShareRow[] = ranked.slice(0, limit).map((row) => ({
    ...row,
    color: colors.get(row.name) ?? OTHER_COLOR,
    share: share(row),
    other: false,
  }))
  const rest = ranked.slice(limit)
  if (rest.length > 0) {
    const other = rest.reduce(
      (sum, row) => ({
        name: '',
        count: sum.count + row.count,
        quota: sum.quota + row.quota,
      }),
      { name: '', count: 0, quota: 0 }
    )
    rows.push({
      ...other,
      color: OTHER_COLOR,
      share: share(other),
      other: true,
    })
  }
  return rows
}

export function buildLiveShareSpec(rows: LiveShareRow[], otherLabel: string) {
  const values = rows.map((row) => ({
    name: row.other ? otherLabel : row.name,
    value: row.share,
  }))
  return {
    type: 'pie',
    data: [{ id: 'live-share', values }],
    valueField: 'value',
    categoryField: 'name',
    outerRadius: 0.92,
    innerRadius: 0.66,
    padAngle: 1,
    color: {
      type: 'ordinal',
      domain: values.map((row) => row.name),
      range: rows.map((row) => row.color),
    },
    pie: { style: { cornerRadius: 3 } },
    label: { visible: false },
    legends: { visible: false },
    tooltip: {
      mark: {
        content: [
          {
            key: (datum?: { name?: string }) => datum?.name ?? '',
            value: (datum?: { value?: number }) =>
              `${(datum?.value ?? 0).toFixed(1)}%`,
          },
        ],
      },
    },
  }
}

/**
 * Calls per hour over the last hours, yesterday's hours and today's as two
 * series. The hour midnight falls in belongs to both, so the lines meet.
 */
export function buildLiveTrendSpec(
  hours: LiveUsage['hours'],
  window: LiveTrendWindow,
  labels: {
    yesterday: string
    today: string
    formatHour: (start: number) => string
  }
) {
  const shown = hours.slice(-window)
  const midnight = new Date()
  midnight.setHours(0, 0, 0, 0)
  const dayStart = midnight.getTime() / 1000
  const values = shown.flatMap((hour, index) => {
    const point = { hour: labels.formatHour(hour.start), value: hour.count }
    const next = shown[index + 1]
    if (hour.start >= dayStart) return [{ ...point, series: labels.today }]
    const yesterday = { ...point, series: labels.yesterday }
    // The last hour of yesterday also starts today's line.
    return next && next.start >= dayStart
      ? [yesterday, { ...point, series: labels.today }]
      : [yesterday]
  })
  return {
    type: 'area',
    data: [{ id: 'live-trend', values }],
    xField: 'hour',
    yField: 'value',
    seriesField: 'series',
    stack: false,
    color: {
      type: 'ordinal',
      domain: [labels.yesterday, labels.today],
      range: [OTHER_COLOR, CHART_COLORS[0]],
    },
    line: { style: { curveType: 'monotone', lineWidth: 2 } },
    area: { style: { fillOpacity: 0.12, curveType: 'monotone' } },
    point: { visible: false },
    legends: { visible: true, orient: 'top', position: 'end' },
    axes: [
      { orient: 'bottom', label: { autoHide: true } },
      { orient: 'left', tick: { tickCount: 4 } },
    ],
  }
}

/** Total calls of the hours a trend window shows. */
export function liveTrendTotal(
  hours: LiveUsage['hours'],
  window: LiveTrendWindow
) {
  return hours.slice(-window).reduce((sum, hour) => sum + hour.count, 0)
}

export interface LiveWalletRow {
  host: string
  name: string
  /** Null when the balance could not be read. */
  balanceUSD: number | null
  /** Null without a balance or without recent usage. */
  days: number | null
  low: boolean
  count: number
  quota: number
  error?: string
}

/**
 * One row per supplier wallet: its balance, the days it lasts at the recent
 * spending of its channels, and what those channels were billed today.
 * Wallets that run out soonest come first; unreadable ones last.
 */
export function liveWalletRows(
  suppliers: OpsSupplierBalance[],
  upstream: OpsUpstream[],
  channels: LiveUsageRow[],
  quotaPerUnit: number
): LiveWalletRow[] {
  const rows = suppliers.map((supplier) => {
    const ids = new Set(supplier.channels.map((channel) => channel.id))
    const balanceUSD = supplier.balance_usd ?? null
    const days =
      balanceUSD == null
        ? null
        : supplierRunwayDays(
            balanceUSD,
            upstream.filter((row) => ids.has(row.channel_id)),
            quotaPerUnit
          )
    const used = channels.filter(
      (row) => row.channel_id != null && ids.has(row.channel_id)
    )
    return {
      host: supplier.host,
      name:
        supplier.name ||
        supplier.channels.map((channel) => channel.name).join(', '),
      balanceUSD,
      days,
      low: days != null && days < LIVE_RUNWAY_WARNING_DAYS,
      count: used.reduce((sum, row) => sum + row.count, 0),
      quota: used.reduce((sum, row) => sum + row.quota, 0),
      error: supplier.error,
    }
  })
  const rank = (row: LiveWalletRow) => {
    if (row.balanceUSD == null) return Number.POSITIVE_INFINITY
    return row.days ?? Number.MAX_VALUE
  }
  return rows.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
}
