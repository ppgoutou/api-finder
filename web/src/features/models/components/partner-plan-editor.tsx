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
import { ChevronDown } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import {
  StaticDataTable,
  type StaticDataTableColumn,
} from '@/components/data-table'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { TitledCard } from '@/components/ui/titled-card'
import type { ModelPricingEntry } from '@/features/model-pricing/api'
import { getCurrencyDisplay } from '@/lib/currency'
import { cn } from '@/lib/utils'

import {
  markupRowCondition,
  partnerPriceRows,
  withPartnerTierPrice,
  type PartnerPriceRow,
} from '../lib/onboarding-markup'
import {
  asPercent,
  parseMargin,
  partnerPricingChanges,
  type PartnerPricingChange,
} from '../lib/partner-pricing'
import type { PartnerPricing, PartnerPricingReport } from '../types'

type ModelView = {
  entry: ModelPricingEntry
  rows: PartnerPriceRow[]
  /** The draft differs from the saved price for this model. */
  changed: boolean
}

/** The key of one tier's price input. */
const inputKey = (modelName: string, tier: string) =>
  `${modelName}\u0000${tier}`

/** A margin as shown, in percent with two decimals. */
const shownMargin = (margin: number) => (margin * 100).toFixed(2)

/**
 * How a tier's margin compares with the minimum, as shown: under it, at it
 * or above it.
 */
function marginStanding(
  margin: number,
  floor: number
): 'under' | 'at' | 'above' {
  const shown = Number(shownMargin(margin))
  const shownFloor = Number(shownMargin(floor))
  if (shown < shownFloor) return 'under'
  if (shown === shownFloor) return 'at'
  return 'above'
}

type PartnerPlanEditorProps = {
  group: string
  saved: PartnerPricing
  report: PartnerPricingReport
  entries: ModelPricingEntry[]
  saving: boolean
  /** Saves the pricing; resolves once saved, rejects when refused. */
  onSave: (pricing: PartnerPricing | null) => Promise<unknown>
  /** Tells the list whether there are unsaved changes. */
  onDirtyChange: (dirty: boolean) => void
}

/**
 * One partner's prices, edited as a draft: every change is previewed in the
 * table and only saved after the admin confirms the list of changes, since
 * it reprices the customer at once. Each model's price is set once and kept;
 * the margin is the minimum it may earn over the model's cost.
 */
