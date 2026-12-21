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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { PricingModel } from '@/features/pricing/types'
import { api } from '@/lib/api'

import { ProofStrip } from '../components/sections/proof-strip'

const VIDEO_MODEL: PricingModel = {
  id: 1,
  model_name: 'seedance-2.6',
  quota_type: 0,
  model_ratio: 1,
  completion_ratio: 1,
  enable_groups: ['default'],
  billing_mode: 'tiered_expr',
  billing_expr:
    'u("resolution") == "720p" ? tier("720p", u("seconds") * 0.1) : ' +
    'tier("4k", u("seconds") * 1)',
  billing_usage_schema: {
    seconds: { type: 'number', unit: 'second' },
    resolution: { enum: ['720p', '4k'] },
  },
  model_limits: { minDuration: 4, maxDuration: 15 },
}

function renderStrip(successRate: number) {
  vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
    if (url === '/api/perf-metrics/summary') {
      return {
        data: {
          success: true,
          data: {
            summary: {
              success_rate: successRate,
              avg_latency_ms: 1000,
              avg_tps: 0,
            },
            models: [],
          },
        },
      }
    }
    if (url === '/api/pricing') {
      return {
        data: {
          success: true,
          data: [VIDEO_MODEL],
          vendors: [],
          categories: [
            { id: 'c1', name: 'Seedance 2.6', models: ['seedance-2.6'] },
          ],
          group_ratio: { default: 1 },
          usable_group: {},
          supported_endpoint: {},
          auto_groups: [],
        },
      }
    }
    return { data: { success: true, data: {} } }
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <ProofStrip />
    </QueryClientProvider>
  )
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ProofStrip', () => {
  it('shows the measured site-wide success rate with the catalog facts and the refund promise', async () => {
    renderStrip(94.12)

    expect(await screen.findByText('94.1%')).toBeVisible()
    expect(
      screen.getByText('Site-wide success rate, last 24 hours')
    ).toBeVisible()
    expect(await screen.findByText('1 video series')).toBeVisible()
    expect(screen.getByText('15s · 4K')).toBeVisible()
    expect(screen.getByText('Refund on failure')).toBeVisible()
  })

  it('leaves a site-wide success rate under 80% off', async () => {
    renderStrip(72.5)

    expect(await screen.findByText('1 video series')).toBeVisible()
    expect(screen.queryByText('72.5%')).not.toBeInTheDocument()
    expect(
      screen.queryByText('Site-wide success rate, last 24 hours')
    ).not.toBeInTheDocument()
  })
})
