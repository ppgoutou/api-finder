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
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import {
  StaticDataTable,
  type StaticDataTableColumn,
} from '@/components/data-table'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { TitledCard } from '@/components/ui/titled-card'
import type { ModelPricingEntry } from '@/features/model-pricing/api'
import { getCurrencyDisplay } from '@/lib/currency'
import { cn } from '@/lib/utils'

import {
  markupRowCondition,
  partnerPriceRows,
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
  /** The model's own margin in the draft, if it has one. */
  ownMargin?: number
  /** The draft differs from the saved price for this model. */
  changed: boolean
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
 * One partner's price, edited as a draft: every change is previewed in the
 * table and only saved after the admin confirms the list of changes, since
 * it reprices the customer at once.
 */
export function PartnerPlanEditor(props: PartnerPlanEditorProps) {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage || i18n.language
  const [draft, setDraft] = useState<PartnerPricing>(props.saved)
  const [marginInput, setMarginInput] = useState<string>()
  const [modelInputs, setModelInputs] = useState<Record<string, string>>({})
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
    marginInput !== undefined || Object.keys(modelInputs).length > 0
  const dirty = changes.length > 0 || pendingInput

  const onDirtyChange = props.onDirtyChange
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange])
  const updateDraft = setDraft

  const views = useMemo(() => {
    const priced: ModelView[] = []
    const removed: ModelView[] = []
    const standard: string[] = []
    const leftOut = new Set(draft.standard_models ?? [])
    const changedModels = new Set(
      changes.flatMap((change) => ('model' in change ? [change.model] : []))
    )
    // Only models on sale to the partner, those of the group it shares.
    const live = new Set(props.report.live_models?.[draft.channel_group] ?? [])
    for (const entry of props.entries) {
      const name = entry.model_name
      if (!live.has(name)) continue
      const ownMargin = draft.models?.[name]
      const rows = partnerPriceRows(
        entry,
        props.report.supply[name],
        ownMargin ?? draft.margin,
        props.report.price_factor
      )
      const view = { entry, rows, ownMargin, changed: changedModels.has(name) }
      if (rows.length === 0) standard.push(name)
      else if (leftOut.has(name)) removed.push(view)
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

  const amount = (usd: number, row: PartnerPriceRow) => {
    let unit = t('s')
    if (row.row.unit === 'image') unit = t('image')
    else if (row.row.unit === 'video') unit = t('video')
    return `${symbol}${(usd * rate).toFixed(4)}/${unit}`
  }
  const perTier = (
    view: ModelView,
    render: (row: PartnerPriceRow) => React.ReactNode
  ) => (
    <div className='space-y-1'>
      {view.rows.map((row) => (
        <div key={row.row.tier}>{render(row)}</div>
      ))}
    </div>
  )

  const applyMargin = (value: string) => {
    const margin = parseMargin(value)
    if (margin === undefined) {
      toast.error(t('Enter a margin from 0% to 90%'))
      return
    }
    setMarginInput(undefined)
    updateDraft({ ...draft, margin })
  }
  const applyModelMargin = (modelName: string, value: string) => {
    const models = { ...draft.models }
    if (value.trim() === '') {
      delete models[modelName]
    } else {
      const margin = parseMargin(value)
      if (margin === undefined) {
        toast.error(t('Enter a margin from 0% to 90%'))
        return
      }
      models[modelName] = margin
    }
    setModelInputs((inputs) => {
      const next = { ...inputs }
      delete next[modelName]
      return next
    })
    updateDraft({
      ...draft,
      models: Object.keys(models).length > 0 ? models : undefined,
    })
  }
  const setStandardPrice = (modelName: string, standard: boolean) => {
    const others = (draft.standard_models ?? []).filter(
      (name) => name !== modelName
    )
    const next = standard ? [...others, modelName].sort() : others
    updateDraft({
      ...draft,
      standard_models: next.length > 0 ? next : undefined,
    })
  }
  const discard = () => {
    setDraft(props.saved)
    setMarginInput(undefined)
    setModelInputs({})
  }

  const describe = (change: PartnerPricingChange) => {
    const marginText = (margin?: number) =>
      margin === undefined ? t('Same as the group') : `${asPercent(margin)}%`
    switch (change.kind) {
      case 'margin':
        return [
          t('Gross margin'),
          marginText(change.from),
          marginText(change.to),
        ]
      case 'channel_group':
        return [t('Uses the channels of'), change.from, change.to]
      case 'model_margin':
        return [
          `${change.model} · ${t('Model margin')}`,
          marginText(change.from),
          marginText(change.to),
        ]
      case 'standard':
        return [
          change.model,
          change.standard ? t('Partner price') : t('Standard price'),
          change.standard ? t('Standard price') : t('Partner price'),
        ]
    }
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
      cell: (view) => perTier(view, (row) => amount(row.row.supply, row)),
    },
    {
      id: 'standard',
      header: t('Standard price'),
      cellClassName: 'font-mono text-muted-foreground',
      cell: (view) => perTier(view, (row) => amount(row.standard, row)),
    },
    {
      id: 'partner',
      header: t('Partner price'),
      cellClassName: 'font-mono font-medium',
      cell: (view) => perTier(view, (row) => amount(row.partner, row)),
    },
    {
      id: 'margin',
      header: t('Model margin (%)'),
      cell: (view) => {
        const name = view.entry.model_name
        const value =
          modelInputs[name] ??
          (view.ownMargin === undefined ? '' : asPercent(view.ownMargin))
        return (
          <Input
            className='h-8 w-20'
            inputMode='decimal'
            placeholder={asPercent(draft.margin)}
            value={value}
            aria-label={`${name} ${t('Model margin (%)')}`}
            onChange={(event) =>
              setModelInputs((inputs) => ({
                ...inputs,
                [name]: event.target.value,
              }))
            }
            onBlur={() => {
              if (modelInputs[name] !== undefined) {
                applyModelMargin(name, modelInputs[name])
              }
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
            }}
          />
        )
      },
    },
    {
      id: 'standard-price',
      header: '',
      cell: (view) => (
        <Button
          size='sm'
          variant='ghost'
          onClick={() => setStandardPrice(view.entry.model_name, true)}
        >
          {t('Use standard price')}
        </Button>
      ),
    },
  ]

  const removedColumns: StaticDataTableColumn<ModelView>[] = [
    columns[0],
    columns[1],
    columns[3],
    {
      id: 'restore',
      header: '',
      cell: (view) => (
        <Button
          size='sm'
          variant='outline'
          onClick={() => setStandardPrice(view.entry.model_name, false)}
        >
          {t('Back to partner price')}
        </Button>
      ),
    },
  ]

  const channelItems = props.report.group_names
    .filter((name) => name !== props.group)
    .map((name) => ({ value: name, label: name }))

  return (
    <div className='flex flex-col gap-4'>
      <div className='bg-background sticky top-0 z-10 flex flex-wrap items-end gap-3 rounded-xl border p-4'>
        <label className='flex flex-col gap-1 text-sm'>
          <span className='text-muted-foreground'>{t('Gross margin (%)')}</span>
          <Input
            className='w-24'
            inputMode='decimal'
            aria-label={t('Gross margin (%)')}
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
