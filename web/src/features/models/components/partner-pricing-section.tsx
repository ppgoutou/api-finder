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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import {
  StaticDataTable,
  type StaticDataTableColumn,
} from '@/components/data-table'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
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
import {
  type ModelPricingEntry,
  useModelPricing,
} from '@/features/model-pricing/api'
import { getCurrencyDisplay } from '@/lib/currency'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { getPartnerPricing, setPartnerPricing } from '../api'
import { modelsQueryKeys } from '../lib'
import {
  markupRowCondition,
  partnerPriceRows,
  type PartnerPriceRow,
} from '../lib/onboarding-markup'
import type { PartnerPricing, PartnerPricingReport } from '../types'

/** The groups a margin is never put on: the site's own price groups. */
const SITE_GROUPS = new Set(['default', 'vip', 'auto'])

/** A margin typed as a percent, as a share; undefined when out of range. */
function parseMargin(percent: string): number | undefined {
  const value = Number(percent)
  if (percent.trim() === '' || !Number.isFinite(value)) return undefined
  if (value < 0 || value > 90) return undefined
  return Math.round(value * 100) / 10000
}

const asPercent = (margin: number) => String(Math.round(margin * 10000) / 100)

type ModelView = {
  entry: ModelPricingEntry
  rows: PartnerPriceRow[]
  /** The model's own margin, if it has one. */
  ownMargin?: number
}

/**
 * Prices for large customers at a gross margin over each model's supply
 * price. A margin-priced group pays supply / (1 - margin) and uses the
 * channels of the group it is set to share; groups not listed here, such as
 * a customer with channels of its own, keep their usual prices. Admin only:
 * it shows supply prices.
 */
