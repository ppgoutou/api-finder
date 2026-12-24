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
import { Eye, EyeOff } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { GroupBadge } from '@/components/group-badge'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { TitledCard } from '@/components/ui/titled-card'
import type {
  PricingCategory,
  PricingModelBadge,
} from '@/features/pricing/types'
import {
  createServerError,
  requireServerSuccess,
} from '@/lib/server-error-message'

import {
  applyChannelUpstreamModels,
  markUpstreamUnavailable,
  takeDownUpstreamModel,
} from '../../api'
import { useOnboardingProduct } from '../../hooks/use-onboarding-product'
import { assignModelCategory, channelGroups } from '../../lib/onboarding'
import { modelsQueryKeys } from '../../lib/query-keys'
import type {
  OnboardingChannel,
  OnboardingModel,
  UpstreamApplyMarkup,
  UpstreamPriceReport,
  Vendor,
} from '../../types'
import { ModelCategoryFields, NO_CATEGORY } from '../model-category-fields'
import { OnboardingGoLiveCard, type GoLiveSavers } from './onboarding-go-live'
import { OnboardingMetadataCard } from './onboarding-metadata-card'
import { OnboardingPriceCard } from './onboarding-price-card'
import { OnboardingProductCard } from './onboarding-product-card'

export function OnboardingEditor(props: {
  item: OnboardingModel
  vendors: Vendor[]
  tags: string[]
  categories: PricingCategory[]
  onSaveCategories: (next: PricingCategory[]) => Promise<void>
  onChanged: () => Promise<void>
  onDirtyChange: (dirty: boolean) => void
  changingIgnored: boolean
  onToggleIgnored: () => void
  priceReport: UpstreamPriceReport | undefined
  groupRatios: Record<string, number>
  applyingUpstreamPrice: boolean
  onApplyUpstreamPrice: (
    markup: UpstreamApplyMarkup | undefined,
    onApplied: () => void
  ) => void
  acknowledgingUpstreamPrice: boolean
  onAcknowledgeUpstreamPrice: (onAcknowledged: () => void) => void
}) {
  const { t } = useTranslation()
  const savers = useRef<GoLiveSavers>({})
  const [metadataDirty, setMetadataDirty] = useState(false)
  const [categoryChosen, setCategoryChosen] = useState(() =>
    props.categories.some((category) =>
      category.models.includes(props.item.model_name)
    )
  )
  const upstreamPrice = props.priceReport?.models?.[props.item.model_name]
  const product = useOnboardingProduct(props.item, upstreamPrice)
  const { onDirtyChange } = props
  const handleMetadataDirty = useCallback(
    (dirty: boolean) => {
      setMetadataDirty(dirty)
      onDirtyChange(dirty)
    },
    [onDirtyChange]
  )
  const registerMetadataSave = useCallback(
    (save: (() => Promise<void>) | null) => {
      savers.current.metadata = save ?? undefined
    },
    []
  )
  const registerCategorySave = useCallback(
    (save: (() => Promise<void>) | null) => {
      savers.current.category = save ?? undefined
    },
    []
  )
  const reportedLines = [
    ...(props.priceReport?.gone_lines ?? []),
    ...(props.priceReport?.unavailable_lines ?? []),
  ]
  const channelWork =
    props.item.channels.length === 0 ||
    props.item.pending_channels.length > 0 ||
    props.item.removed_channels.length > 0 ||
    reportedLines.some((line) => line.model_name === props.item.model_name)

  return (
    <div className='space-y-4 pb-4 lg:min-h-0 lg:overflow-auto'>
      <div className='flex flex-wrap items-start justify-between gap-2'>
        <div className='min-w-0'>
          <h2 className='text-section-title font-mono break-all'>
            {props.item.model_name}
          </h2>
          <p className='text-muted-foreground text-sm'>
            {t(
              'Each card saves on its own. Work top to bottom to put the model on sale.'
            )}
          </p>
        </div>
        <Button
          size='sm'
          variant='outline'
          disabled={props.changingIgnored}
          onClick={props.onToggleIgnored}
        >
          {props.item.ignored ? (
            <Eye aria-hidden className='size-4' />
          ) : (
            <EyeOff aria-hidden className='size-4' />
          )}
          {props.item.ignored ? t('Restore') : t('Ignore this model')}
        </Button>
      </div>
      <OnboardingGoLiveCard
        item={props.item}
        upstreamPrice={upstreamPrice}
        metadataDirty={metadataDirty}
        categoryChosen={categoryChosen}
        product={product}
        savers={savers}
        onChanged={props.onChanged}
      />
      {product.applies && (
        <OnboardingProductCard
          modelName={props.item.model_name}
          product={product}
        />
      )}
      {channelWork && (
        <OnboardingChannelsCard
          item={props.item}
          report={props.priceReport}
          onChanged={props.onChanged}
        />
      )}
      <OnboardingMetadataCard
        item={props.item}
        vendors={props.vendors}
        tags={props.tags}
        onDirtyChange={handleMetadataDirty}
        onSaved={props.onChanged}
        onRegisterSave={registerMetadataSave}
      />
      <OnboardingCategoryCard
        modelName={props.item.model_name}
        categories={props.categories}
        onSave={props.onSaveCategories}
        onRegisterSave={registerCategorySave}
        onChosenChange={setCategoryChosen}
      />
      <OnboardingPriceCard
        item={props.item}
        report={props.priceReport}
        groupRatios={props.groupRatios}
        categories={props.categories}
        applying={props.applyingUpstreamPrice}
        onApply={props.onApplyUpstreamPrice}
        acknowledging={props.acknowledgingUpstreamPrice}
        onAcknowledge={props.onAcknowledgeUpstreamPrice}
      />
    </div>
  )
}

