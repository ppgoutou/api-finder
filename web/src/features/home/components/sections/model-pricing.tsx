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
import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  StaticDataTable,
  staticDataTableClassNames,
  type StaticDataTableColumn,
} from '@/components/data-table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { getLobeIcon } from '@/lib/lobe-icon'
import { cn } from '@/lib/utils'

import {
  useVideoSeriesPricing,
  type SeriesPriceRow,
  type VideoSeriesPricing,
} from '../../hooks/use-video-series-pricing'

type PricingKind = 'video' | 'image'

const formatResolution = (option: string) => option.replace(/k$/i, 'K')
const formatPrice = (row: SeriesPriceRow, price = row.price) =>
  row.approximate ? `≈${price}` : price
const HEADER_CELL = cn(
  staticDataTableClassNames.compactHeaderCell,
  'whitespace-nowrap'
)
// Length and resolution give way to the prices on phones and tablets.
const WIDE_ONLY = 'hidden lg:table-cell'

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

/** One line of the table: a video series, or a single image model. */
type PricingTableRow = {
  key: string
  name: string
  icon?: string
  /** Sibling categories of a video series, such as Flash. */
  variants: string[]
  price: SeriesPriceRow
  durationRange?: readonly [number, number]
  /** Lowest and highest resolution, or the only one. */
  resolutions: string[]
}

/**
 * The image models that get a row: one from each series in turn, so a large
 * series never crowds the others out, listed series by series.
 */
function pickImageRows(
  series: VideoSeriesPricing[],
  limit: number
): SeriesPriceRow[] {
  const taken = series.map(() => 0)
  let left = limit
  let added = true
  while (left > 0 && added) {
    added = false
    for (const [index, item] of series.entries()) {
      if (left > 0 && taken[index] < item.rows.length) {
        taken[index] += 1
        left -= 1
        added = true
      }
    }
  }
  return series.flatMap((item, index) => item.rows.slice(0, taken[index]))
}

/**
 * The video series billed per second and as many image models, apart behind a
 * switch, in the category order of the model square. The models without a row
 * (videos billed per video, the other image models) are named under the table,
 * next to the link to every price in the model square.
 */
