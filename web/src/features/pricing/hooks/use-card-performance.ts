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
import { useQueries } from '@tanstack/react-query'
import { useMemo } from 'react'

import { getPerfMetricsSummary } from '@/features/performance-metrics/api'
import type {
  PerfSampleLevel,
  PerfSummaryAllData,
  SuccessRatePoint,
} from '@/features/performance-metrics/types'
import { requireServerSuccess } from '@/lib/server-error-message'

/** The window, in hours, of the success rate and latency on the cards. */
export const CARD_PERFORMANCE_HOURS = 24

/** The wider window for models with few requests in the last 24 hours. */
export const CARD_PERFORMANCE_FALLBACK_HOURS = 7 * 24

/** The server answers at most this many recent success series per request. */
const RECENT_MODELS_PER_REQUEST = 50

/** One model's recent performance, as its pricing card shows it. */
export type CardPerformance = {
  /** Success rate in percent, NaN when the model had no requests. */
  successRate: number
  /** Average request time in milliseconds, NaN when unknown. */
  avgLatencyMs: number
  /** The latest hourly success buckets, oldest first. */
  series: SuccessRatePoint[]
  /** The window of the rate and time: 24 hours, or 7 days when that was quiet. */
  windowHours: number
  /** Whether the window held enough requests to show the rate as a number. */
  sample: PerfSampleLevel
}

/**
 * Recent performance of the listed models, keyed by model name. The names
 * are requested in batches the server accepts, so a page of many sections
 * makes a few requests instead of one per section. Models without data are
 * absent from the map.
 */
export function useCardPerformance(
  modelNames: readonly string[]
): Map<string, CardPerformance> {
  const batches = useMemo(() => {
    const names = [...new Set(modelNames.filter(Boolean))].sort()
    const result: string[][] = []
    for (let i = 0; i < names.length; i += RECENT_MODELS_PER_REQUEST) {
      result.push(names.slice(i, i + RECENT_MODELS_PER_REQUEST))
    }
    return result
  }, [modelNames])

  return useQueries({
    queries: batches.map((batch) => ({
      queryKey: [
        'perf-metrics-summary',
        CARD_PERFORMANCE_HOURS,
        CARD_PERFORMANCE_FALLBACK_HOURS,
        batch,
      ],
      queryFn: async () =>
        requireServerSuccess(
          await getPerfMetricsSummary(
            CARD_PERFORMANCE_HOURS,
            batch,
            CARD_PERFORMANCE_FALLBACK_HOURS
          )
        ),
      staleTime: 60 * 1000,
      retry: false,
      meta: { errorToast: false },
    })),
    combine: cardPerformanceByModel,
  })
}

// Module level, so useQueries recombines only when a response changes.
function cardPerformanceByModel(
  results: { data?: PerfSummaryAllData }[]
): Map<string, CardPerformance> {
  const map = new Map<string, CardPerformance>()
  for (const result of results) {
    const data = result.data?.data
    if (!data) continue
    for (const model of data.models ?? []) {
      map.set(model.model_name, {
        successRate: model.success_rate,
        avgLatencyMs: model.avg_latency_ms,
        series: map.get(model.model_name)?.series ?? [],
        windowHours: model.window_hours ?? CARD_PERFORMANCE_HOURS,
        sample: model.sample ?? 'enough',
      })
    }
    for (const [name, series] of Object.entries(
      data.recent_success_series ?? {}
    )) {
      map.set(name, {
        successRate: Number.NaN,
        avgLatencyMs: Number.NaN,
        windowHours: CARD_PERFORMANCE_FALLBACK_HOURS,
        sample: 'few',
        ...map.get(name),
        series: [...series].sort((a, b) => a.ts - b.ts),
      })
    }
  }
  return map
}
