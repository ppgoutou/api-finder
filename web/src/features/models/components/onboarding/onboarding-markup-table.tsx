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
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import {
  StaticDataTable,
  type StaticDataTableColumn,
} from '@/components/data-table'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '@/components/ui/input-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { ModelPricingEntry } from '@/features/model-pricing/api'
import type { PricingCategory } from '@/features/pricing/types'
import { getCurrencyDisplay } from '@/lib/currency'
import { formatPercent } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { setPriceMarkup } from '../../api'
import {
  batchAdjustment,
  entryMarkupRows,
  FIXED_PRICE_ROW,
  marginAdjustment,
  markupRowCondition,
  officialSecondPrice,
  onboardingOfficialPricing,
  referenceTier,
  tierLineCosts,
  tierMarkups,
  type MarginBasis,
  type MarkupRow,
} from '../../lib/onboarding-markup'
import { modelsQueryKeys } from '../../lib/query-keys'
import type { OnboardingMarkup, UpstreamModelLine } from '../../types'
import { PriceSectionCard } from '../price-section-card'
import {
  OnboardingMarkupBatch,
  type MarkupBatchOperation,
} from './onboarding-markup-batch'

// The server bounds one adjustment, in USD per second, image or request,
// either way.
const MAX_ADJUSTMENT = 1000

/**
 * Supplier, group-ratio, adjustment and final price of each tier, per second
 * of video or per image, or per image of a fixed-price model.
 * The adjustment is a fixed amount customers pay on top of the group-ratio
 * price, or below it when negative; the server folds it into the charged
 * expression. A final price under the supply price is flagged but allowed.
 * The prices of another group follow its ratio: the stored price is the
 * default-group final price divided by the price factor, so the adjustment
 * scales with the group's ratio too. Each row also shows the profit and the
 * final price as a share of the official price. Margin and profit use what the
 * supplier lines cost now; a supply price the supplier has since moved, and
 * that was not applied to the price, is flagged with the new one.
 * With several supplier lines on a tier, the margin shows its range across
 * them and names the line that earns least; a target margin is reached on
 * that line by default.
 * Admin only: it shows supply prices.
 */
