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
import { Link } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  StaticDataTable,
  staticDataTableClassNames,
  type StaticDataTableColumn,
} from '@/components/data-table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useCardPerformance } from '@/features/pricing/hooks/use-card-performance'
import {
  CARD_RATE_TEXT_CLASS,
  CARD_VERDICT_LABEL,
  cardRateGrade,
  cardVerdict,
  formatApproxLatency,
  formatCardLatency,
  formatCardRate,
} from '@/features/pricing/lib/card-performance'
import { getLobeIcon } from '@/lib/lobe-icon'
import { cn } from '@/lib/utils'

import {
  useVideoSeriesPricing,
  type SeriesPriceRow,
  type VideoSeriesPricing,
} from '../../hooks/use-video-series-pricing'

type PricingKind = 'video' | 'image'

const formatResolution = (option: string) => option.replace(/k$/i, 'K')
const formatPrice = (row: SeriesPriceRow) =>
  row.approximate ? `≈${row.price}` : row.price
const HEADER_CELL = cn(
  staticDataTableClassNames.compactHeaderCell,
  'whitespace-nowrap'
)
// Length, resolution and performance give way to the prices on phones.
const WIDE_ONLY = 'hidden md:table-cell'

/** The deepest discount of any resolution, for the headline. */
function getBestDiscount(series: VideoSeriesPricing) {
  return series.rows.reduce<SeriesPriceRow['discount']>(
    (best, row) =>
      row.discount && (!best || row.discount.percentOff > best.percentOff)
        ? row.discount
        : best,
    null
  )
}

/**
 * Every video and image series of the model square in one table, video and
 * image apart behind a switch, in category order. Each row shows the series'
 * lowest price and links on to the studio.
 */
