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
import { Link } from '@tanstack/react-router'
import { RefreshCw, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  type ModelPricingEntry,
  useCanEditModelPricing,
  useModelPricing,
} from '@/features/model-pricing/api'
import { useSystemOptions } from '@/features/system-settings/hooks/use-system-options'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import {
  acknowledgeUpstreamPrices,
  applyUpstreamPrice,
  takeDownUpstreamModel,
  checkUpstreamPrices,
  getModels,
  getUpstreamPrices,
  getVendors,
} from '../api'
import { SERVED_MODELS_PARAMS } from '../constants'
import { modelsQueryKeys, vendorsQueryKeys } from '../lib'
import { hasEffectivePricing } from '../lib/onboarding'
import { entryMarkupRows, parseGroupRatios } from '../lib/onboarding-markup'
import { priceRowSummary } from '../lib/price-row'
import {
  parsePricingCategories,
  PRICING_CATEGORIES_OPTION_KEY,
} from '../lib/pricing-categories'
import type {
  Model,
  UpstreamApplyMarkup,
  UpstreamModelLine,
  UpstreamPriceReport,
} from '../types'
import { ModelMutateDrawer } from './drawers/model-mutate-drawer'
import { OnboardingMarkupTable } from './onboarding/onboarding-markup-table'
import { UpstreamPriceDialog } from './onboarding/onboarding-upstream-price-dialog'
import { PriceModelRow, PriceRowsHeader } from './price-model-row'
import { PriceOtherBody } from './price-other-body'
import { PriceUpstreamLines } from './price-upstream-lines'
import { WithdrawnDescriptionDialog } from './withdrawn-description-dialog'

/** The filter value that lists every priced model. */
const ALL = '__all__'

type ModelKind = 'video' | 'image'

/**
 * How a model is priced: by supplier tiers the price table shows, another
 * way the full pricing editor edits, or not at all yet.
 */
type PricingKind = 'tiers' | 'other' | 'unpriced'

type SaleStatus = 'on' | 'off'

/** The sale status picker starts on models visitors can buy now. */
const ON_SALE: SaleStatus = 'on'

/** The upstream picker value that lists models whose supplier cost rose. */
const COST_ROSE = 'cost-rose'

/** The upstream picker value that lists models a supplier dropped. */
const GONE = 'gone'

/**
 * The upstream picker value that lists the models the price tab badge
 * counts: a supplier price changed or a supplier dropped the model.
 */
const NEEDS_ACTION = 'needs-action'

/**
 * The models the price tab badge counts: a serving line's supplier price
 * differs from the handled one, its cost rose, or the supplier dropped the
 * model. Models sold for video cards alone are priced by the check itself.
 */
function modelsToHandle(report: UpstreamPriceReport): Set<string> {
  const cards = new Set(report.card_models ?? [])
  const names = [
    ...(report.cost_rises ?? []).map((rise) => rise.model_name),
    ...(report.gone_lines ?? []).map((line) => line.model_name),
    ...Object.entries(report.lines ?? {})
      .filter(([, lines]) =>
        lines.some((line) => line.serving && line.changed && !line.gone)
      )
      .map(([name]) => name),
  ]
  return new Set(names.filter((name) => !cards.has(name)))
}

/** Whether a serving supplier line of the model waits for review. */
function hasUpstreamChange(lines: UpstreamModelLine[] | undefined): boolean {
  return (lines ?? []).some(
    (line) => line.serving && (line.changed || line.gone)
  )
}

type FilterItem = { value: string; label: string }

type FilterSelectProps = {
  label: string
  value: string
  items: FilterItem[]
  onChange: (value: string) => void
}