export function PartnerPricingSection() {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  useSystemConfigStore((s) => s.config.currency)
  const language = i18n.resolvedLanguage || i18n.language
  const report = useQuery({
    queryKey: modelsQueryKeys.partnerPricing(),
    queryFn: async () => requireServerSuccess(await getPartnerPricing()).data,
  })
  const pricing = useModelPricing()
  const [selected, setSelected] = useState<string>()
  const [newGroup, setNewGroup] = useState<string>()
  const [marginInput, setMarginInput] = useState<string>()
  const [channelGroup, setChannelGroup] = useState<string>()
  const [modelInputs, setModelInputs] = useState<Record<string, string>>({})

  const save = useMutation({
    mutationFn: async (args: {
      group: string
      pricing: PartnerPricing | null
    }) =>
      requireServerSuccess(await setPartnerPricing(args.group, args.pricing))
        .data,
    onSuccess: (next: PartnerPricingReport | undefined) => {
      queryClient.setQueryData(modelsQueryKeys.partnerPricing(), next)
      setMarginInput(undefined)
      setChannelGroup(undefined)
      setModelInputs({})
      toast.success(t('Saved successfully'))
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const groups = report.data?.groups ?? {}
  const partnerNames = Object.keys(groups).sort()
  const group =
    selected && groups[selected] ? selected : (partnerNames[0] ?? undefined)
  const current = group ? groups[group] : undefined
  const { meta } = getCurrencyDisplay()
  const symbol = meta.kind === 'tokens' ? '$' : meta.symbol
  const rate = meta.kind === 'tokens' ? 1 : meta.exchangeRate

  const views = useMemo(() => {
    const priced: ModelView[] = []
    const removed: ModelView[] = []
    const standard: string[] = []
    if (!current || !report.data) return { priced, removed, standard }
    const leftOut = new Set(current.standard_models ?? [])
    for (const entry of pricing.data?.entries ?? []) {
      const ownMargin = current.models?.[entry.model_name]
      const rows = partnerPriceRows(
        entry,
        report.data.supply[entry.model_name],
        ownMargin ?? current.margin,
        report.data.price_factor
      )
      if (rows.length === 0) {
        standard.push(entry.model_name)
      } else if (leftOut.has(entry.model_name)) {
        removed.push({ entry, rows, ownMargin })
      } else {
        priced.push({ entry, rows, ownMargin })
      }
    }
    const byName = (a: ModelView, b: ModelView) =>
      a.entry.model_name.localeCompare(b.entry.model_name)
    priced.sort(byName)
    removed.sort(byName)
    return { priced, removed, standard: standard.sort() }
  }, [current, pricing.data, report.data])

  if (report.isError || pricing.isError) {
    return <ErrorState />
  }
  if (!report.data || !pricing.data) return <LoadingState />

  const groupNames = report.data.group_names
  const candidates = groupNames.filter(
    (name) => !SITE_GROUPS.has(name) && !groups[name]
  )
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

  const saveGroup = (name: string, next: PartnerPricing) =>
    save.mutate({ group: name, pricing: next })
  const saveModelMargin = (modelName: string, value: string) => {
    if (!group || !current) return
    const models = { ...current.models }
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
    saveGroup(group, { ...current, models })
  }

  const setStandardPrice = (modelName: string, standard: boolean) => {
    if (!group || !current) return
    const others = (current.standard_models ?? []).filter(
      (name) => name !== modelName
    )
    saveGroup(group, {
      ...current,
      standard_models: standard ? [...others, modelName].sort() : others,
    })
  }

  const columns: StaticDataTableColumn<ModelView>[] = [
    {
      id: 'model',
      header: t('Model'),
      cellClassName: 'font-medium',
      cell: (view) => view.entry.model_name,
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
          <div className='flex items-center gap-2'>
            <Input
              className='h-8 w-20'
              inputMode='decimal'
              placeholder={current ? asPercent(current.margin) : ''}
              value={value}
              aria-label={t('Model margin (%)')}
              onChange={(event) =>
                setModelInputs((inputs) => ({
                  ...inputs,
                  [name]: event.target.value,
                }))
              }
            />
            {modelInputs[name] !== undefined && (
              <Button
                size='sm'
                variant='outline'
                disabled={save.isPending}
                onClick={() => saveModelMargin(name, modelInputs[name])}
              >
                {t('Save')}
              </Button>
            )}
          </div>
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
          disabled={save.isPending}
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
          disabled={save.isPending}
          onClick={() => setStandardPrice(view.entry.model_name, false)}
        >
          {t('Back to partner price')}
        </Button>
      ),
    },
  ]

  const groupItems = groupNames
    .filter((name) => name !== group)
    .map((name) => ({ value: name, label: name }))

  return (
    <div className='flex min-h-0 flex-col gap-4 overflow-auto'>
      <TitledCard
        title={t('Partner prices')}
        description={t(
          'A partner group pays each model’s supply price / (1 − margin) and uses the channels of the group it shares. Groups not listed here keep their usual prices and channels. Models whose price was set by hand have no supply price here and keep the standard price.'
        )}
      >
        <div className='flex flex-wrap items-end gap-3'>
          {partnerNames.length > 0 && (
            <label className='flex flex-col gap-1 text-sm'>
              <span className='text-muted-foreground'>
                {t('Partner group')}
              </span>
              <Select
                value={group}
                items={partnerNames.map((name) => ({
                  value: name,
                  label: name,
                }))}
                onValueChange={(value) => {
                  if (value) {
                    setSelected(value)
                    setMarginInput(undefined)
                    setChannelGroup(undefined)
                    setModelInputs({})
                  }
                }}
              >
                <SelectTrigger className='w-44'>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {partnerNames.map((name) => (
                    <SelectItem key={name} value={name}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
          )}
          {current && group && (
            <>
              <label className='flex flex-col gap-1 text-sm'>
                <span className='text-muted-foreground'>
                  {t('Gross margin (%)')}
                </span>
                <Input
                  className='w-24'
                  inputMode='decimal'
                  value={marginInput ?? asPercent(current.margin)}
                  onChange={(event) => setMarginInput(event.target.value)}
                />
              </label>
              <label className='flex flex-col gap-1 text-sm'>
                <span className='text-muted-foreground'>
                  {t('Uses the channels of')}
                </span>
                <Select
                  value={channelGroup ?? current.channel_group}
                  items={groupItems}
                  onValueChange={(value) => {
                    if (value) setChannelGroup(value)
                  }}
                >
                  <SelectTrigger className='w-44'>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {groupItems.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
              <Button
                disabled={
                  save.isPending ||
                  (marginInput === undefined && channelGroup === undefined)
                }
                onClick={() => {
                  const margin =
                    marginInput === undefined
                      ? current.margin
                      : parseMargin(marginInput)
                  if (margin === undefined) {
                    toast.error(t('Enter a margin from 0% to 90%'))
                    return
                  }
                  saveGroup(group, {
                    ...current,
                    margin,
                    channel_group: channelGroup ?? current.channel_group,
                  })
                }}
              >
                {t('Save')}
              </Button>
              <Button
                variant='outline'
                disabled={save.isPending}
                onClick={() => {
                  if (
                    window.confirm(
                      t(
                        'Stop margin pricing for {{group}}? Its users go back to the group’s own prices and channels.',
                        { group }
                      )
                    )
                  ) {
                    save.mutate({ group, pricing: null })
                    setSelected(undefined)
                  }
                }}
              >
                {t('Stop margin pricing')}
              </Button>
            </>
          )}
        </div>
        {candidates.length > 0 && (
          <div className='mt-4 flex flex-wrap items-end gap-3 border-t pt-4'>
            <label className='flex flex-col gap-1 text-sm'>
              <span className='text-muted-foreground'>
                {t('Add a partner group')}
              </span>
              <Select
                value={newGroup}
                items={candidates.map((name) => ({ value: name, label: name }))}
                onValueChange={(value) => {
                  if (value) setNewGroup(value)
                }}
              >
                <SelectTrigger className='w-44'>
                  <SelectValue placeholder={t('Choose a group')} />
                </SelectTrigger>
                <SelectContent>
                  {candidates.map((name) => (
                    <SelectItem key={name} value={name}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <Button
              variant='outline'
              disabled={!newGroup || save.isPending}
              onClick={() => {
                if (!newGroup) return
                saveGroup(newGroup, { margin: 0.28, channel_group: 'default' })
                setSelected(newGroup)
                setNewGroup(undefined)
              }}
            >
              {t('Add with 28% margin')}
            </Button>
          </div>
        )}
      </TitledCard>

      {current ? (
        <>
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
        </>
      ) : (
        <EmptyState
          title={t('No partner group yet')}
          description={t(
            'Create the customer’s group with a group ratio first, move the customer into it, then add it here.'
          )}
        />
      )}
    </div>
  )
}
