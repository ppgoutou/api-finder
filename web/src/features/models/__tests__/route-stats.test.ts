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
  groupRouteSpecs,
  routeGenerationTime,
  routeMarginSummary,
  routeNeedsAttention,
  routeSpecMargin,
  routeSuccessRate,
} from '../lib/route-stats'
import type { ModelRouteLineView, ModelRouteView } from '../types'

function line(id: number, change?: Partial<ModelRouteLineView>) {
  return {
    channel_id: id,
    channel_name: `line ${id}`,
    enabled: true,
    priority: 0,
    weight: 0,
    success: { successes: 0, total: 0 },
    groups: ['default'],
    routable: true,
    ...change,
  }
}

const view: ModelRouteView = {
  model_name: 'film',
  route: { mode: 'cost', lines: [{ channel_id: 1 }, { channel_id: 2 }] },
  specs: [{ label: '720p', price: 1, costs: { '1': 0.6, '2': 0.95 } }],
  group_ratios: { default: 1 },
  lines: [line(1), line(2)],
  orders: [],
}

describe('route margins', () => {
  it('counts an option under the floor only on lines the route may use', () => {
    expect(routeMarginSummary(view, 'default', 0.15).belowFloor).toBe(1)

    const paused: ModelRouteView = {
      ...view,
      route: { mode: 'cost', lines: [{ channel_id: 2, off: true }] },
    }
    const summary = routeMarginSummary(paused, 'default', 0.15)
    expect(summary.belowFloor).toBe(0)
    expect(summary.min).toBeCloseTo(0.4)
    expect(summary.max).toBeCloseTo(0.4)
  })

  it('gives no margin when the price or the line cost is unknown', () => {
    expect(routeSpecMargin({ label: '', costs: { '1': 1 } }, 1, 1)).toBe(
      undefined
    )
    expect(routeSpecMargin({ label: '', price: 2, costs: {} }, 1, 1)).toBe(
      undefined
    )
    expect(routeMarginSummary({ ...view, specs: [] }, 'default', 0.15)).toEqual(
      { belowFloor: 0 }
    )
  })

  it('has no success rate without attempts', () => {
    expect(routeSuccessRate({ successes: 0, total: 0 })).toBeNaN()
    expect(routeSuccessRate({ successes: 1, total: 3 })).toBe(33.3)
  })
})

describe('routeNeedsAttention', () => {
  const healthy: ModelRouteView = {
    ...view,
    specs: [{ label: '', price: 1, costs: { '1': 0.5, '2': 0.5 } }],
  }

  it('passes a model with fair margins, every line on and few failures', () => {
    expect(routeNeedsAttention(healthy, ['default'], 15)).toBe(false)
  })

  it('flags a low success rate only once the day has enough attempts', () => {
    const hours = (successes: number, total: number) => [
      { ts: 0, successes, total },
    ]
    const few = { ...healthy, lines: [line(1, { hourly: hours(1, 5) })] }
    const many = { ...healthy, lines: [line(1, { hourly: hours(5, 20) })] }
    expect(routeNeedsAttention(few, ['default'], 15)).toBe(false)
    expect(routeNeedsAttention(many, ['default'], 15)).toBe(true)
  })
})

describe('route price rows', () => {
  const specs = [
    { label: '360p', price: 1.5, costs: { '1': 0.9, '2': 0.8 } },
    { label: '720p', price: 1.5, costs: { '1': 0.9, '2': 0.8 } },
    { label: '1080p', price: 1.5, costs: { '1': 0.9, '2': 1.2 } },
    { label: '4k', price: 3, costs: { '1': 0.9, '2': 0.8 } },
  ]

  it('puts options with one price and the same line costs in one row', () => {
    expect(
      groupRouteSpecs(specs, [1, 2]).map((row) => row.labels.join(' '))
    ).toEqual(['360p 720p', '1080p', '4k'])
  })

  it('ignores the cost of a line that is not shown', () => {
    expect(
      groupRouteSpecs(specs, [1]).map((row) => row.labels.join(' '))
    ).toEqual(['360p 720p 1080p', '4k'])
  })
})

describe('route generation time', () => {
  it('averages over the timed successes and keeps the longest', () => {
    expect(
      routeGenerationTime([
        { ts: 0, successes: 3, total: 4, timed: 2, seconds: 100, slowest: 70 },
        {
          ts: 3600,
          successes: 1,
          total: 1,
          timed: 1,
          seconds: 200,
          slowest: 200,
        },
      ])
    ).toEqual({ tasks: 3, average: 100, slowest: 200 })
  })

  it('has none when no success came with a time', () => {
    expect(
      routeGenerationTime([{ ts: 0, successes: 3, total: 4 }])
    ).toBeUndefined()
    expect(routeGenerationTime(undefined)).toBeUndefined()
  })
})