/** One picker of the filter bar; its first item lists every model. */
function FilterSelect(props: FilterSelectProps) {
  return (
    <Select
      value={props.value}
      items={props.items}
      onValueChange={(value) => {
        if (value) props.onChange(value)
      }}
    >
      <SelectTrigger className='w-44' aria-label={props.label}>
        <SelectValue placeholder={props.label} />
      </SelectTrigger>
      <SelectContent>
        {props.items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** The name rule of a model matched by its exact name. */
const NAME_RULE_EXACT = 0

/**
 * Every priced model's price table, the one the onboarding workbench shows,
 * so each model's adjustment can be changed and saved on its own; a save
 * rewrites the charged price at once. The group picker on top sets the
 * group whose prices every table shows and lists only the models that group
 * can call; all models show the base group's prices. The channel and type
 * pickers narrow the list to the models a channel serves and to video or
 * image models. The sale status picker starts on the models the public model
 * square lists, so prices kept for models taken off sale stay out of the
 * way until asked for. Each model is a row with its logo and saved prices that
 * opens to edit them, titled with the name visitors see, the API name under
 * it; search and sorting use the visitor name. Under each price table, every supplier line shows its cost then and now and its margin; the
 * latest supplier prices are fetched for one model or for all, and a changed
 * line is applied or marked handled from here.
 * Admin only: it shows supply prices.
 */
export function PricesSection(props: {
  /** Shows only this model, without the filter bar. */
  modelName?: string
}) {
  const { t } = useTranslation()
  const canEdit = useCanEditModelPricing()
  const [group, setGroup] = useState(ALL)
  const [channel, setChannel] = useState(ALL)
  const [kind, setKind] = useState(ALL)
  // Until the admin picks, the page opens on the models the price tab badge
  // counts when there are any, in every sale status: a hidden model is still
  // callable, so it needs handling too.
  const [pickedSale, setSale] = useState<string>()
  const [search, setSearch] = useState('')
  const [pickedUpstream, setUpstream] = useState<string>()
  const [pricingKind, setPricingKind] = useState(ALL)
  // The model whose price the full pricing editor edits.
  const [editing, setEditing] = useState<Model | null>(null)
  // A model priced from its supplier's price for the first time.
  const [firstPrice, setFirstPrice] = useState<string | null>(null)
  const [review, setReview] = useState<{
    modelName: string
    channelId: number
  } | null>(null)
  const queryClient = useQueryClient()

  const pricing = useModelPricing([], canEdit)
  const report = useQuery({
    queryKey: modelsQueryKeys.upstreamPrices(),
    queryFn: async () => requireServerSuccess(await getUpstreamPrices()).data,
    enabled: canEdit,
  })
  // The admin model list gives each model the groups of its enabled
  // channels. The public pricing list is no source: it keeps only the groups
  // the viewer may use. Channel models without metadata come as exact names.
  const served = useQuery({
    queryKey: modelsQueryKeys.list(SERVED_MODELS_PARAMS),
    queryFn: async () =>
      requireServerSuccess(await getModels(SERVED_MODELS_PARAMS)).data,
    enabled: canEdit,
  })
  // Only the logo of a model without its own comes from here.
  const vendors = useQuery({
    queryKey: vendorsQueryKeys.list(),
    queryFn: async () =>
      requireServerSuccess(await getVendors({ page_size: 1000 })),
    enabled: canEdit,
  })
  const options = useSystemOptions()

  const storeReport = (next: UpstreamPriceReport | undefined) => {
    queryClient.setQueryData(modelsQueryKeys.upstreamPrices(), next)
    // The admin sidebar counts the same models.
    if (next) {
      queryClient.setQueryData(modelsQueryKeys.costRises(), [
        ...modelsToHandle(next),
      ])
    }
  }
  const fetchLatest = useMutation({
    mutationFn: async (modelNames: string[] | undefined) =>
      requireServerSuccess(await checkUpstreamPrices(modelNames)).data,
    onSuccess: async (next, modelNames) => {
      storeReport(next)
      await queryClient.invalidateQueries({
        queryKey: ['model-pricing-config'],
      })
      const lines = next?.lines ?? {}
      const names = modelNames ?? Object.keys(lines)
      const changed = names.filter((name) => hasUpstreamChange(lines[name]))
      const failed = (next?.channels ?? []).filter(
        (channel) => channel.status === 'error'
      )
      if (failed.length > 0) {
        toast.error(
          t('Could not read the prices of {{names}}', {
            names: failed.map((channel) => channel.name).join(', '),
          })
        )
      }
      toast.success(
        changed.length > 0
          ? t('{{count}} models have supplier price changes', {
              count: changed.length,
            })
          : t('Supplier prices unchanged')
      )
    },
  })
  const applyPrice = useMutation({
    mutationFn: async (request: {
      model_name: string
      channel_id: number
      markup?: UpstreamApplyMarkup
    }) => requireServerSuccess(await applyUpstreamPrice(request)).data,
    onSuccess: async (next, request) => {
      // Options the sync withdrew leave the description out of date.
      const flat = (source: UpstreamPriceReport | undefined) =>
        Object.values(
          source?.withdrawn_options?.[request.model_name] ?? {}
        ).flat()
      const before = flat(report.data)
      const added = flat(next).filter((value) => !before.includes(value))
      storeReport(next)
      setReview(null)
      if (added.length > 0) {
        setDescribing({ modelName: request.model_name, withdrawn: added })
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['model-pricing-config'] }),
        queryClient.invalidateQueries({ queryKey: ['pricing'] }),
      ])
      toast.success(t('Model pricing saved'))
    },
  })
  const [describing, setDescribing] = useState<{
    modelName: string
    withdrawn: string[]
  } | null>(null)
  const takeDown = useMutation({
    mutationFn: async (request: { model_name: string; channel_id: number }) =>
      requireServerSuccess(await takeDownUpstreamModel(request)).data,
    onSuccess: async (next) => {
      storeReport(next)
      setReview(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['model-pricing-config'] }),
        queryClient.invalidateQueries({ queryKey: ['pricing'] }),
        queryClient.invalidateQueries({ queryKey: ['models'] }),
      ])
      toast.success(t('Model taken down'))
    },
  })
  const acknowledge = useMutation({
    mutationFn: async (request: { channel_id: number; model_name: string }) =>
      requireServerSuccess(
        await acknowledgeUpstreamPrices({
          channel_id: request.channel_id,
          model_names: [request.model_name],
        })
      ).data,
    onSuccess: (next) => {
      storeReport(next)
      setReview(null)
    },
  })
  const busy =
    fetchLatest.isPending ||
    applyPrice.isPending ||
    acknowledge.isPending ||
    takeDown.isPending

  const groupRatios = useMemo(
    () =>
      parseGroupRatios(
        options.data?.data.find((option) => option.key === 'GroupRatio')?.value
      ),
    [options.data]
  )
  const categories = useMemo(
    () =>
      parsePricingCategories(
        options.data?.data.find(
          (option) => option.key === PRICING_CATEGORIES_OPTION_KEY
        )?.value
      ),
    [options.data]
  )
  const servedModels = useMemo(
    () =>
      new Map(
        (served.data?.items ?? [])
          .filter((model) => model.name_rule === NAME_RULE_EXACT)
          .map((model) => [model.model_name, model])
      ),
    [served.data]
  )
  const markups = report.data?.markups
  const priced = useMemo(() => {
    const entries = new Map(
      (pricing.data?.entries ?? []).map((entry) => [entry.model_name, entry])
    )
    // Every model with a price, every model a channel serves, and every
    // model a supplier price was read for, such as one not on sale yet.
    const names = new Set([
      ...entries.keys(),
      ...servedModels.keys(),
      ...Object.keys(report.data?.models ?? {}),
    ])
    const models = []
    for (const name of names) {
      const entry: ModelPricingEntry = entries.get(name) ?? {
        model_name: name,
        version: '',
        configured: {},
        effective: {},
      }
      const rows = entryMarkupRows(entry, markups?.[name])
      let pricingKind: PricingKind = 'unpriced'
      if (rows.length > 0) pricingKind = 'tiers'
      else if (hasEffectivePricing(entry)) pricingKind = 'other'
      const model = servedModels.get(name)
      let kind: ModelKind | undefined
      if (rows.length > 0) kind = rows[0].unit === 'image' ? 'image' : 'video'
      // The square state follows the public catalog: a live channel and
      // metadata that does not hide the model.
      const sale: SaleStatus = model?.square_state === 'visible' ? 'on' : 'off'
      models.push({
        entry,
        pricingKind,
        model,
        kind,
        shownName: model?.display_name?.trim() || name,
        sale,
        groups: model?.enable_groups ?? [],
        channels: (model?.bound_channels ?? []).map((bound) => bound.name),
      })
    }
    return models.sort((a, b) => a.shownName.localeCompare(b.shownName))
  }, [pricing.data, markups, servedModels, report.data])

  if (!canEdit) {
    return (
      <p className='text-muted-foreground text-sm'>
        {t('Only super administrators can edit pricing.')}
      </p>
    )
  }
  const failed = [pricing, report, served].find((query) => query.isError)
  if (failed) {
    return (
      <ErrorState
        description={failed.error?.message}
        onRetry={() => void failed.refetch()}
      />
    )
  }
  if (!pricing.data || !report.data || !served.data) return <LoadingState />

  const groups = Object.keys(groupRatios).sort()
  // A model sold for video cards alone is not priced by hand: it shows only
  // on its own page, for a supplier change that needs a decision.
  const cardModels = new Set(report.data.card_models ?? [])
  const cardModelsLink = (
    <Link
      to='/models/$section'
      params={{ section: 'metadata' }}
      search={{ view: 'cards' }}
      className='text-primary underline-offset-4 hover:underline'
    >
      {t('Video card models')}
    </Link>
  )
  const keyword = search.trim().toLowerCase()
  const lines = report.data.lines ?? {}
  const priceFactor = report.data.price_factor ?? 1
  const vendorIcons = new Map(
    (vendors.data?.data?.items ?? []).map((vendor) => [vendor.id, vendor.icon])
  )
  const costRose = new Set(
    (report.data.cost_rises ?? []).map((rise) => rise.model_name)
  )
  const gone = new Set(
    (report.data.gone_lines ?? []).map((line) => line.model_name)
  )
  const toHandle = modelsToHandle(report.data)
  const upstream = pickedUpstream ?? (toHandle.size > 0 ? NEEDS_ACTION : ALL)
  const sale =
    pickedSale ??
    ([NEEDS_ACTION, COST_ROSE, GONE].includes(upstream) ? ALL : ON_SALE)
  const upstreamMatches = (name: string): boolean => {
    if (upstream === COST_ROSE) return costRose.has(name)
    if (upstream === GONE) return gone.has(name)
    if (upstream === NEEDS_ACTION) return toHandle.has(name)
    return true
  }
  const shown = priced.filter((model) =>
    props.modelName
      ? model.entry.model_name === props.modelName
      : !cardModels.has(model.entry.model_name) &&
        (sale === ALL || model.sale === sale) &&
        upstreamMatches(model.entry.model_name) &&
        (group === ALL || model.groups.includes(group)) &&
        (channel === ALL || model.channels.includes(channel)) &&
        (kind === ALL || model.kind === kind) &&
        (pricingKind === ALL || model.pricingKind === pricingKind) &&
        (!keyword || model.shownName.toLowerCase().includes(keyword))
  )
  const groupItems = [
    { value: ALL, label: t('All models') },
    ...groups.map((name) => ({
      value: name,
      label: `${name} ×${groupRatios[name]}`,
    })),
  ]
  const channelItems = [
    { value: ALL, label: t('All channels') },
    ...[...new Set(priced.flatMap((model) => model.channels))]
      .sort((a, b) => a.localeCompare(b))
      .map((name) => ({ value: name, label: name })),
  ]
  const saleItems = [
    { value: ALL, label: t('All Status') },
    { value: 'on', label: t('On sale') },
    { value: 'off', label: t('Off sale') },
  ]
  const upstreamItems = [
    { value: ALL, label: t('All supplier prices') },
    {
      value: NEEDS_ACTION,
      label: t('Needs action ({{count}})', { count: toHandle.size }),
    },
    {
      value: COST_ROSE,
      label: t('Supplier cost went up ({{count}})', { count: costRose.size }),
    },
    {
      value: GONE,
      label: t('Taken down by supplier ({{count}})', { count: gone.size }),
    },
  ]
  const reviewEntry = review
    ? priced.find((model) => model.entry.model_name === review.modelName)?.entry
    : undefined
  const reviewLine = review
    ? lines[review.modelName]?.find(
        (line) => line.channel_id === review.channelId
      )
    : undefined
  const pricingItems = [
    { value: ALL, label: t('All pricing') },
    { value: 'tiers', label: t('Priced from supplier') },
    { value: 'other', label: t('Priced another way') },
    { value: 'unpriced', label: t('Not priced') },
  ]
  const firstPriceUpstream = firstPrice
    ? report.data.models?.[firstPrice]
    : undefined
  const kindItems = [
    { value: ALL, label: t('All Types') },
    { value: 'video', label: t('Video') },
    { value: 'image', label: t('Image') },
  ]

  return (
    <div className='flex h-full min-h-0 flex-col gap-4'>
      <div
        className={cn(
          'flex flex-wrap items-center gap-2',
          props.modelName && 'hidden'
        )}
      >
        <FilterSelect
          label={t('Sale status')}
          value={sale}
          items={saleItems}
          onChange={setSale}
        />
        <FilterSelect
          label={t('Group')}
          value={group}
          items={groupItems}
          onChange={setGroup}
        />
        <FilterSelect
          label={t('Channel')}
          value={channel}
          items={channelItems}
          onChange={setChannel}
        />
        <FilterSelect
          label={t('Type')}
          value={kind}
          items={kindItems}
          onChange={setKind}
        />
        <FilterSelect
          label={t('Pricing')}
          value={pricingKind}
          items={pricingItems}
          onChange={setPricingKind}
        />
        <FilterSelect
          label={t('Supplier price')}
          value={upstream}
          items={upstreamItems}
          onChange={(value) => {
            setUpstream(value)
            // These counts cover every sale status: a hidden model is still
            // callable, so its row must show up under them.
            if ([NEEDS_ACTION, COST_ROSE, GONE].includes(value)) setSale(ALL)
          }}
        />
        <div className='relative w-full sm:w-64'>
          <Search
            aria-hidden
            className='text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2'
          />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('Search models...')}
            aria-label={t('Search models...')}
            className='pl-8'
          />
        </div>
        <span className='text-muted-foreground text-sm'>
          {t('{{count}} models', { count: shown.length })}
        </span>
        <Button
          variant='outline'
          size='sm'
          className='ml-auto'
          disabled={busy}
          onClick={() => fetchLatest.mutate(undefined)}
        >
          <RefreshCw
            aria-hidden
            className={cn(
              'size-4',
              fetchLatest.isPending &&
                fetchLatest.variables === undefined &&
                'animate-spin'
            )}
          />
          {t('Fetch all latest prices')}
        </Button>
      </div>
      {!props.modelName && cardModels.size > 0 && (
        <p className='text-muted-foreground text-sm'>
          {t(
            '{{count}} video card models are left out: their price follows the supplier cost by itself.',
            { count: cardModels.size }
          )}{' '}
          {cardModelsLink}
        </p>
      )}
      {props.modelName && cardModels.has(props.modelName) && (
        <Alert>
          <AlertDescription>
            {t(
              'Sold for video cards: nobody pays this price. It follows the supplier cost by itself, so there is nothing to set here. Change how many cards a video takes instead.'
            )}{' '}
            {cardModelsLink}
          </AlertDescription>
        </Alert>
      )}
      {shown.length === 0 ? (
        <EmptyState
          title={
            props.modelName
              ? t('This model has no supplier price to adjust')
              : t('No models found')
          }
          bordered
        />
      ) : (
        <div className='min-h-0 flex-1 [scrollbar-gutter:stable] overflow-y-auto pb-4 [overflow-anchor:none]'>
          <div className='bg-card overflow-clip rounded-xl border'>
            <PriceRowsHeader />
            {shown.map(({ entry, shownName, pricingKind, model }) => {
              const modelLines = lines[entry.model_name] ?? []
              const fetchButton = (
                <Button
                  variant='outline'
                  size='sm'
                  disabled={busy}
                  onClick={() => fetchLatest.mutate([entry.model_name])}
                >
                  <RefreshCw
                    aria-hidden
                    className={cn(
                      'size-4',
                      fetchLatest.isPending &&
                        fetchLatest.variables?.[0] === entry.model_name &&
                        'animate-spin'
                    )}
                  />
                  {t('Fetch latest price')}
                </Button>
              )
              return (
                <PriceModelRow
                  key={entry.model_name}
                  entry={entry}
                  shownName={shownName}
                  icon={
                    model?.icon ||
                    vendorIcons.get(model?.vendor_id ?? 0) ||
                    entry.model_name[0]
                  }
                  priced={pricingKind !== 'unpriced'}
                  summary={priceRowSummary(
                    entry,
                    markups?.[entry.model_name],
                    modelLines,
                    priceFactor,
                    // No picked group shows the base group's prices.
                    group === ALL
                      ? priceFactor
                      : (groupRatios[group] ?? priceFactor),
                    categories
                  )}
                  lines={modelLines}
                  costRose={costRose.has(entry.model_name)}
                  gone={gone.has(entry.model_name)}
                  defaultOpen={Boolean(props.modelName)}
                >
                  {pricingKind === 'tiers' ? (
                    <OnboardingMarkupTable
                      entry={entry}
                      markup={markups?.[entry.model_name]}
                      priceFactor={priceFactor}
                      groupRatios={groupRatios}
                      categories={categories}
                      // An unknown group shows the base group's prices.
                      group={group === ALL ? '' : group}
                      lines={modelLines}
                      basisChannelId={
                        report.data?.models?.[entry.model_name]?.channel_id
                      }
                      action={fetchButton}
                    />
                  ) : (
                    <PriceOtherBody
                      entry={entry}
                      priced={pricingKind === 'other'}
                      hasSupplierPrice={
                        report.data?.models?.[entry.model_name] !== undefined
                      }
                      busy={busy}
                      onEdit={model ? () => setEditing(model) : undefined}
                      onUseSupplierPrice={() => setFirstPrice(entry.model_name)}
                      action={fetchButton}
                    />
                  )}
                  {modelLines.length > 0 && (
                    <PriceUpstreamLines
                      entry={entry}
                      markup={markups?.[entry.model_name]}
                      lines={modelLines}
                      comparedChannelId={
                        report.data?.models?.[entry.model_name]?.channel_id
                      }
                      priceFactor={priceFactor}
                      busy={busy}
                      onReview={(line) =>
                        setReview({
                          modelName: entry.model_name,
                          channelId: line.channel_id,
                        })
                      }
                    />
                  )}
                </PriceModelRow>
              )
            })}
          </div>
        </div>
      )}
      <ModelMutateDrawer
        open={editing !== null}
        initialSection='pricing'
        onOpenChange={(open) => {
          if (!open) setEditing(null)
        }}
        currentRow={editing ?? undefined}
      />
      {firstPrice && firstPriceUpstream && (
        <UpstreamPriceDialog
          open
          onOpenChange={(open) => {
            if (!open) setFirstPrice(null)
          }}
          modelName={firstPrice}
          entry={undefined}
          priced={false}
          upstream={firstPriceUpstream}
          change={undefined}
          markup={markups?.[firstPrice]}
          priceFactor={report.data.price_factor ?? 1}
          busy={busy}
          applying={applyPrice.isPending}
          onApply={(markup) =>
            applyPrice.mutate(
              {
                model_name: firstPrice,
                channel_id: firstPriceUpstream.channel_id,
                markup,
              },
              { onSuccess: () => setFirstPrice(null) }
            )
          }
        />
      )}
      {describing && (
        <WithdrawnDescriptionDialog
          modelName={describing.modelName}
          withdrawn={describing.withdrawn}
          onClose={() => setDescribing(null)}
        />
      )}
      {review && reviewLine && (
        <UpstreamPriceDialog
          open
          onOpenChange={(open) => {
            if (!open) setReview(null)
          }}
          modelName={review.modelName}
          entry={reviewEntry}
          priced
          upstream={
            reviewLine.gone
              ? undefined
              : {
                  channel_id: reviewLine.channel_id,
                  channel_name: reviewLine.channel_name,
                  pricing: reviewLine.latest,
                  error: reviewLine.error,
                  in_sync: !reviewLine.changed,
                }
          }
          baseline={reviewLine.baseline}
          priceRatio={reviewLine.price_ratio}
          channelName={reviewLine.channel_name}
          gone={reviewLine.gone}
          takingDown={takeDown.isPending}
          onTakeDown={() =>
            takeDown.mutate({
              model_name: review.modelName,
              channel_id: reviewLine.channel_id,
            })
          }
          change={report.data.changes.find(
            (change) =>
              change.channel_id === reviewLine.channel_id &&
              change.model_name === review.modelName
          )}
          markup={markups?.[review.modelName]}
          priceFactor={report.data.price_factor ?? 1}
          busy={busy}
          applying={applyPrice.isPending}
          onApply={(markup) =>
            applyPrice.mutate({
              model_name: review.modelName,
              channel_id: reviewLine.channel_id,
              markup,
            })
          }
          onAcknowledge={
            reviewLine.changed || reviewLine.gone
              ? () =>
                  acknowledge.mutate({
                    channel_id: reviewLine.channel_id,
                    model_name: review.modelName,
                  })
              : undefined
          }
        />
      )}
    </div>
  )
}
