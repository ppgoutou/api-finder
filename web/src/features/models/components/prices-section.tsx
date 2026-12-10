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
import { Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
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
  useCanEditModelPricing,
  useModelPricing,
} from '@/features/model-pricing/api'
import { useSystemOptions } from '@/features/system-settings/hooks/use-system-options'
import { requireServerSuccess } from '@/lib/server-error-message'

import { getModels, getUpstreamPrices } from '../api'
import { modelsQueryKeys } from '../lib'
import { entryMarkupRows, parseGroupRatios } from '../lib/onboarding-markup'
import {
  parsePricingCategories,
  PRICING_CATEGORIES_OPTION_KEY,
} from '../lib/pricing-categories'
import { OnboardingMarkupTable } from './onboarding/onboarding-markup-table'

/** The filter value that lists every priced model. */
const ALL = '__all__'

type ModelKind = 'video' | 'image'

type SaleStatus = 'on' | 'off'

/** The sale status picker starts on models visitors can buy now. */
const ON_SALE: SaleStatus = 'on'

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

/** Every model with its channel groups, channel-only models included. */
const GROUP_SOURCE_PARAMS = { page_size: 1000, include_channel_models: true }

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
 * way until asked for. Each card is titled with the name visitors see, the API
 * name under it; search and sorting use the visitor name.
 * Admin only: it shows supply prices.
 */
export function PricesSection() {
  const { t } = useTranslation()
  const canEdit = useCanEditModelPricing()
  const [group, setGroup] = useState(ALL)
  const [channel, setChannel] = useState(ALL)
  const [kind, setKind] = useState(ALL)
  const [sale, setSale] = useState<string>(ON_SALE)
  const [search, setSearch] = useState('')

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
    queryKey: modelsQueryKeys.list(GROUP_SOURCE_PARAMS),
    queryFn: async () =>
      requireServerSuccess(await getModels(GROUP_SOURCE_PARAMS)).data,
    enabled: canEdit,
  })
  const options = useSystemOptions()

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
    const models = []
    for (const entry of pricing.data?.entries ?? []) {
      const rows = entryMarkupRows(entry, markups?.[entry.model_name])
      if (rows.length === 0) continue
      const model = servedModels.get(entry.model_name)
      const kind: ModelKind = rows[0].unit === 'image' ? 'image' : 'video'
      // The square state follows the public catalog: a live channel and
      // metadata that does not hide the model.
      const sale: SaleStatus = model?.square_state === 'visible' ? 'on' : 'off'
      models.push({
        entry,
        kind,
        shownName: model?.display_name?.trim() || entry.model_name,
        sale,
        groups: model?.enable_groups ?? [],
        channels: (model?.bound_channels ?? []).map((bound) => bound.name),
      })
    }
    return models.sort((a, b) => a.shownName.localeCompare(b.shownName))
  }, [pricing.data, markups, servedModels])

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
  const keyword = search.trim().toLowerCase()
  const shown = priced.filter(
    (model) =>
      (sale === ALL || model.sale === sale) &&
      (group === ALL || model.groups.includes(group)) &&
      (channel === ALL || model.channels.includes(channel)) &&
      (kind === ALL || model.kind === kind) &&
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
  const kindItems = [
    { value: ALL, label: t('All Types') },
    { value: 'video', label: t('Video') },
    { value: 'image', label: t('Image') },
  ]

  return (
    <div className='flex h-full min-h-0 flex-col gap-4'>
      <div className='flex flex-wrap items-center gap-2'>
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
      </div>
      {shown.length === 0 ? (
        <EmptyState title={t('No models found')} bordered />
      ) : (
        <div className='min-h-0 flex-1 space-y-4 overflow-y-auto pb-4'>
          {shown.map(({ entry, shownName }) => (
            <TitledCard
              key={entry.model_name}
              title={shownName}
              description={
                shownName === entry.model_name ? undefined : entry.model_name
              }
              descriptionClassName='font-mono'
            >
              <OnboardingMarkupTable
                entry={entry}
                markup={markups?.[entry.model_name]}
                priceFactor={report.data?.price_factor ?? 1}
                groupRatios={groupRatios}
                categories={categories}
                // An unknown group shows the base group's prices.
                group={group === ALL ? '' : group}
              />
            </TitledCard>
          ))}
        </div>
      )}
    </div>
  )
}