export function OnboardingMarkupTable(props: {
  entry: ModelPricingEntry
  markup: OnboardingMarkup | undefined
  priceFactor: number
  /** Every group's ratio, keyed by group name. */
  groupRatios: Record<string, number>
  categories: PricingCategory[]
  /**
   * The group whose prices to show, picked by the caller. When set, the
   * table has no group picker of its own.
   */
  group?: string
  /** The model's supplier lines, whose costs bound each tier's margin. */
  lines?: UpstreamModelLine[]
  /** The line the model's price is built on. */
  basisChannelId?: number
  /** Shown at the end of the title bar. */
  action?: ReactNode
}) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  useSystemConfigStore((s) => s.config.currency)
  const { meta } = getCurrencyDisplay()
  const symbol = meta.kind === 'tokens' ? '$' : meta.symbol
  const rate = meta.kind === 'tokens' ? 1 : meta.exchangeRate
  const language = i18n.resolvedLanguage || i18n.language

  const examples =
    props.entry.usage_examples ??
    props.entry.plugin_variants?.[0]?.usage_examples
  const rows = useMemo(
    () => entryMarkupRows(props.entry, props.markup),
    [props.entry, props.markup]
  )
  const lineCosts = useMemo(
    () =>
      tierLineCosts(
        props.entry,
        props.markup,
        props.lines ?? [],
        props.priceFactor
      ),
    [props.entry, props.markup, props.lines, props.priceFactor]
  )
  const perImage = rows[0]?.unit === 'image'
  const perVideo = rows[0]?.unit === 'video'
  const fixedPrice = rows.length > 0 && !rows[0].source
  const official = useMemo(
    () =>
      onboardingOfficialPricing(
        props.entry.model_name,
        props.entry.configured['billing_setting.official_price_expr'],
        props.entry.usage_schema,
        examples,
        props.categories
      ),
    [
      props.entry.model_name,
      props.entry.configured,
      props.entry.usage_schema,
      examples,
      props.categories,
    ]
  )
  const groups = Object.keys(props.groupRatios).sort()
  // The price factor is the default group's ratio, else the lowest one.
  const factorGroup =
    props.groupRatios.default === props.priceFactor
      ? 'default'
      : groups.find((name) => props.groupRatios[name] === props.priceFactor)
  const [pickedGroup, setPickedGroup] = useState<string>()
  const chosenGroup = props.group ?? pickedGroup
  const group =
    chosenGroup && chosenGroup in props.groupRatios ? chosenGroup : factorGroup
  const groupRatio =
    group === undefined ? props.priceFactor : props.groupRatios[group]
  const groupScale = groupRatio / props.priceFactor
  let unit = t('s')
  if (perImage) unit = t('image')
  else if (perVideo) unit = t('video')

  // Inputs hold display-currency text; saved markups are USD.
  const savedText = useMemo(() => {
    const text: Record<string, string> = {}
    for (const [tier, markup] of Object.entries(props.markup?.tiers ?? {})) {
      text[tier] = String(Number((markup.per_second * rate).toFixed(6)))
    }
    const perRequest = props.markup?.per_request
    if (perRequest) {
      text[FIXED_PRICE_ROW] = String(Number((perRequest * rate).toFixed(6)))
    }
    return text
  }, [props.markup, rate])
  const [draft, setDraft] = useState(savedText)
  useEffect(() => setDraft(savedText), [savedText])
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const amounts: Record<string, number> = {}
  const badInput = new Set<string>()
  const notPositive = new Set<string>()
  for (const row of rows) {
    const text = draft[row.tier]?.trim() ?? ''
    if (!text) continue
    const value = Number(text) / rate
    if (!Number.isFinite(value) || Math.abs(value) > MAX_ADJUSTMENT) {
      badInput.add(row.tier)
      continue
    }
    amounts[row.tier] = value
    if (row.supply * props.priceFactor + value <= 0) notPositive.add(row.tier)
  }
  const invalid = badInput.size > 0 || notPositive.size > 0
  const edited = new Set(
    rows
      .filter(
        (row) => (draft[row.tier]?.trim() ?? '') !== (savedText[row.tier] ?? '')
      )
      .map((row) => row.tier)
  )

  const save = useMutation({
    mutationFn: async () =>
      requireServerSuccess(
        await setPriceMarkup(
          fixedPrice
            ? {
                model_name: props.entry.model_name,
                per_request: amounts[FIXED_PRICE_ROW] ?? 0,
              }
            : {
                model_name: props.entry.model_name,
                tiers: tierMarkups(rows, amounts),
              }
        )
      ).data,
    onSuccess: async (report) => {
      queryClient.setQueryData(modelsQueryKeys.upstreamPrices(), report)
      await queryClient.invalidateQueries({
        queryKey: ['model-pricing-config'],
      })
      toast.success(t('Price adjustments saved'))
    },
  })

  if (rows.length === 0) return null
  const price = (usd: number) => `${symbol}${(usd * rate).toFixed(4)}`
  const groupFinal = (row: MarkupRow) =>
    (row.supply * props.priceFactor + (amounts[row.tier] ?? 0)) * groupScale
  const inScope = (onlySelected: boolean) =>
    rows.filter((row) => !onlySelected || selected.has(row.tier))
  // The dearest line of a tier, else its own supply price.
  const floorCost = (row: MarkupRow) =>
    Math.max(
      ...(lineCosts.get(row.tier) ?? [{ cost: row.supply }]).map(
        (line) => line.cost
      )
    )
  // What the price basis line costs now, else the supply price.
  const basisCost = (row: MarkupRow) =>
    lineCosts
      .get(row.tier)
      ?.find((line) => line.channelId === props.basisChannelId)?.cost ??
    row.supply
  const spread = (row: MarkupRow) => {
    const costs = lineCosts.get(row.tier) ?? []
    if (costs.length < 2) return undefined
    const dearest = costs.reduce((a, b) => (b.cost > a.cost ? b : a))
    const cheapest = Math.min(...costs.map((line) => line.cost))
    if (dearest.cost === cheapest) return undefined
    return { dearest, cheapest }
  }
  const hasSpread = rows.some((row) => spread(row) !== undefined)
  const applyBatch = (
    operation: MarkupBatchOperation,
    value: number,
    onlySelected: boolean,
    basis: MarginBasis
  ) => {
    const next = { ...draft }
    for (const row of inScope(onlySelected)) {
      const ratioPrice = row.supply * props.priceFactor * rate
      const cost = basis === 'floor' ? floorCost(row) : basisCost(row)
      const amount =
        operation === 'margin'
          ? marginAdjustment(value, cost * rate, ratioPrice, groupScale)
          : batchAdjustment(operation, value, ratioPrice)
      next[row.tier] = amount === 0 ? '' : String(amount)
    }
    setDraft(next)
  }
  const clearBatch = (onlySelected: boolean) => {
    const next = { ...draft }
    for (const row of inScope(onlySelected)) next[row.tier] = ''
    setDraft(next)
  }
  const toggleRow = (tier: string, checked: boolean) =>
    setSelected((current) => {
      const next = new Set(current)
      if (checked) next.add(tier)
      else next.delete(tier)
      return next
    })
  const adjustmentLabel = (row: MarkupRow) => {
    if (fixedPrice) return t('Price adjustment per image')
    if (perImage) {
      return t('Price adjustment per image for {{tier}}', { tier: row.tier })
    }
    if (perVideo) {
      return t('Price adjustment per video for {{tier}}', { tier: row.tier })
    }
    return t('Price adjustment per second for {{tier}}', { tier: row.tier })
  }
  const allSelected = rows.every((row) => selected.has(row.tier))
  const columns: StaticDataTableColumn<MarkupRow>[] = [
    {
      id: 'select',
      header: (
        <Checkbox
          aria-label={t('Select all tiers')}
          checked={allSelected}
          indeterminate={selected.size > 0 && !allSelected}
          onCheckedChange={(checked) =>
            setSelected(
              checked ? new Set(rows.map((row) => row.tier)) : new Set()
            )
          }
        />
      ),
      cell: (row) => (
        <Checkbox
          aria-label={t('Select {{tier}}', { tier: row.tier })}
          checked={selected.has(row.tier)}
          onCheckedChange={(checked) => toggleRow(row.tier, checked)}
        />
      ),
    },
    {
      id: 'condition',
      header: t('Conditions'),
      cell: (row) => (
        <div className='space-y-0.5'>
          <div>
            {markupRowCondition(
              row,
              rows.length === 1,
              props.entry.usage_schema,
              language,
              t
            )}
          </div>
          {row.reference && (
            <div className='text-muted-foreground text-xs'>
              {t('Per second of output plus reference video')}
            </div>
          )}
        </div>
      ),
    },
    {
      id: 'supply',
      header: t('Supply price'),
      className: 'text-right',
      cellClassName: 'text-muted-foreground text-right tabular-nums',
      cell: (row) => {
        const latest = basisCost(row)
        if (latest.toFixed(6) === row.supply.toFixed(6)) {
          return price(row.supply)
        }
        return (
          <div className='space-y-0.5'>
            <div>{price(row.supply)}</div>
            <div className='text-warning text-xs whitespace-normal'>
              {t('Supplier now charges {{price}}, not applied yet', {
                price: price(latest),
              })}
            </div>
          </div>
        )
      },
    },
    {
      id: 'ratio',
      header: t('Group ratio price (×{{ratio}})', { ratio: groupRatio }),
      className: 'text-right',
      cellClassName: 'text-muted-foreground text-right tabular-nums',
      cell: (row) => price(row.supply * groupRatio),
    },
    {
      id: 'markup',
      header: t('Price adjustment'),
      className: 'text-right',
      cell: (row) => (
        <InputGroup
          className={cn(
            'bg-background ml-auto w-32',
            edited.has(row.tier) && 'border-warning'
          )}
        >
          <InputGroupAddon>
            <InputGroupText>{symbol}</InputGroupText>
          </InputGroupAddon>
          <InputGroupInput
            inputMode='decimal'
            aria-label={adjustmentLabel(row)}
            aria-invalid={badInput.has(row.tier) || notPositive.has(row.tier)}
            className={cn(
              'text-right tabular-nums',
              (amounts[row.tier] ?? 0) < 0 && 'text-success'
            )}
            placeholder='0'
            value={draft[row.tier] ?? ''}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                [row.tier]: event.target.value,
              }))
            }
          />
        </InputGroup>
      ),
    },
    {
      id: 'final',
      header: t('Final price'),
      className: 'text-right',
      cellClassName: 'text-right font-semibold tabular-nums',
      cell: (row) => {
        const final = groupFinal(row)
        if (final >= floorCost(row)) return price(final)
        return (
          <div className='text-destructive space-y-0.5'>
            <div>{price(final)}</div>
            <div className='text-xs font-normal'>
              {final > 0 ? t('Below supply price') : t('Must be above 0')}
            </div>
          </div>
        )
      },
    },
    {
      id: 'margin',
      header: `${t('Gross margin')} / ${t('Profit')}`,
      className: 'text-right',
      cellClassName: 'text-right tabular-nums',
      cell: (row) => {
        const final = groupFinal(row)
        const cost = floorCost(row)
        const profit = final - cost
        const range = spread(row)
        const lowest = profit / final
        const highest = (final - (range?.cheapest ?? cost)) / final
        let margin = '—'
        if (final > 0) {
          margin = formatPercent(lowest * 100)
          if (range) margin += ` – ${formatPercent(highest * 100)}`
        }
        return (
          <div className='space-y-0.5'>
            <div
              className={cn(
                'font-medium',
                final <= 0 && 'text-muted-foreground',
                final > 0 && (lowest < 0 ? 'text-destructive' : 'text-success')
              )}
            >
              {margin}
            </div>
            <div className='text-muted-foreground text-xs'>
              {t('Profit')}{' '}
              <span className={cn(profit < 0 && 'text-destructive')}>
                {price(profit)}
              </span>
            </div>
            {final > 0 && range && (
              <div className='text-muted-foreground text-xs'>
                {t('Lowest on {{line}}', { line: range.dearest.channelName })}
              </div>
            )}
          </div>
        )
      },
    },
    {
      id: 'official',
      header: t('Share of official price'),
      className: 'text-right',
      cellClassName: 'text-right whitespace-normal tabular-nums',
      cell: (row) => {
        const officialPrice = officialSecondPrice(row, official)
        if (!officialPrice) {
          const outputSecondsOnly =
            official &&
            row.source &&
            !row.tokensPerSecond &&
            referenceTier(row.source)
          return (
            <div className='text-muted-foreground space-y-0.5'>
              <div>—</div>
              {outputSecondsOnly && (
                <div className='text-xs'>
                  {t(
                    'Official pricing also bills reference video seconds, so it does not compare per output second'
                  )}
                </div>
              )}
            </div>
          )
        }
        const share = groupFinal(row) / officialPrice
        return (
          <div className='space-y-0.5'>
            <div className='font-medium'>
              {t('{{percent}}% of official', {
                percent: Number((share * 100).toFixed(1)),
                discount: Number((share * 10).toFixed(2)),
              })}
            </div>
            <div className='text-muted-foreground text-xs'>
              {t('Official {{price}}', { price: price(officialPrice) })}
            </div>
          </div>
        )
      },
    },
  ]

  let footnote = t(
    'Prices are per second of output video. A negative adjustment lowers the price. Customers pay the final price; a new group ratio keeps the adjustment unchanged.'
  )
  if (perImage) {
    footnote = t(
      'Customers pay the final price for each image. A negative adjustment lowers the price; a new group ratio keeps the adjustment unchanged.'
    )
  } else if (perVideo) {
    footnote = t(
      'Customers pay the final price for each video, whatever its length. A negative adjustment lowers the price; a new group ratio keeps the adjustment unchanged.'
    )
  } else if (rows.some((row) => row.tokensPerSecond)) {
    footnote = t(
      'Token prices are shown per second of video at each resolution. With reference videos, the adjustment applies to output and reference seconds alike. A negative adjustment lowers the price. Customers pay the final price; a new group ratio keeps the adjustment unchanged.'
    )
  }

  return (
    <PriceSectionCard
      tone='price'
      title={t('Selling price')}
      toolbar={
        <OnboardingMarkupBatch
          symbol={symbol}
          unit={unit}
          selectedCount={selected.size}
          showMarginBasis={hasSpread}
          onApply={applyBatch}
          onClear={clearBatch}
        />
      }
      action={
        <div className='flex flex-wrap items-center gap-2'>
          {props.group === undefined && groups.length > 1 && (
            <Select
              value={group ?? null}
              items={groups.map((name) => ({
                value: name,
                label: `${name} ×${props.groupRatios[name]}`,
              }))}
              onValueChange={(value) => {
                if (value) setPickedGroup(value)
              }}
            >
              <SelectTrigger
                size='sm'
                className='bg-background w-48'
                aria-label={t('Group')}
              >
                <SelectValue placeholder={t('Group')} />
              </SelectTrigger>
              <SelectContent>
                {groups.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name} ×{props.groupRatios[name]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {props.action}
        </div>
      }
    >
      <StaticDataTable
        className='rounded-none border-0'
        tableClassName='text-sm [&_td:first-child]:pl-4 [&_th:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th:last-child]:pr-4'
        headerRowClassName='bg-brand/5 hover:bg-brand/5'
        data={rows}
        getRowKey={(row) => row.tier}
        getRowClassName={(row) =>
          selected.has(row.tier) ? 'bg-brand/5 hover:bg-brand/10' : undefined
        }
        columns={columns}
      />
      <div className='flex flex-wrap items-center justify-end gap-2 border-t px-4 py-2'>
        <div className='text-muted-foreground min-w-0 flex-1 basis-80 space-y-1 text-xs'>
          <p>
            {t('Prices in {{unit}}', { unit: `${symbol}/${unit}` })}
            {' · '}
            <span>{footnote}</span>
          </p>
          {hasSpread && (
            <p>
              {t(
                'Tiers served by several supplier lines show the margin range across them. A target margin is reached on the dearest line by default, so every line earns at least that much.'
              )}
            </p>
          )}
          {group !== factorGroup && (
            <p>
              {t(
                'Adjustments are entered for the {{base}} group; the {{group}} group pays them scaled by its ratio.',
                { base: factorGroup ?? 'default', group }
              )}
            </p>
          )}
          {badInput.size > 0 && (
            <p role='alert' className='text-destructive text-sm'>
              {t('Enter a valid adjustment amount')}
            </p>
          )}
          {notPositive.size > 0 && (
            <p role='alert' className='text-destructive text-sm'>
              {t('The final price must stay above 0')}
            </p>
          )}
        </div>
        {edited.size > 0 && (
          <div className='flex flex-wrap items-center gap-2'>
            <span role='status' className='text-warning text-sm font-medium'>
              {t('{{count}} unsaved', { count: edited.size })}
            </span>
            <Button
              size='sm'
              variant='outline'
              disabled={save.isPending}
              onClick={() => setDraft(savedText)}
            >
              {t('Undo changes')}
            </Button>
            <Button
              size='sm'
              disabled={invalid || save.isPending}
              onClick={() => save.mutate()}
            >
              {save.isPending ? t('Saving...') : t('Save price adjustments')}
            </Button>
          </div>
        )}
      </div>
    </PriceSectionCard>
  )
}
