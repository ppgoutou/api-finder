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
import { ChevronRight } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { StatusBadge } from '@/components/status-badge'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import type { ModelPricingEntry } from '@/features/model-pricing/api'
import { modelPricingDisplay } from '@/features/model-pricing/pricing'
import { ModelPriceCell } from '@/features/pricing/components/model-price-cell'
import { getCurrencyDisplay } from '@/lib/currency'
import { formatPercent } from '@/lib/format'
import { getLobeIcon } from '@/lib/lobe-icon'
import { cn } from '@/lib/utils'
import { useSystemConfigStore } from '@/stores/system-config-store'

import {
  PRICE_ROW_GRID,
  type PriceRange,
  type PriceRowSummary,
} from '../lib/price-row'
import type { UpstreamModelLine } from '../types'

/** A range as one text, or a single value when both ends read the same. */
function rangeText(range: PriceRange, format: (value: number) => string) {
  const low = format(range.min)
  const high = format(range.max)
  return low === high ? low : `${low} – ${high}`
}

/** The header of the price list, on the same columns as its rows. */
export function PriceRowsHeader() {
  const { t } = useTranslation()
  return (
    <div className='bg-card sticky top-0 z-10 hidden xl:block'>
      <div
        className={cn(
          'bg-brand/20 text-caption items-center px-4 py-2.5 font-medium',
          PRICE_ROW_GRID
        )}
      >
        <span />
        <span>{t('Model')}</span>
        <span className='text-right'>{t('Supply price')}</span>
        <span className='text-right'>{t('Final price')}</span>
        <span className='text-right'>{t('Gross margin')}</span>
        <span className='text-right'>{t('Share of official price')}</span>
        <span className='pl-4'>{t('Supplier lines')}</span>
      </div>
    </div>
  )
}

/**
 * One model of the price list as a row that opens: closed it sums up the
 * saved prices and flags a supplier line to look at; open it holds the
 * editable price and the supplier lines. The content mounts on first opening
 * and stays, so closing a row keeps the adjustments typed but not saved.
 */
