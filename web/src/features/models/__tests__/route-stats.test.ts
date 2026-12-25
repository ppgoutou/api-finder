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

import { routeLineRanks, sortRouteLines } from '../lib/route-order'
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

  it('judges a model sold for video cards by what its cards bring in', () => {
    // The balance price would earn 40% on line 1; the cards earn 25%.
    const offered = {
      label: '720p',
      price: 1,
      cards: 2,
      card_charge: 0.8,
      costs: { '1': 0.6, '2': 0.95 },
    }
    // The cards do not pay for this option, so it has no margin.
    const closed = { label: '4k', price: 3, costs: { '1': 2.9, '2': 2.9 } }
    const cards: ModelRouteView = {
      ...view,
      cards_alone: true,
      specs: [offered, closed],
      group_ratios: { default: 1, vip: 0.92 },
    }
    expect(routeSpecMargin(offered, 1, 0.92, true)).toBeCloseTo(0.25)
    expect(routeSpecMargin(closed, 1, 1, true)).toBe(undefined)
    const summary = routeMarginSummary(cards, 'vip', 0.15)
    expect(summary.max).toBeCloseTo(0.25)
    expect(summary.belowFloor).toBe(1)
    expect(routeMarginSummary(cards, 'default', 0.15)).toEqual(summary)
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

describe('route line order', () => {
  const three = [line(1, { weight: 5 }), line(2, { weight: 90 }), line(3)]
  const lines = [{ channel_id: 1 }, { channel_id: 2 }, { channel_id: 3 }]
  const ids = (route: ModelRouteView, group = 'default') =>
    sortRouteLines(route, route.route, group).map((item) => item.channel_id)

  it('lists the lines in the order the server ranks them, unranked last', () => {
    const cost: ModelRouteView = {
      ...view,
      route: { mode: 'cost', lines },
      lines: [line(1, { enabled: false }), line(2), line(3)],
      orders: [{ group: 'default', order: [[3], [2]] }],
    }
    expect(ids(cost)).toEqual([3, 2, 1])
    const ranks = routeLineRanks(cost, cost.route, 'default')
    expect(ranks.get(3)).toEqual({ rank: 1, shared: false })
    expect(ranks.get(2)).toEqual({ rank: 2, shared: false })
    expect(ranks.has(1)).toBe(false)
  })

  it('gives lines split by weight the same place, the heavier first', () => {
    const plain: ModelRouteView = {
      ...view,
      route: {
        mode: 'weighted',
        lines: [
          { channel_id: 1, weight: 5 },
          { channel_id: 2, weight: 90 },
          { channel_id: 3 },
        ],
      },
      lines: three,
      orders: [{ group: 'default', order: [[1, 2], [3]] }],
    }
    expect(ids(plain)).toEqual([2, 1, 3])
    const ranks = routeLineRanks(plain, plain.route, 'default')
    expect(ranks.get(1)).toEqual({ rank: 1, shared: true })
    expect(ranks.get(3)).toEqual({ rank: 2, shared: false })
  })

  it('numbers an edited primary and backup route by its new order, skipping a line turned off', () => {
    const saved: ModelRouteView = {
      ...view,
      route: { mode: 'failover', lines },
      lines: three,
      orders: [{ group: 'default', order: [[1], [2], [3]] }],
    }
    const edited = {
      ...saved.route,
      lines: [
        { channel_id: 3 },
        { channel_id: 1, off: true },
        { channel_id: 2 },
      ],
    }
    expect(
      sortRouteLines(saved, edited, 'default').map((item) => item.channel_id)
    ).toEqual([3, 1, 2])
    const ranks = routeLineRanks(saved, edited, 'default')
    expect(ranks.get(3)?.rank).toBe(1)
    expect(ranks.has(1)).toBe(false)
    expect(ranks.get(2)?.rank).toBe(2)
  })

  it('numbers a tiered route by the tiers as edited, before it is saved', () => {
    const saved: ModelRouteView = {
      ...view,
      route: { mode: 'tiered', lines },
      lines: three,
      orders: [{ group: 'default', order: [[1, 2, 3]] }],
    }
    const edited = {
      ...saved.route,
      lines: [
        { channel_id: 1, tier: 4 },
        { channel_id: 2 },
        { channel_id: 3, tier: 1 },
      ],
    }
    const ranks = routeLineRanks(saved, edited, 'default')
    expect(ranks.get(2)).toEqual({ rank: 1, shared: true })
    expect(ranks.get(3)).toEqual({ rank: 1, shared: true })
    expect(ranks.get(1)).toEqual({ rank: 2, shared: false })
  })

  it('follows the mode and lines a user group has of its own', () => {
    const grouped: ModelRouteView = {
      ...view,
      route: {
        mode: 'failover',
        lines,
        group_routes: { vip: { mode: 'cost', off: [1] } },
      },
      lines: three.map((item) => ({ ...item, groups: ['default', 'vip'] })),
      orders: [
        { group: 'default', order: [[1], [2], [3]] },
        { group: 'vip', order: [[3], [2]] },
      ],
    }
    expect(ids(grouped)).toEqual([1, 2, 3])
    expect(ids(grouped, 'vip')).toEqual([3, 2, 1])
  })
})