export function PartnerPlanEditor(props: PartnerPlanEditorProps) {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage || i18n.language
  const [draft, setDraft] = useState<PartnerPricing>(props.saved)
  const [marginInput, setMarginInput] = useState<string>()
  const [priceInputs, setPriceInputs] = useState<Record<string, string>>({})
  const [floorInputs, setFloorInputs] = useState<Record<string, string>>({})
  const [confirming, setConfirming] = useState(false)
  const [stopping, setStopping] = useState(false)
  const users = props.report.user_counts?.[props.group] ?? 0
  const { meta } = getCurrencyDisplay()
  const symbol = meta.kind === 'tokens' ? '$' : meta.symbol
  const rate = meta.kind === 'tokens' ? 1 : meta.exchangeRate

  const changes = useMemo(
    () => partnerPricingChanges(props.saved, draft),
    [props.saved, draft]
  )
  const pendingInput =
    marginInput !== undefined ||
    Object.keys(priceInputs).length > 0 ||
    Object.keys(floorInputs).length > 0
  const dirty = changes.length > 0 || pendingInput

  const onDirtyChange = props.onDirtyChange
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange])
  const updateDraft = setDraft

  const rowsOf = (plan: PartnerPricing, entry: ModelPricingEntry) =>
    partnerPriceRows(
      entry,
      props.report.supply[entry.model_name],
      plan.models?.[entry.model_name] ?? plan.margin,
      props.report.price_factor,
      plan.prices?.[entry.model_name]
    )

  const views = useMemo(() => {
    const priced: ModelView[] = []
    const removed: ModelView[] = []
    const standard: string[] = []
    const leftOut = new Set(draft.standard_models ?? [])
    // Standard by default: a model without a price or a margin of its own
    // pays the standard price until it is given one.
    const notPriced = (name: string) =>
      !!draft.standard_by_default &&
      !draft.prices?.[name] &&
      draft.models?.[name] === undefined
    const changedModels = new Set(
      changes.flatMap((change) => ('model' in change ? [change.model] : []))
    )
    // Only models on sale to the partner, those of the group it shares.
    const live = new Set(props.report.live_models?.[draft.channel_group] ?? [])
    for (const entry of props.entries) {
      const name = entry.model_name
      if (!live.has(name)) continue
      const rows = partnerPriceRows(
        entry,
        props.report.supply[name],
        draft.models?.[name] ?? draft.margin,
        props.report.price_factor,
        draft.prices?.[name]
      )
      const view = { entry, rows, changed: changedModels.has(name) }
      if (rows.length === 0) standard.push(name)
      else if (leftOut.has(name) || notPriced(name)) removed.push(view)
      else priced.push(view)
    }
    const byName = (a: ModelView, b: ModelView) =>
      a.entry.model_name.localeCompare(b.entry.model_name)
    return {
      priced: priced.sort(byName),
      removed: removed.sort(byName),
      standard: standard.sort(),
    }
  }, [draft, changes, props.entries, props.report])

  const unitOf = (row: PartnerPriceRow) => {
    if (row.row.unit === 'image') return t('image')
    if (row.row.unit === 'video') return t('video')
    return t('s')
  }
  const amount = (usd: number, row: PartnerPriceRow) =>
    `${symbol}${(usd * rate).toFixed(4)}/${unitOf(row)}`
  const perTier = (
    view: ModelView,
    render: (row: PartnerPriceRow) => React.ReactNode
  ) => (
    <div className='space-y-1'>
      {view.rows.map((row) => (
        <div key={row.row.tier} className='flex h-8 items-center'>
          {render(row)}
        </div>
      ))}
    </div>
  )

  /** A model's minimum margin: its own, else the group's. */
  const floorOf = (modelName: string) =>
    draft.floors?.[modelName] ?? draft.margin
  /** Sets a model's own minimum margin; an empty one follows the group. */
  const applyFloor = (modelName: string, value: string) => {
    setFloorInputs((inputs) => {
      const next = { ...inputs }
      delete next[modelName]
      return next
    })
    const floors = { ...draft.floors }
    if (value.trim() === '') {
      delete floors[modelName]
    } else {
      const floor = parseMargin(value)
      if (floor === undefined) {
        toast.error(t('Enter a margin from 0% to 90%'))
        return
      }
      floors[modelName] = floor
    }
    updateDraft({
      ...draft,
      floors: Object.keys(floors).length > 0 ? floors : undefined,
    })
  }
  const applyMargin = (value: string) => {
    const margin = parseMargin(value)
    if (margin === undefined) {
      toast.error(t('Enter a margin from 0% to 90%'))
      return
    }
    setMarginInput(undefined)
    updateDraft({ ...draft, margin })
  }
  const clearPriceInput = (key: string) =>
    setPriceInputs((inputs) => {
      const next = { ...inputs }
      delete next[key]
      return next
    })
  /** Sets one tier's price, entered in the display currency. */
  const applyTierPrice = (
    modelName: string,
    row: PartnerPriceRow,
    value: string
  ) => {
    const key = inputKey(modelName, row.row.tier)
    const price = draft.prices?.[modelName]
    const entered = Number(value)
    if (!price || value.trim() === '' || !Number.isFinite(entered)) {
      clearPriceInput(key)
      return
    }
    // A refused price goes back to the one in the draft.
    clearPriceInput(key)
    const usd = entered / rate
    if (usd <= 0) {
      toast.error(t('Enter a price above 0'))
      return
    }
    const floor = floorOf(modelName)
    if (row.cost !== undefined && usd < row.cost / (1 - floor) - 1e-9) {
      toast.error(
        t('This price earns less than the minimum margin of {{margin}}%', {
          margin: asPercent(floor),
        })
      )
      return
    }
    updateDraft({
      ...draft,
      prices: {
        ...draft.prices,
        [modelName]: withPartnerTierPrice(price, row.row, usd),
      },
    })
  }
  /** The tiers of a model with a cost, which can go to the minimum margin. */
  const costedRows = (view: ModelView) =>
    view.rows.filter((row) => row.set && row.cost !== undefined)
  /** Whether every costed tier of a model already earns just the minimum. */
  const atFloor = (view: ModelView) =>
    costedRows(view).every(
      (row) =>
        marginStanding(
          1 - (row.cost ?? 0) / row.partner,
          floorOf(view.entry.model_name)
        ) === 'at'
    )
  /** Sets every costed tier of a model to cost / (1 − minimum margin). */
  const setFloorPrice = (view: ModelView) => {
    const name = view.entry.model_name
    let price = draft.prices?.[name]
    if (!price) return
    for (const row of costedRows(view)) {
      price = withPartnerTierPrice(
        price,
        row.row,
        (row.cost ?? 0) / (1 - floorOf(name))
      )
      clearPriceInput(inputKey(name, row.row.tier))
    }
    updateDraft({ ...draft, prices: { ...draft.prices, [name]: price } })
  }
  const setStandardPrice = (modelName: string, standard: boolean) => {
    const others = (draft.standard_models ?? []).filter(
      (name) => name !== modelName
    )
    const next = standard ? [...others, modelName].sort() : others
    // Standard by default prices only models given a price or a margin of
    // their own: one taken back is priced once at the group's margin.
    const ownMargin =
      !standard &&
      draft.standard_by_default &&
      !draft.prices?.[modelName] &&
      draft.models?.[modelName] === undefined
    updateDraft({
      ...draft,
      standard_models: next.length > 0 ? next : undefined,
      models: ownMargin
        ? { ...draft.models, [modelName]: floorOf(modelName) }
        : draft.models,
    })
  }
  const discard = () => {
    setDraft(props.saved)
    setMarginInput(undefined)
    setPriceInputs({})
    setFloorInputs({})
  }

  /** A model's prices in a plan, tier by tier, for the confirm list. */
  const pricesText = (plan: PartnerPricing, modelName: string) => {
    const entry = props.entries.find((item) => item.model_name === modelName)
    if (!entry) return '—'
    const rows = rowsOf(plan, entry)
    if (rows.length === 0) return '—'
    return rows.map((row) => amount(row.partner, row)).join(' · ')
  }
  const describe = (change: PartnerPricingChange) => {
    const marginText = (margin?: number) =>
      margin === undefined ? t('Same as the group') : `${asPercent(margin)}%`
    switch (change.kind) {
      case 'margin':
        return [
          t('Minimum margin'),
          marginText(change.from),
          marginText(change.to),
        ]
      case 'channel_group':
        return [t('Uses the channels of'), change.from, change.to]
      case 'model_floor':
        return [
          `${change.model} · ${t('Minimum margin')}`,
          marginText(change.from),
          marginText(change.to),
        ]
      case 'model_margin':
        return [
          `${change.model} · ${t('Model margin')}`,
          marginText(change.from),
          marginText(change.to),
        ]
      case 'price':
        return [
          `${change.model} · ${t('Partner price')}`,
          pricesText(props.saved, change.model),
          pricesText(draft, change.model),
        ]
      case 'standard_by_default':
        return [
          t('Models without their own price'),
          change.to ? t('Partner price') : t('Standard price'),
          change.to ? t('Standard price') : t('Partner price'),
        ]
      case 'standard':
        return [
          change.model,
          change.standard ? t('Partner price') : t('Standard price'),
          change.standard ? t('Standard price') : t('Partner price'),
        ]
    }
  }

  /** What a price earns over its cost, coloured against the minimum. */
  const marginText = (
    cost: number | undefined,
    price: number | undefined,
    floor: number
  ) => {
    if (cost === undefined || price === undefined || price <= 0) return '—'
    const margin = 1 - cost / price
    const standing = marginStanding(margin, floor)
    return (
      <span
        className={cn(
          standing === 'under' && 'text-destructive',
          standing === 'at' && 'text-warning',
          standing === 'above' && 'text-success'
        )}
      >
        {shownMargin(margin)}%
      </span>
    )
  }
  /**
   * Takes a model off the standard price at the minimum margin price: its
   * set price is dropped and it is priced once at the group's margin.
   */
  const setStandardModelToFloor = (modelName: string) => {
    const others = (draft.standard_models ?? []).filter(
      (name) => name !== modelName
    )
    const prices = { ...draft.prices }
    delete prices[modelName]
    updateDraft({
      ...draft,
      standard_models: others.length > 0 ? others : undefined,
      prices: Object.keys(prices).length > 0 ? prices : undefined,
      models: { ...draft.models, [modelName]: floorOf(modelName) },
    })
  }

  const floorColumn: StaticDataTableColumn<ModelView> = {
    id: 'floor',
    header: t('Minimum margin (%)'),
    cell: (view) => {
      const name = view.entry.model_name
      const own = draft.floors?.[name]
      return (
        <Input
          className='h-8 w-20 font-mono'
          inputMode='decimal'
          aria-label={`${name} ${t('Minimum margin (%)')}`}
          placeholder={asPercent(draft.margin)}
          value={floorInputs[name] ?? (own === undefined ? '' : asPercent(own))}
          onChange={(event) =>
            setFloorInputs((inputs) => ({
              ...inputs,
              [name]: event.target.value,
            }))
          }
          onBlur={() => {
            if (floorInputs[name] !== undefined) {
              applyFloor(name, floorInputs[name])
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur()
          }}
        />
      )
    },
  }

  const columns: StaticDataTableColumn<ModelView>[] = [
    {
      id: 'model',
      header: t('Model'),
      cellClassName: 'font-medium',
      cell: (view) => (
        <span className={cn(view.changed && 'text-primary')}>
          {view.entry.model_name}
          {view.changed && (
            <span className='text-primary ms-2 text-xs'>{t('Edited')}</span>
          )}
        </span>
      ),
    },
    {
      id: 'condition',
      header: t('Conditions'),
      cell: (view) =>
        perTier(view, (row) =>
          markupRowCondition(
            row.row,
            view.rows.length === 1,
            view.entry.usage_schema,
            language,
            t
          )
        ),
    },
    {
      id: 'supply',
      header: t('Supply price'),
      cellClassName: 'font-mono text-muted-foreground',
      cell: (view) =>
        perTier(view, (row) =>
          row.cost === undefined ? '—' : amount(row.cost, row)
        ),
    },
    {
      id: 'standard',
      header: t('Standard price'),
      cellClassName: 'font-mono text-muted-foreground',
      cell: (view) =>
        perTier(view, (row) =>
          row.standard === undefined ? '—' : amount(row.standard, row)
        ),
    },
    {
      id: 'partner',
      header: t('Partner price'),
      cellClassName: 'font-mono font-medium',
      cell: (view) => {
        const name = view.entry.model_name
        return (
          <div className='space-y-1'>
            {view.rows.map((row) => {
              if (!row.set) {
                return (
                  <div key={row.row.tier} className='flex h-8 items-center'>
                    {amount(row.partner, row)}
                  </div>
                )
              }
              const key = inputKey(name, row.row.tier)
              const condition = markupRowCondition(
                row.row,
                view.rows.length === 1,
                view.entry.usage_schema,
                language,
                t
              )
              return (
                <div key={row.row.tier} className='flex items-center gap-1'>
                  <span className='text-muted-foreground'>{symbol}</span>
                  <Input
                    className='h-8 w-24 font-mono'
                    inputMode='decimal'
                    aria-label={`${name} ${condition} ${t('Partner price')}`}
                    value={priceInputs[key] ?? (row.partner * rate).toFixed(4)}
                    onChange={(event) =>
                      setPriceInputs((inputs) => ({
                        ...inputs,
                        [key]: event.target.value,
                      }))
                    }
                    onBlur={() => {
                      if (priceInputs[key] !== undefined) {
                        applyTierPrice(name, row, priceInputs[key])
                      }
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') event.currentTarget.blur()
                    }}
                  />
                  <span className='text-muted-foreground text-xs'>
                    /{unitOf(row)}
                  </span>
                </div>
              )
            })}
          </div>
        )
      },
    },
    {
      id: 'margin',
      header: t('Current margin'),
      cellClassName: 'font-mono',
      cell: (view) =>
        perTier(view, (row) => {
          // While a price is typed, the margin follows what is typed.
          const typed = Number(
            priceInputs[inputKey(view.entry.model_name, row.row.tier)]
          )
          const partner =
            priceInputs[inputKey(view.entry.model_name, row.row.tier)] !==
              undefined && Number.isFinite(typed)
              ? typed / rate
              : row.partner
          return marginText(row.cost, partner, floorOf(view.entry.model_name))
        }),
    },
    floorColumn,
    {
      id: 'adjust',
      header: t('Adjust price'),
      cell: (view) => {
        const floorable = costedRows(view).length > 0 && !atFloor(view)
        return (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  size='sm'
                  variant='outline'
                  aria-label={`${view.entry.model_name} ${t('Adjust price')}`}
                />
              }
            >
              {t('Adjust price')}
              <ChevronDown className='size-4' />
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end'>
              {floorable && (
                <DropdownMenuItem onClick={() => setFloorPrice(view)}>
                  {t('Set to the minimum margin price')}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                onClick={() => setStandardPrice(view.entry.model_name, true)}
              >
                {t('Change to the standard price')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )
      },
    },
  ]

  // Models at the standard price, in the same columns as the priced ones:
  // the customer pays the standard price, so it is their price here.
  const removedColumns: StaticDataTableColumn<ModelView>[] = [
    columns[0],
    columns[1],
    columns[2],
    columns[3],
    {
      id: 'partner',
      header: t('Partner price'),
      cellClassName: 'font-mono font-medium',
      cell: (view) =>
        perTier(view, (row) =>
          row.standard === undefined ? '—' : amount(row.standard, row)
        ),
    },
    {
      id: 'margin',
      header: t('Current margin'),
      cellClassName: 'font-mono',
      cell: (view) =>
        perTier(view, (row) =>
          marginText(row.cost, row.standard, floorOf(view.entry.model_name))
        ),
    },
    floorColumn,
    {
      id: 'adjust',
      header: t('Adjust price'),
      cell: (view) => {
        const name = view.entry.model_name
        const hasPrice = draft.prices?.[name] !== undefined
        const floorable = view.rows.some((row) => row.cost !== undefined)
        return (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  size='sm'
                  variant='outline'
                  aria-label={`${name} ${t('Adjust price')}`}
                />
              }
            >
              {t('Adjust price')}
              <ChevronDown className='size-4' />
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end'>
              {hasPrice && (
                <DropdownMenuItem onClick={() => setStandardPrice(name, false)}>
                  {t('Back to partner price')}
                </DropdownMenuItem>
              )}
              {floorable && (
                <DropdownMenuItem onClick={() => setStandardModelToFloor(name)}>
                  {t('Set to the minimum margin price')}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )
      },
    },
  ]

  const channelItems = props.report.group_names
    .filter((name) => name !== props.group)
    .map((name) => ({ value: name, label: name }))

  return (
    <div className='flex flex-col gap-4'>
      <div className='bg-background sticky top-0 z-10 flex flex-wrap items-end gap-3 rounded-xl border p-4'>
        <label className='flex flex-col gap-1 text-sm'>
          <span className='text-muted-foreground'>
            {t('Minimum margin (%)')}
          </span>
          <Input
            className='w-24'
            inputMode='decimal'
            aria-label={t('Minimum margin (%)')}
            value={marginInput ?? asPercent(draft.margin)}
            onChange={(event) => setMarginInput(event.target.value)}
            onBlur={() => {
              if (marginInput !== undefined) applyMargin(marginInput)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
            }}
          />
        </label>
        <label className='flex flex-col gap-1 text-sm'>
          <span className='text-muted-foreground'>
            {t('Uses the channels of')}
          </span>
          <Select
            value={draft.channel_group}
            items={channelItems}
            onValueChange={(value) => {
              if (value) updateDraft({ ...draft, channel_group: value })
            }}
          >
            <SelectTrigger className='w-44'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {channelItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <label className='flex items-center gap-2 self-center text-sm'>
          <Switch
            checked={!!draft.standard_by_default}
            onCheckedChange={(checked) =>
              updateDraft({
                ...draft,
                standard_by_default: checked ? true : undefined,
              })
            }
          />
          <span>
            {t('Models without their own price pay the standard price')}
          </span>
        </label>
        <div className='ms-auto flex flex-wrap items-center gap-2'>
          {dirty && (
            <span className='text-primary text-sm'>
              {t('{{count}} unsaved changes', { count: changes.length })}
            </span>
          )}
          <Button
            variant='outline'
            disabled={!dirty || props.saving}
            onClick={discard}
          >
            {t('Discard changes')}
          </Button>
          <Button
            disabled={changes.length === 0 || pendingInput || props.saving}
            onClick={() => setConfirming(true)}
          >
            {t('Save changes')}
          </Button>
          <Button
            variant='ghost'
            className='text-destructive'
            disabled={props.saving}
            onClick={() => setStopping(true)}
          >
            {t('Stop margin pricing')}
          </Button>
        </div>
      </div>

      <StaticDataTable
        columns={columns}
        data={views.priced}
        getRowKey={(view) => view.entry.model_name}
      />
      {views.removed.length > 0 && (
        <TitledCard
          title={t('Left at the standard price')}
          description={t(
            'You took these models off the partner price. The customer pays the standard price for them.'
          )}
        >
          <StaticDataTable
            columns={removedColumns}
            data={views.removed}
            getRowKey={(view) => view.entry.model_name}
          />
        </TitledCard>
      )}
      {views.standard.length > 0 && (
        <TitledCard
          title={t('Charged the standard price')}
          description={t(
            'These models have no supply price on record, or their price was changed by hand, so partners pay what the group they share pays.'
          )}
        >
          <p className='text-muted-foreground text-sm break-words'>
            {views.standard.join(', ')}
          </p>
        </TitledCard>
      )}

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t('Save changes to {{group}}?', { group: props.group })}
        desc={t(
          'The new prices apply at once to every request from the {{count}} users in {{group}}.',
          { count: users, group: props.group }
        )}
        className='sm:max-w-lg'
        confirmText={t('Confirm and save')}
        isLoading={props.saving}
        handleConfirm={() => {
          props
            .onSave(draft)
            .then(() => setConfirming(false))
            .catch(() => setConfirming(false))
        }}
      >
        <div className='max-h-72 overflow-auto rounded-lg border text-sm'>
          <table className='w-full'>
            <thead className='text-muted-foreground bg-muted/50 text-start'>
              <tr>
                <th className='px-3 py-2 text-start font-medium'>
                  {t('Item')}
                </th>
                <th className='px-3 py-2 text-start font-medium'>
                  {t('Before')}
                </th>
                <th className='px-3 py-2 text-start font-medium'>
                  {t('After')}
                </th>
              </tr>
            </thead>
            <tbody>
              {changes.map((change) => {
                const [item, from, to] = describe(change)
                return (
                  <tr key={item} className='border-t'>
                    <td className='px-3 py-2 font-medium'>{item}</td>
                    <td className='text-muted-foreground px-3 py-2'>{from}</td>
                    <td className='text-primary px-3 py-2'>{to}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={stopping}
        onOpenChange={setStopping}
        destructive
        title={t('Stop margin pricing for {{group}}?', { group: props.group })}
        desc={t(
          'Its {{count}} users go back to the group’s own prices and channels at once.',
          { count: users }
        )}
        confirmText={t('Stop margin pricing')}
        isLoading={props.saving}
        handleConfirm={() => {
          props
            .onSave(null)
            .then(() => setStopping(false))
            .catch(() => setStopping(false))
        }}
      />
    </div>
  )
}
