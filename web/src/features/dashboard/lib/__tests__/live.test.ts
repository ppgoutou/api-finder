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

import type {
  LiveTaskModel,
  OpsSupplierBalance,
  OpsUpstream,
} from '../../types'
import {
  binLiveProgress,
  liveModelColors,
  liveModelShares,
  liveSparklinePoints,
  liveStages,
  liveSuccessRate,
  liveTrendTotal,
  liveWalletRows,
  pushLiveSample,
} from '../live'

const model: LiveTaskModel = {
  model_name: 'video-a',
  queued: 2,
  running: 6,
  overdue: 2,
  progress: [
    { progress: 0, count: 1, overdue: 0 },
    { progress: 20, count: 2, overdue: 1 },
    { progress: 23, count: 1, overdue: 0 },
    { progress: 50, count: 2, overdue: 1 },
  ],
}

describe('binLiveProgress', () => {
  it('gathers running tasks into bins of the chosen width', () => {
    expect(binLiveProgress(model, 5)).toEqual([
      { start: 0, count: 1, overdue: 0 },
      { start: 20, count: 3, overdue: 1 },
      { start: 50, count: 2, overdue: 1 },
    ])
    expect(binLiveProgress(model, 1).map((bin) => bin.start)).toEqual([
      0, 20, 23, 50,
    ])
  })
})

describe('liveStages', () => {
  it('counts every unfinished task in exactly one stage', () => {
    const stages = liveStages(model)
    expect(stages).toEqual({ queued: 2, early: 3, late: 1, overdue: 2 })
    expect(stages.queued + stages.early + stages.late + stages.overdue).toBe(
      model.queued + model.running
    )
  })
})

describe('liveSuccessRate', () => {
  it('is null until a task has finished', () => {
    expect(liveSuccessRate(0, 0)).toBeNull()
    expect(liveSuccessRate(95, 5)).toBe(95)
  })
})

describe('liveModelColors', () => {
  it('keeps a model on its color when another model leaves the list', () => {
    const before = liveModelColors(['b', 'a', 'c'])
    const after = liveModelColors(['c', 'a', 'a'])
    expect(after.get('a')).toBe(before.get('a'))
    expect(before.get('a')).not.toBe(before.get('b'))
  })
})

describe('pushLiveSample', () => {
  it('keeps only the newest samples', () => {
    let history: number[] = []
    for (let sample = 0; sample < 40; sample++) {
      history = pushLiveSample(history, sample)
    }
    expect(history).toHaveLength(30)
    expect(history[0]).toBe(10)
    expect(history.at(-1)).toBe(39)
  })
})

describe('liveSparklinePoints', () => {
  it('draws nothing from a single sample and a flat line through the middle', () => {
    expect(liveSparklinePoints([4], 80, 20)).toBe('')
    expect(liveSparklinePoints([4, 4], 80, 20)).toBe('0.0,10.0 80.0,10.0')
    expect(liveSparklinePoints([0, 10, 5], 80, 20)).toBe(
      '0.0,20.0 40.0,0.0 80.0,10.0'
    )
  })
})

describe('liveModelShares', () => {
  const models = [
    { name: 'a', count: 10, quota: 100 },
    { name: 'b', count: 60, quota: 50 },
    { name: 'c', count: 20, quota: 800 },
    { name: 'd', count: 10, quota: 50 },
  ]
  const colors = liveModelColors(models.map((row) => row.name))

  it('ranks by the chosen metric and sums the rest into one row', () => {
    const byCount = liveModelShares(models, 'count', colors, 2)
    expect(byCount.map((row) => row.name)).toEqual(['b', 'c', ''])
    expect(byCount.map((row) => row.share)).toEqual([60, 20, 20])
    expect(byCount[2]).toMatchObject({ other: true, count: 20, quota: 150 })

    const byQuota = liveModelShares(models, 'quota', colors, 2)
    expect(byQuota.map((row) => row.name)).toEqual(['c', 'a', ''])
    expect(byQuota[0].share).toBe(80)
  })

  it('shows no share when nothing was used', () => {
    const rows = liveModelShares(
      [{ name: 'a', count: 0, quota: 0 }],
      'count',
      colors,
      5
    )
    expect(rows).toHaveLength(1)
    expect(rows[0].share).toBe(0)
  })
})

describe('liveTrendTotal', () => {
  it('sums only the hours the window shows', () => {
    const hours = Array.from({ length: 24 }, (_, index) => ({
      start: index * 3600,
      count: index,
    }))
    expect(liveTrendTotal(hours, 6)).toBe(18 + 19 + 20 + 21 + 22 + 23)
    expect(liveTrendTotal(hours, 24)).toBe(276)
  })
})

describe('liveWalletRows', () => {
  function supplier(
    host: string,
    channelIds: number[],
    balance: number | undefined
  ): OpsSupplierBalance {
    return {
      host,
      name: host,
      channels: channelIds.map((id) => ({ id, name: `ch-${id}` })),
      source: 'monitor',
      balance_usd: balance,
      error: balance == null ? 'unreachable' : undefined,
    } as OpsSupplierBalance
  }
  function upstream(channelId: number, dailyQuota: number): OpsUpstream {
    return {
      channel_id: channelId,
      name: `ch-${channelId}`,
      quota: 0,
      cost_quota: 0,
      cost_status: '',
      count: 0,
      recent_daily_quota: Array.from({ length: 7 }, () => dailyQuota),
      recent_hour_quota: dailyQuota / 24,
    } as OpsUpstream
  }

  it('puts the wallet that runs out soonest first and unreadable ones last', () => {
    const rows = liveWalletRows(
      [
        supplier('down', [9], undefined),
        supplier('idle', [5], 40),
        supplier('healthy', [3], 300),
        supplier('low', [1, 2], 30),
      ],
      // 10 USD a day on each of channels 1, 2 and 3.
      [upstream(1, 1000), upstream(2, 1000), upstream(3, 1000)],
      [
        { name: 'ch-1', channel_id: 1, count: 4, quota: 400 },
        { name: 'ch-2', channel_id: 2, count: 1, quota: 100 },
        { name: 'ch-3', channel_id: 3, count: 7, quota: 700 },
      ],
      100
    )

    expect(rows.map((row) => row.host)).toEqual([
      'low',
      'healthy',
      'idle',
      'down',
    ])
    expect(rows[0]).toMatchObject({ low: true, count: 5, quota: 500 })
    expect(rows[0].days).toBeCloseTo(1.5)
    expect(rows[1]).toMatchObject({ low: false, count: 7 })
    expect(rows[1].days).toBeCloseTo(30)
    expect(rows[2]).toMatchObject({ days: null, low: false, count: 0 })
    expect(rows[3]).toMatchObject({
      balanceUSD: null,
      days: null,
      error: 'unreachable',
    })
  })
})