export function ModelPricing() {
  const { t } = useTranslation()
  const allSeries = useVideoSeriesPricing()
  const [kind, setKind] = useState<PricingKind>('video')
  const othersLabelId = useId()

  const byKind = useMemo(() => {
    const video = allSeries.filter((series) => series.unit === 'second')
    const image = allSeries.filter((series) => series.unit === 'image')
    const videoRows = video.flatMap((series): PricingTableRow[] => {
      if (series.billedPerVideo || !series.lowest) return []
      return [
        {
          key: series.name,
          name: series.name,
          icon: series.icon,
          variants: series.variants,
          price: series.lowest,
          durationRange: series.durationRange,
          resolutions: series.rows.map((row) => row.option),
        },
      ]
    })
    const allImages = image.flatMap((series) => series.rows)
    const pickedImages = pickImageRows(
      image,
      videoRows.length || allImages.length
    )
    const picked = new Set(pickedImages.map((row) => row.modelName))
    return {
      video: {
        series: video,
        rows: videoRows,
        others: video.flatMap((series) =>
          series.perVideoModels.map((model) => ({
            name: model.displayName,
            icon: model.icon ?? series.icon,
          }))
        ),
      },
      image: {
        series: image,
        rows: pickedImages.map((row): PricingTableRow => ({
          key: row.modelName,
          name: row.displayName,
          icon: row.icon,
          variants: [],
          price: row,
          resolutions: row.resolutions,
        })),
        others: allImages
          .filter((row) => !picked.has(row.modelName))
          .map((row) => ({ name: row.displayName, icon: row.icon })),
      },
    }
  }, [allSeries])
  const shown = byKind[kind]
  const isImage = kind === 'image'
  // Two lines of one model can share a display name.
  const others = shown.others.filter(
    (model, index, all) =>
      all.findIndex((other) => other.name === model.name) === index
  )

  const headlineDiscount = byKind.video.series.reduce<
    SeriesPriceRow['discount']
  >((best, series) => {
    if (series.billedPerVideo) return best
    const discount = getBestDiscount(series)
    return discount && (!best || discount.percentOff > best.percentOff)
      ? discount
      : best
  }, null)
  const modelCount = (list: VideoSeriesPricing[]) =>
    list.reduce((sum, series) => sum + series.modelNames.length, 0)
  const showVip = shown.rows.some((row) => row.price.vipPrice)
  const showOfficial = shown.rows.some((row) => row.price.officialPrice)
  const showDiscount = shown.rows.some((row) => row.price.discount)

  const columns: StaticDataTableColumn<PricingTableRow>[] = [
    {
      id: 'model',
      header: t('Model'),
      className: HEADER_CELL,
      // Long names wrap on phones, so the discount stays on screen.
      cellClassName: 'py-3 pe-2 max-sm:whitespace-normal',
      cell: (row) => (
        <div className='flex min-w-0 items-center gap-2 sm:gap-3'>
          <span
            aria-hidden='true'
            className='bg-muted flex size-9 shrink-0 items-center justify-center rounded-[10px]'
          >
            {/* A row whose model has no logo shows its initial. */}
            {row.icon ? (
              getLobeIcon(row.icon, 22)
            ) : (
              <span className='text-sm font-semibold'>
                {row.name.charAt(0)}
              </span>
            )}
          </span>
          <span className='min-w-0'>
            <span className='block font-semibold'>{row.name}</span>
            {row.variants.length > 0 && (
              <span className='text-muted-foreground text-caption block sm:truncate'>
                {t('Also in the series: {{models}}', {
                  models: row.variants.join(' · '),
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
      cell: (row) => (
        <>
          <span className='font-display text-base font-bold tabular-nums'>
            {formatPrice(row.price)}
          </span>{' '}
          <span className='text-muted-foreground text-xs'>
            {isImage ? t('/ image') : t('/ second')}
          </span>
          {/* Phones have no room for the official price column. */}
          {row.price.officialPrice && (
            <span className='text-muted-foreground text-caption block tabular-nums sm:hidden'>
              {t('List price')} {row.price.officialPrice}
            </span>
          )}
        </>
      ),
    },
    {
      id: 'vip',
      header: 'VIP',
      // Phones keep the price and the discount; the VIP price waits for a
      // wider screen.
      className: cn(HEADER_CELL, 'text-vip! hidden sm:table-cell'),
      cellClassName:
        'text-vip hidden py-3 font-semibold whitespace-nowrap tabular-nums sm:table-cell',
      cell: (row) =>
        row.price.vipPrice ? formatPrice(row.price, row.price.vipPrice) : '—',
    },
    {
      id: 'official',
      header: t('List price'),
      className: cn(HEADER_CELL, 'hidden sm:table-cell'),
      cellClassName:
        'text-muted-foreground hidden py-3 whitespace-nowrap tabular-nums sm:table-cell',
      cell: (row) => row.price.officialPrice ?? '—',
    },
    {
      id: 'discount',
      header: t('Official discount'),
      className: cn(HEADER_CELL, 'max-sm:whitespace-normal'),
      cellClassName: 'py-3 whitespace-nowrap',
      cell: (row) => {
        const discount = row.price.discount
        if (!discount) return <span className='text-muted-foreground'>—</span>
        const label = t('{{percentOff}}% off', {
          percentOff: discount.percentOff,
          zhe: discount.zhe,
        })
        return (
          <>
            <span className='text-destructive block font-semibold'>
              {label}
            </span>
            {/* Chinese states the discount in tenths (折), so the percentage
                goes under it; other languages already show the percentage. */}
            {!label.includes('%') && (
              <span className='text-muted-foreground text-caption block tabular-nums'>
                -{discount.percentOff}%
              </span>
            )}
          </>
        )
      },
    },
    {
      id: 'length',
      header: t('Clip length'),
      className: cn(HEADER_CELL, WIDE_ONLY),
      cellClassName: cn('py-3 whitespace-nowrap', WIDE_ONLY),
      cell: (row) =>
        row.durationRange
          ? t('{{min}}–{{max}} seconds', {
              min: row.durationRange[0],
              max: row.durationRange[1],
            })
          : '—',
    },
    {
      id: 'resolution',
      header: t('Resolution'),
      className: cn(HEADER_CELL, WIDE_ONLY),
      cellClassName: cn('py-3 whitespace-nowrap', WIDE_ONLY),
      cell: (row) => {
        const first = row.resolutions[0]
        const last = row.resolutions.at(-1)
        if (!first || !last) return '—'
        return first === last
          ? formatResolution(first)
          : `${formatResolution(first)}–${formatResolution(last)}`
      },
    },
    {
      id: 'ten',
      header: t('Price of 10 seconds'),
      className: cn(HEADER_CELL, WIDE_ONLY),
      cellClassName: cn(
        'py-3 font-semibold whitespace-nowrap tabular-nums',
        WIDE_ONLY
      ),
      cell: (row) =>
        row.price.tenSecondPrice
          ? formatPrice(row.price, row.price.tenSecondPrice)
          : '—',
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
      cell: (row) => (
        <Link
          to='/video-studio'
          search={{ model: row.price.modelName, kind }}
          aria-label={`${t('Generate')} · ${row.name}`}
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
    if (column.id === 'discount') return showDiscount
    if (column.id === 'length' || column.id === 'ten') return !isImage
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
              {isImage
                ? t(
                    'No monthly fee or minimum spend: pay only for what you generate.'
                  )
                : t(
                    'No monthly fee or minimum spend: pay only for what you generate. Prices come from the cheapest model in each series.'
                  )}
            </p>
          </div>
          {byKind.video.series.length > 0 && byKind.image.series.length > 0 && (
            <Tabs
              value={kind}
              onValueChange={(value) => setKind(value as PricingKind)}
            >
              <TabsList aria-label={t('Models and pricing')}>
                <TabsTrigger value='video'>
                  {t('Video models')} · {modelCount(byKind.video.series)}
                </TabsTrigger>
                <TabsTrigger value='image'>
                  {t('Image models')} · {modelCount(byKind.image.series)}
                </TabsTrigger>
              </TabsList>
            </Tabs>
          )}
        </div>

        {shown.rows.length > 0 && (
          <StaticDataTable
            className={cn(
              staticDataTableClassNames.sectionContainer,
              'bg-card mt-8 rounded-2xl'
            )}
            tableClassName={staticDataTableClassNames.compactTable}
            headerRowClassName={staticDataTableClassNames.mutedHeaderRow}
            getRowClassName={() => 'h-auto!'}
            columns={shownColumns}
            data={shown.rows}
            getRowKey={(row) => row.key}
            tableProps={{ 'aria-label': t('Models and pricing') }}
          />
        )}

        <div className='mt-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm'>
          {others.length > 0 && (
            <span id={othersLabelId} className='text-muted-foreground'>
              {t('More models:')}
            </span>
          )}
          <Link
            to='/pricing'
            search={{ modelType: kind }}
            className='text-brand dark:text-brand-on-dark ms-auto font-semibold hover:underline'
          >
            {t('See more model prices in the model square')} →
          </Link>
        </div>
        {others.length > 0 && (
          <ul
            aria-labelledby={othersLabelId}
            className='mt-3 grid grid-cols-2 gap-2 text-sm md:grid-cols-3 lg:grid-cols-4'
          >
            {others.map((model) => (
              <li
                key={model.name}
                className='bg-card flex min-w-0 items-center gap-2 rounded-[10px] border px-3 py-2.5 font-medium'
              >
                {model.icon && (
                  <span aria-hidden='true' className='flex shrink-0'>
                    {getLobeIcon(model.icon, 18)}
                  </span>
                )}
                <span className='min-w-0'>{model.name}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