export function PriceModelRow(props: {
  entry: ModelPricingEntry
  shownName: string
  icon: string
  priced: boolean
  summary: PriceRowSummary | undefined
  lines: UpstreamModelLine[]
  costRose: boolean
  gone: boolean
  defaultOpen: boolean
  children: ReactNode
}) {
  const { t } = useTranslation()
  useSystemConfigStore((s) => s.config.currency)
  const { meta } = getCurrencyDisplay()
  const symbol = meta.kind === 'tokens' ? '$' : meta.symbol
  const rate = meta.kind === 'tokens' ? 1 : meta.exchangeRate
  const [open, setOpen] = useState(props.defaultOpen)
  const [opened, setOpened] = useState(props.defaultOpen)
  const { entry, summary } = props
  const price = (usd: number) => `${symbol}${(usd * rate).toFixed(4)}`
  let unit = t('s')
  if (summary?.unit === 'image') unit = t('image')
  else if (summary?.unit === 'video') unit = t('video')

  const serving = props.lines.filter((line) => line.serving)
  let lineText = '—'
  if (serving.length === 1) lineText = serving[0].channel_name
  else if (serving.length > 1) {
    lineText = t('{{count}} lines', { count: serving.length })
  }
  const changed = serving.some((line) => line.changed)

  let finalPrice: ReactNode = (
    <span className='text-muted-foreground'>{t('Not priced')}</span>
  )
  if (summary) {
    finalPrice = (
      <>
        <span className='font-semibold'>{rangeText(summary.final, price)}</span>
        <span className='text-muted-foreground text-xs'> /{unit}</span>
      </>
    )
  } else if (props.priced) {
    finalPrice = (
      <span className='inline-block text-left'>
        <ModelPriceCell
          model={modelPricingDisplay(entry)}
          options={{ tokenUnit: 'M' }}
          showExpression={false}
        />
      </span>
    )
  }

  return (
    <Collapsible
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setOpened(true)
      }}
      data-slot='price-row'
      className='border-t first:border-t-0'
    >
      <CollapsibleTrigger
        title={open ? t('Collapse') : t('Expand')}
        className={cn(
          // A pressed button shrinks; on a whole row that shifts every column
          // of text sideways.
          'group hover:bg-muted/50 flex w-full cursor-pointer flex-wrap items-center gap-y-2 px-4 py-2.5 text-left text-sm tabular-nums active:transform-none!',
          PRICE_ROW_GRID,
          open && 'bg-brand/10 hover:bg-brand/10'
        )}
      >
        <ChevronRight
          aria-hidden
          className='text-muted-foreground size-4 shrink-0 group-data-[panel-open]:rotate-90'
        />
        <span className='flex min-w-40 flex-1 items-center gap-3 xl:min-w-0'>
          <span className='bg-background rounded-control flex size-9 shrink-0 items-center justify-center border'>
            {getLobeIcon(props.icon, 24)}
          </span>
          <span className='min-w-0'>
            <span
              className='block truncate font-semibold'
              title={props.shownName}
            >
              {props.shownName}
            </span>
            {props.shownName !== entry.model_name && (
              <span
                className='text-muted-foreground block truncate text-xs'
                title={entry.model_name}
              >
                {entry.model_name}
              </span>
            )}
          </span>
        </span>
        <span
          className={cn(
            'text-muted-foreground xl:text-right',
            !summary && 'max-xl:hidden'
          )}
        >
          <span className='xl:hidden'>{t('Supply price')} </span>
          {summary ? rangeText(summary.supply, price) : '—'}
        </span>
        <span className='min-w-0 xl:text-right'>{finalPrice}</span>
        <span
          className={cn(
            'font-medium xl:text-right',
            !summary?.margin && 'text-muted-foreground max-xl:hidden',
            summary?.margin &&
              (summary.margin.min < 0 ? 'text-destructive' : 'text-success')
          )}
        >
          {summary?.margin
            ? rangeText(summary.margin, (value) => formatPercent(value))
            : '—'}
        </span>
        <span
          className={cn(
            'text-muted-foreground xl:text-right',
            !summary?.official && 'max-xl:hidden'
          )}
        >
          {summary?.official
            ? t('{{percent}}% of official', {
                percent: rangeText(summary.official, (value) =>
                  String(Number(value.toFixed(1)))
                ),
                discount: rangeText(summary.official, (value) =>
                  String(Number((value / 10).toFixed(2)))
                ),
              })
            : '—'}
        </span>
        <span className='flex min-w-0 flex-wrap items-center gap-2 xl:pl-4'>
          <span
            className={cn(
              'text-muted-foreground truncate',
              serving.length === 0 && 'max-xl:hidden'
            )}
            title={lineText}
          >
            {lineText}
          </span>
          {props.gone && (
            <StatusBadge
              size='sm'
              variant='danger'
              copyable={false}
              label={t('Taken down by supplier')}
              className='bg-destructive/10'
            />
          )}
          {props.costRose && (
            <StatusBadge
              size='sm'
              variant='warning'
              copyable={false}
              label={t('Cost went up')}
              className='bg-warning/15'
            />
          )}
          {changed && !props.costRose && (
            <StatusBadge
              size='sm'
              variant='warning'
              copyable={false}
              label={t('Price changed')}
              className='bg-warning/15'
            />
          )}
        </span>
      </CollapsibleTrigger>
      {opened && (
        // Tables slide their rows in on mount, which makes the text shake.
        <CollapsibleContent keepMounted className='[&_tbody_tr]:animate-none!'>
          <div className='bg-brand/5 space-y-4 border-t p-3 sm:p-4 xl:pl-11 2xl:pl-13'>
            {props.children}
          </div>
        </CollapsibleContent>
      )}
    </Collapsible>
  )
}