export function ModelPricing() {
  const { t } = useTranslation()
  const allSeries = useVideoSeriesPricing()
  const [kind, setKind] = useState<PricingKind>('video')

  // Rows keep the category order the admin set in the model square.
  const byKind = useMemo(
    () => ({
      video: allSeries.filter((series) => series.unit === 'second'),
      image: allSeries.filter((series) => series.unit === 'image'),
    }),
    [allSeries]
  )
  const shownKind = byKind[kind].length > 0 ? kind : 'video'
  const seriesList = byKind[shownKind]

  // One request covers the model each row quotes.
  const headlineModels = useMemo(
    () =>
      allSeries.flatMap((series) => {
        const name = series.lowest?.modelName
        return name ? [name] : []
      }),
    [allSeries]
  )
  const performance = useCardPerformance(headlineModels)

  const headlineDiscount = byKind.video.reduce<SeriesPriceRow['discount']>(
    (best, series) => {
      const discount = getBestDiscount(series)
      return discount && (!best || discount.percentOff > best.percentOff)
        ? discount
        : best
    },
    null
  )
  const modelCount = (list: VideoSeriesPricing[]) =>
    list.reduce((sum, series) => sum + series.modelNames.length, 0)
  const isImage = shownKind === 'image'
  const showVip = seriesList.some((series) => series.lowest?.vipPrice)
  const showOfficial =
    !isImage && seriesList.some((series) => series.lowest?.discount)

  const columns: StaticDataTableColumn<VideoSeriesPricing>[] = [
    {
      id: 'model',
      header: t('Model'),
      className: HEADER_CELL,
      cellClassName: 'py-3 pe-2',
      cell: (series) => (
        <div className='flex min-w-0 items-center gap-3'>
          <span
            aria-hidden='true'
            className='bg-muted flex size-9 shrink-0 items-center justify-center rounded-[10px]'
          >
            {/* A series whose models have no logo shows its initial. */}
            {series.icon ? (
              getLobeIcon(series.icon, 22)
            ) : (
              <span className='text-sm font-semibold'>
                {series.name.charAt(0)}
              </span>
            )}
          </span>
          <span className='min-w-0'>
            <span className='block font-semibold'>{series.name}</span>
            {series.variants.length > 0 && (
              <span className='text-muted-foreground text-caption block truncate'>
                {t('Also in the series: {{models}}', {
                  models: series.variants.join(' · '),
                })}
              </span>
            )}
          </span>
        </div>
      ),
    },
    {
      id: 'price',
      header: t('From'),
      className: HEADER_CELL,
      cellClassName: 'py-3 whitespace-nowrap',
      cell: (series) => {
        const headline = series.lowest
        if (!headline) return '—'
        let unit = t('/ second')
        if (isImage) unit = t('/ image')
        else if (series.billedPerVideo) unit = t('/ video')
        return (
          <>
            <span className='font-display text-base font-bold tabular-nums'>
              {formatPrice(headline)}
            </span>{' '}
            <span className='text-muted-foreground text-xs'>{unit}</span>
          </>
        )
      },
    },
    {
      id: 'vip',
      header: 'VIP',
      // Phones keep the price and the discount; the VIP price waits for a
      // wider screen.
      className: cn(HEADER_CELL, 'text-vip! hidden sm:table-cell'),
      cellClassName:
        'text-vip hidden py-3 font-semibold whitespace-nowrap tabular-nums sm:table-cell',
      cell: (series) => {
        const headline = series.lowest
        return headline?.vipPrice
          ? formatPrice({ ...headline, price: headline.vipPrice })
          : '—'
      },
    },
    {
      id: 'official',
      header: t('List price'),
      className: HEADER_CELL,
      cellClassName: 'py-3 whitespace-nowrap',
      cell: (series) => {
        const discount = series.lowest?.discount
        if (!discount) return <span className='text-muted-foreground'>—</span>
        return (
          <span className='text-destructive font-semibold'>
            {t('{{percentOff}}% off', {
              percentOff: discount.percentOff,
              zhe: discount.zhe,
            })}
          </span>
        )
      },
    },
    {
      id: 'length',
      header: isImage ? t('Includes') : t('Clip length'),
      className: cn(HEADER_CELL, WIDE_ONLY),
      cellClassName: cn('py-3 whitespace-nowrap', WIDE_ONLY),
      cell: (series) => {
        if (isImage) {
          return t('{{count}} models', { count: series.modelNames.length })
        }
        return series.durationRange
          ? t('{{min}}–{{max}} seconds', {
              min: series.durationRange[0],
              max: series.durationRange[1],
            })
          : '—'
      },
    },
    {
      id: 'resolution',
      header: t('Resolution'),
      className: cn(HEADER_CELL, WIDE_ONLY),
      cellClassName: cn('py-3 whitespace-nowrap', WIDE_ONLY),
      cell: (series) => {
        const first = series.rows[0]
        const last = series.rows.at(-1)
        if (!first || !last) return '—'
        return first === last
          ? formatResolution(first.option)
          : `${formatResolution(first.option)}–${formatResolution(last.option)}`
      },
    },
    {
      id: 'performance',
      header: t('Success rate · time'),
      className: cn(HEADER_CELL, WIDE_ONLY),
      cellClassName: cn('py-3 whitespace-nowrap', WIDE_ONLY),
      cell: (series) => {
        const name = series.lowest?.modelName
        const item = name ? performance.get(name) : undefined
        if (!item || !Number.isFinite(item.successRate)) {
          return (
            <span className='text-muted-foreground'>
              {t('Collecting data')}
            </span>
          )
        }
        // Too few requests for a rate: a verdict and a rounded time, as on
        // the model square cards.
        if (item.sample === 'few') {
          const verdict = cardVerdict(item.successRate)
          return (
            <>
              <span
                className={
                  verdict === 'collecting'
                    ? 'text-muted-foreground'
                    : 'text-success'
                }
              >
                {t(CARD_VERDICT_LABEL[verdict])}
              </span>
              {verdict !== 'collecting' && item.avgLatencyMs > 0 && (
                <span className='text-muted-foreground'>
                  {' · '}
                  {formatApproxLatency(item.avgLatencyMs, t)}
                </span>
              )}
            </>
          )
        }
        const latency = formatCardLatency(item.avgLatencyMs, t)
        const grade = cardRateGrade(item.successRate)
        // The home page leaves a rate under 80% out and keeps the time; the
        // model square still shows every rate.
        if (grade === 'down') {
          return <span className='text-muted-foreground'>{latency}</span>
        }
        return (
          <>
            <span
              className={cn(
                'font-semibold tabular-nums',
                CARD_RATE_TEXT_CLASS[grade]
              )}
            >
              {formatCardRate(item.successRate)}
            </span>
            <span className='text-muted-foreground'>
              {' · '}
              {latency}
            </span>
          </>
        )
      },
    },
    {
      id: 'try',
      header: <span className='sr-only'>{t('Generate')}</span>,
      className: cn(
        HEADER_CELL,
        staticDataTableClassNames.actionHeaderCell,
        'hidden sm:table-cell'
      ),
      cellClassName: cn(
        'hidden py-3 sm:table-cell',
        staticDataTableClassNames.actionCell
      ),
      cell: (series) => (
        <Link
          to='/video-studio'
          search={{ model: series.lowest?.modelName, kind: shownKind }}
          aria-label={`${t('Generate')} · ${series.name}`}
          className='text-brand dark:text-brand-on-dark text-sm font-semibold whitespace-nowrap hover:underline'
        >
          {t('Generate')} →
        </Link>
      ),
    },
  ]
  const shownColumns = columns.filter((column) => {
    if (column.id === 'vip') return showVip
    if (column.id === 'official') return showOfficial
    if (column.id === 'resolution') return !isImage
    return true
  })

  return (
    <section
      id='pricing'
      className='relative z-10 scroll-mt-20 px-6 py-14 md:py-20'
    >
      <div className='mx-auto max-w-6xl'>
        <div className='flex flex-wrap items-end justify-between gap-4'>
          <div>
            <h2 className='cinema-reveal text-heading-2'>
              {headlineDiscount
                ? t(
                    'Video billed per second, images per image, up to {{percentOff}}% off official prices',
                    {
                      percentOff: headlineDiscount.percentOff,
                      zhe: headlineDiscount.zhe,
                    }
                  )
                : t('Video billed per second, images per image')}
            </h2>
            <p className='text-muted-foreground mt-3 max-w-2xl'>
              {t(
                'No monthly fee or minimum spend: pay only for what you generate. Prices come from the cheapest model in each series.'
              )}
            </p>
          </div>
          {byKind.video.length > 0 && byKind.image.length > 0 && (
            <Tabs
              value={shownKind}
              onValueChange={(value) => setKind(value as PricingKind)}
            >
              <TabsList aria-label={t('Models and pricing')}>
                <TabsTrigger value='video'>
                  {t('Video models')} · {modelCount(byKind.video)}
                </TabsTrigger>
                <TabsTrigger value='image'>
                  {t('Image models')} · {modelCount(byKind.image)}
                </TabsTrigger>
              </TabsList>
            </Tabs>
          )}
        </div>

        {seriesList.length > 0 && (
          <StaticDataTable
            className={cn(
              staticDataTableClassNames.sectionContainer,
              'bg-card mt-8 rounded-2xl'
            )}
            tableClassName={staticDataTableClassNames.compactTable}
            headerRowClassName={staticDataTableClassNames.mutedHeaderRow}
            getRowClassName={() => 'h-auto!'}
            columns={shownColumns}
            data={seriesList}
            getRowKey={(series) => series.name}
            tableProps={{ 'aria-label': t('Models and pricing') }}
          />
        )}

        <p className='text-muted-foreground mt-4 flex flex-wrap items-center justify-between gap-3 text-sm'>
          <span>
            {t(
              'Prices per resolution and every model are in the model square.'
            )}
          </span>
          <Link
            to='/pricing'
            className='text-brand dark:text-brand-on-dark font-semibold hover:underline'
          >
            {t('See prices in the model square')} →
          </Link>
        </p>
      </div>
    </section>
  )
}
