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
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { getPerfMetricsSummary } from '@/features/performance-metrics/api'
import { usePricingData } from '@/features/pricing/hooks/use-pricing-data'
import { formatCardRate } from '@/features/pricing/lib/card-performance'
import { getModelDurationRange } from '@/features/pricing/lib/video-pricing'
import { requireServerSuccess } from '@/lib/server-error-message'

import {
  resolutionRank,
  useVideoSeriesPricing,
} from '../../hooks/use-video-series-pricing'

/** A site-wide rate under this is left off the home page. */
const MIN_SHOWN_SUCCESS_RATE = 80

/**
 * Measured facts under the hero: the site-wide success rate of the last 24
 * hours, how many models are on sale, the longest and sharpest video, and
 * refunds for failed tasks.
 */
export function ProofStrip() {
  const { t } = useTranslation()
  const pricing = usePricingData()
  const series = useVideoSeriesPricing()
  const summary = useQuery({
    queryKey: ['perf-metrics-summary', 'site', 24],
    queryFn: async () => requireServerSuccess(await getPerfMetricsSummary(24)),
    staleTime: 5 * 60 * 1000,
    retry: false,
    meta: { errorToast: false },
  })

  const videoSeries = series.filter((item) => item.unit === 'second')
  const imageModels = series
    .filter((item) => item.unit === 'image')
    .reduce((sum, item) => sum + item.modelNames.length, 0)
  const longestClip = pricing.models.reduce(
    (longest, model) =>
      model.unavailable
        ? longest
        : Math.max(longest, getModelDurationRange(model)?.[1] ?? 0),
    0
  )
  // Options the sort key can't place (Infinity) never count as sharpest.
  const sharpest = videoSeries
    .flatMap((item) => item.rows.map((row) => row.option.toLowerCase()))
    .filter((option) => Number.isFinite(resolutionRank(option)))
    .reduce<string | undefined>(
      (best, option) =>
        !best || resolutionRank(option) > resolutionRank(best) ? option : best,
      undefined
    )
  const successRate = summary.data?.data?.summary?.success_rate

  const facts: { value: string; label: string }[] = []
  if (
    successRate !== undefined &&
    Number.isFinite(successRate) &&
    successRate >= MIN_SHOWN_SUCCESS_RATE
  ) {
    facts.push({
      value: formatCardRate(successRate),
      label: t('Site-wide success rate, last 24 hours'),
    })
  }
  if (videoSeries.length > 0) {
    facts.push({
      value: t('{{count}} video series', { count: videoSeries.length }),
      label:
        imageModels > 0
          ? t('Plus {{count}} image models', { count: imageModels })
          : t('In the model square'),
    })
  }
  if (longestClip > 0 && sharpest) {
    facts.push({
      value: t('{{seconds}}s · {{resolution}}', {
        seconds: longestClip,
        resolution: sharpest.replace(/k$/i, 'K'),
      }),
      label: t('Longest clip / highest resolution'),
    })
  }
  facts.push({
    value: t('Refund on failure'),
    label: t('Failed tasks are refunded automatically'),
  })

  return (
    <section
      aria-label={t('Platform facts')}
      className='relative z-10 px-6 pt-10'
    >
      <dl className='border-border/60 bg-card/60 mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-5 rounded-2xl border p-5 md:grid-cols-4 md:p-6'>
        {facts.map((fact) => (
          <div key={fact.label} className='flex min-w-0 flex-col gap-1'>
            <dt className='text-muted-foreground order-2 text-sm'>
              {fact.label}
            </dt>
            <dd className='font-display order-1 text-2xl font-bold tracking-tight tabular-nums'>
              {fact.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