type ChannelAction = 'add' | 'ignore' | 'remove'

function OnboardingChannelsCard(props: {
  item: OnboardingModel
  report: UpstreamPriceReport | undefined
  onChanged: () => Promise<void>
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const pending = props.item.pending_channels
  // Delisted: the channel's model list dropped it, or the supplier's price
  // list did.
  const goneIds = new Set(
    (props.report?.gone_lines ?? [])
      .filter((line) => line.model_name === props.item.model_name)
      .map((line) => line.channel_id)
  )
  const removed = [
    ...props.item.removed_channels,
    ...props.item.channels.filter(
      (channel) =>
        goneIds.has(channel.id) &&
        !props.item.removed_channels.some((gone) => gone.id === channel.id)
    ),
  ]
  const unavailable = (props.report?.unavailable_lines ?? []).filter(
    (line) => line.model_name === props.item.model_name
  )
  // A channel whose plugin does not list the model would fail every call, so
  // it is left for the admin to pick after updating the plugin.
  const [selectedPending, setSelectedPending] = useState<Set<number>>(
    () =>
      new Set(
        pending
          .filter((channel) => !channel.plugin_missing)
          .map((channel) => channel.id)
      )
  )
  const [selectedRemoved, setSelectedRemoved] = useState<Set<number>>(
    () => new Set(removed.map((channel) => channel.id))
  )
  const [confirmRemove, setConfirmRemove] = useState(false)
  const chosenPending = pending.filter((channel) =>
    selectedPending.has(channel.id)
  )
  const chosenRemoved = removed.filter((channel) =>
    selectedRemoved.has(channel.id)
  )

  const apply = useMutation({
    mutationFn: async (action: ChannelAction) => {
      const name = props.item.model_name
      if (action === 'remove') {
        const report = requireServerSuccess(
          await takeDownUpstreamModel({
            model_name: name,
            channel_ids: chosenRemoved.map((channel) => channel.id),
          })
        ).data
        queryClient.setQueryData(modelsQueryKeys.upstreamPrices(), report)
        return { action, count: chosenRemoved.length }
      }
      const targets = chosenPending
      for (const channel of targets) {
        let request: Parameters<typeof applyChannelUpstreamModels>[0] = {
          id: channel.id,
          add_models: [name],
        }
        if (action === 'ignore') {
          request = { id: channel.id, ignore_models: [name] }
        }
        const response = await applyChannelUpstreamModels(request)
        if (!response.success) {
          throw createServerError(
            response,
            t('Failed to update channel {{name}}', { name: channel.name })
          )
        }
      }
      return { action, count: targets.length }
    },
    onSettled: () => props.onChanged(),
    onSuccess: (result) => {
      if (result.action === 'add') {
        toast.success(t('Added to {{count}} channels', { count: result.count }))
      } else if (result.action === 'ignore') {
        toast.success(
          t('Ignored on {{count}} channels', { count: result.count })
        )
      } else {
        toast.success(t('Model taken down'))
      }
    },
  })
  const markUnavailable = useMutation({
    mutationFn: async (channelId: number) =>
      requireServerSuccess(
        await markUpstreamUnavailable({
          model_name: props.item.model_name,
          channel_id: channelId,
        })
      ).data,
    onSuccess: (report) => {
      queryClient.setQueryData(modelsQueryKeys.upstreamPrices(), report)
      toast.success(t('Marked temporarily unavailable'))
    },
    onSettled: () => props.onChanged(),
  })

  return (
    <TitledCard
      title={t('Channels and groups')}
      description={t(
        'Groups come from the channels serving the model. Change a channel to change its groups.'
      )}
    >
      <div className='space-y-4'>
        <section className='space-y-2'>
          <h3 className='text-sm font-medium'>{t('Serving now')}</h3>
          {props.item.channels.length === 0 ? (
            <p className='text-muted-foreground text-sm'>
              {t('No channel serves this model yet.')}
            </p>
          ) : (
            <ChannelRows channels={props.item.channels} />
          )}
          {props.item.channels.some((channel) => channel.plugin_missing) && (
            <p className='text-muted-foreground text-xs'>
              {t(
                'The plugin of a marked channel does not support this model yet. Each upstream price check adapts the plugin from the supplier prices when it can.'
              )}
            </p>
          )}
        </section>
        {removed.length > 0 && (
          <section className='space-y-2'>
            <h3 className='text-destructive text-sm font-medium'>
              {t('Delisted upstream')}
            </h3>
            <p className='text-muted-foreground text-xs'>
              {t(
                'These channels still list the model, but their upstream no longer offers it. Calls through them will fail.'
              )}
            </p>
            <ChannelChecklist
              channels={removed}
              selected={selectedRemoved}
              onSelectedChange={setSelectedRemoved}
            />
            <div className='flex justify-end'>
              <Button
                type='button'
                variant='destructive'
                size='sm'
                disabled={apply.isPending || chosenRemoved.length === 0}
                onClick={() => setConfirmRemove(true)}
              >
                {t('Take down')}
              </Button>
            </div>
          </section>
        )}
        {unavailable.length > 0 && (
          <section className='space-y-2'>
            <h3 className='text-warning text-sm font-medium'>
              {t('Unavailable upstream')}
            </h3>
            <p className='text-muted-foreground text-xs'>
              {t(
                'The supplier still lists the model but reports it cannot serve it now. Marking it keeps channels and price: while another line serves the model only this line is paused, otherwise the model becomes temporarily unavailable. It comes back by itself when the supplier recovers.'
              )}
            </p>
            <ul className='space-y-2'>
              {unavailable.map((line) => (
                <li
                  key={line.channel_id}
                  className='flex flex-wrap items-center justify-between gap-2'
                >
                  <span className='flex min-w-0 flex-wrap items-center gap-1.5 text-sm'>
                    <span className='truncate'>{line.channel_name}</span>
                    <span className='text-muted-foreground text-xs'>
                      #{line.channel_id}
                    </span>
                    <StatusBadge
                      variant='warning'
                      label={line.state}
                      copyable={false}
                    />
                  </span>
                  <Button
                    type='button'
                    variant='outline'
                    size='sm'
                    disabled={markUnavailable.isPending}
                    onClick={() => markUnavailable.mutate(line.channel_id)}
                  >
                    {t('Mark temporarily unavailable')}
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {pending.length > 0 && (
          <section className='space-y-2'>
            <h3 className='text-sm font-medium'>{t('Offered by upstream')}</h3>
            {pending.some((channel) => channel.plugin_missing) && (
              <p className='text-muted-foreground text-xs'>
                {t(
                  'The plugin of a marked channel does not support this model yet. Each upstream price check adapts the plugin from the supplier prices when it can.'
                )}
              </p>
            )}
            <ChannelChecklist
              channels={pending}
              selected={selectedPending}
              onSelectedChange={setSelectedPending}
            />
            <div className='flex flex-wrap justify-end gap-2'>
              <Button
                type='button'
                variant='outline'
                size='sm'
                disabled={apply.isPending || chosenPending.length === 0}
                onClick={() => apply.mutate('ignore')}
              >
                {t('Ignore')}
              </Button>
              <Button
                type='button'
                size='sm'
                disabled={apply.isPending || chosenPending.length === 0}
                onClick={() => apply.mutate('add')}
              >
                {t('Add to selected channels')}
              </Button>
            </div>
          </section>
        )}
      </div>
      <ConfirmDialog
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        destructive
        title={t('Take down {{model}}?', { model: props.item.model_name })}
        desc={t(
          'If another supplier line still serves this model, it only leaves the delisted line and stays on sale. Otherwise the model is taken down: it is hidden from the model square, removed from every channel, and its price is removed.'
        )}
        confirmText={t('Take down')}
        handleConfirm={() => {
          setConfirmRemove(false)
          apply.mutate('remove')
        }}
      />
    </TitledCard>
  )
}

function ChannelChecklist(props: {
  channels: OnboardingChannel[]
  selected: Set<number>
  onSelectedChange: (selected: Set<number>) => void
}) {
  return (
    <ul className='space-y-2'>
      {props.channels.map((channel) => (
        <li key={channel.id}>
          <label className='flex items-start gap-2'>
            <Checkbox
              className='mt-0.5'
              checked={props.selected.has(channel.id)}
              onCheckedChange={(value) => {
                const next = new Set(props.selected)
                if (value) next.add(channel.id)
                else next.delete(channel.id)
                props.onSelectedChange(next)
              }}
            />
            <ChannelLabel channel={channel} />
          </label>
        </li>
      ))}
    </ul>
  )
}

function ChannelRows(props: { channels: OnboardingChannel[] }) {
  return (
    <ul className='space-y-2'>
      {props.channels.map((channel) => (
        <li key={channel.id}>
          <ChannelLabel channel={channel} />
        </li>
      ))}
    </ul>
  )
}

function ChannelLabel(props: { channel: OnboardingChannel }) {
  const { t } = useTranslation()
  return (
    <span className='flex min-w-0 flex-wrap items-center gap-1.5 text-sm'>
      <span className='truncate'>{props.channel.name}</span>
      <span className='text-muted-foreground text-xs'>#{props.channel.id}</span>
      {channelGroups([props.channel]).map((group) => (
        <GroupBadge key={group} group={group} size='sm' />
      ))}
      {props.channel.plugin_missing && (
        <StatusBadge
          variant='warning'
          label={t('Plugin update needed')}
          copyable={false}
        />
      )}
      {props.channel.plugin_adaptation?.adapted && (
        <StatusBadge
          variant='success'
          label={t('Plugin adapted automatically')}
          copyable={false}
        />
      )}
      <PluginAdaptationNote channel={props.channel} />
    </span>
  )
}

function PluginAdaptationNote(props: { channel: OnboardingChannel }) {
  const { t } = useTranslation()
  const adaptation = props.channel.plugin_adaptation
  if (!adaptation) return null
  let note = ''
  if (!adaptation.adapted && adaptation.error) {
    note = t(adaptation.error)
  } else if (adaptation.based_on) {
    note = t(
      'Resolutions and billing follow the supplier; durations and ratios follow {{model}}. Check them before going live.',
      { model: adaptation.based_on }
    )
  }
  if (!note) return null
  return <span className='text-muted-foreground w-full text-xs'>{note}</span>
}

function OnboardingCategoryCard(props: {
  modelName: string
  categories: PricingCategory[]
  onSave: (next: PricingCategory[]) => Promise<void>
  onRegisterSave: (save: (() => Promise<void>) | null) => void
  onChosenChange: (chosen: boolean) => void
}) {
  const { t } = useTranslation()
  const owner = props.categories.find((category) =>
    category.models.includes(props.modelName)
  )
  const [categoryId, setCategoryId] = useState(owner?.id ?? NO_CATEGORY)
  const [badges, setBadges] = useState<PricingModelBadge[]>(
    owner?.badges?.[props.modelName] ?? []
  )
  const save = useMutation({
    mutationFn: () =>
      props.onSave(
        assignModelCategory(
          props.categories,
          props.modelName,
          categoryId === NO_CATEGORY ? null : categoryId,
          categoryId === NO_CATEGORY ? [] : badges
        )
      ),
  })

  const savedBadges = owner?.badges?.[props.modelName] ?? []
  const categoryDirty =
    categoryId !== (owner?.id ?? NO_CATEGORY) ||
    badges.join(',') !== savedBadges.join(',')
  const saveRef = useRef(async () => {})
  saveRef.current = async () => {
    if (categoryDirty) await save.mutateAsync()
  }
  const { onRegisterSave, onChosenChange } = props
  useEffect(() => {
    onRegisterSave(() => saveRef.current())
    return () => onRegisterSave(null)
  }, [onRegisterSave])
  const chosen = categoryId !== NO_CATEGORY
  useEffect(() => onChosenChange(chosen), [chosen, onChosenChange])

  return (
    <TitledCard
      title={t('Category and badges')}
      description={t('Where the model shows on the pricing page.')}
    >
      {props.categories.length === 0 ? (
        <p className='text-muted-foreground text-sm'>
          {t('No categories yet. Create one in the Categories tab.')}
        </p>
      ) : (
        <div className='space-y-3'>
          <ModelCategoryFields
            modelName={props.modelName}
            categories={props.categories}
            value={{ categoryId, badges }}
            onChange={(value) => {
              setCategoryId(value.categoryId)
              setBadges(value.badges)
            }}
          />
          <div className='flex justify-end'>
            <Button
              type='button'
              size='sm'
              disabled={save.isPending}
              onClick={() => save.mutate()}
            >
              {save.isPending ? t('Saving...') : t('Save category')}
            </Button>
          </div>
        </div>
      )}
    </TitledCard>
  )
}
