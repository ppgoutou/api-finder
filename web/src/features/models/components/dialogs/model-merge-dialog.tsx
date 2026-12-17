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
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import {
  invalidateModelPricing,
  useModelPricing,
} from '@/features/model-pricing/api'
import { modelPricingDisplay } from '@/features/model-pricing/pricing'
import { ModelPriceCell } from '@/features/pricing/components/model-price-cell'
import { useDebounce } from '@/hooks/use-debounce'
import {
  createServerError,
  requireServerSuccess,
} from '@/lib/server-error-message'

import { mergeModels, previewModelMerge } from '../../api'
import { modelsQueryKeys, suggestMergedName } from '../../lib'
import type { ModelMergeLine, ModelMergePreview } from '../../types'

/** The price choice that leaves the merged name's own price as it is. */
const KEEP_PRICE = '__keep__'

const TARGET_ERRORS: Record<
  NonNullable<ModelMergePreview['target_error']>,
  string
> = {
  empty: 'Enter the name customers will call.',
  invalid: 'A model name cannot contain spaces or commas.',
  source: 'The merged name must differ from the models it merges.',
}

function lineStatus(line: ModelMergeLine): {
  variant: 'success' | 'warning' | 'neutral'
  label: string
} {
  if (line.serves) return { variant: 'neutral', label: 'Already on this line' }
  if (line.ready) return { variant: 'success', label: 'Ready' }
  if (line.reason === 'not_plugin') {
    return { variant: 'neutral', label: 'Not a plugin line' }
  }
  return { variant: 'warning', label: 'Plugin update needed' }
}

/**
 * Merges the selected supplier models into one name: shows which supplier
 * lines can serve it, lets the administrator pick the one price it sells
 * at, and can take the old names off the model square.
 */
export function ModelMergeDialog(props: {
  models: string[]
  onClose: () => void
  onSuccess?: () => void
}) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const nameId = useId()
  const hideId = useId()
  const [target, setTarget] = useState(() => suggestMergedName(props.models))
  const [chosenPrice, setChosenPrice] = useState<string | null>(null)
  const [hideSources, setHideSources] = useState(true)
  const name = useDebounce(target.trim(), 300)

  const pricing = useModelPricing(props.models)
  const preview = useQuery({
    queryKey: [...modelsQueryKeys.merges(), 'preview', name, props.models],
    queryFn: async () =>
      requireServerSuccess(
        await previewModelMerge({ target: name, sources: props.models })
      ).data,
    // Plugins and channels change outside this dialog; never show a check
    // from an earlier visit.
    refetchOnMount: 'always',
  })
  const data = preview.data
  const settled = data?.target === target.trim()
  const selectable = (data?.sources ?? []).filter(
    (source) => source.priced && source.misfit.length === 0
  )
  let priceFrom = chosenPrice
  if (
    priceFrom === null ||
    (priceFrom === KEEP_PRICE && !data?.target_priced) ||
    (priceFrom !== KEEP_PRICE &&
      !selectable.some((source) => source.model_name === priceFrom))
  ) {
    priceFrom = selectable[0]?.model_name ?? null
    if (priceFrom === null && data?.target_priced) priceFrom = KEEP_PRICE
  }
  const readyLines = (data?.lines ?? []).filter((line) => line.ready).length

  const mutation = useMutation({
    mutationFn: async () => {
      const response = await mergeModels({
        target: target.trim(),
        sources: props.models,
        price_from: priceFrom === KEEP_PRICE ? '' : (priceFrom ?? ''),
        hide_sources: hideSources,
      })
      if (!response.success) {
        throw createServerError(response, t('Failed to merge models'))
      }
      return response
    },
    onSuccess: async () => {
      await invalidateModelPricing(client)
      await client.invalidateQueries({ queryKey: ['channels'] })
      toast.success(t('Merged into {{name}}', { name: target.trim() }))
      props.onSuccess?.()
      props.onClose()
    },
  })

  const canMerge =
    settled && !data?.target_error && readyLines > 0 && priceFrom !== null
  const prices = new Map(
    pricing.data?.entries.map((entry) => [entry.model_name, entry]) ?? []
  )

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) props.onClose()
      }}
      title={t('Merge models')}
      description={t(
        'Customers call one name and it runs on every supplier line below. The old names stay callable at their own prices.'
      )}
      footer={
        <>
          <Button
            variant='outline'
            disabled={mutation.isPending}
            onClick={props.onClose}
          >
            {t('Cancel')}
          </Button>
          <Button
            disabled={!canMerge || mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            {t('Merge')}
          </Button>
        </>
      }
    >
      <div className='space-y-5'>
        <div className='space-y-2'>
          <Label htmlFor={nameId}>{t('Merged model name')}</Label>
          <Input
            id={nameId}
            value={target}
            className='font-mono'
            placeholder='model-name'
            aria-invalid={settled && Boolean(data?.target_error)}
            onChange={(event) => setTarget(event.target.value)}
          />
          {settled && data?.target_error && (
            <p role='alert' className='text-destructive text-sm'>
              {t(TARGET_ERRORS[data.target_error])}
            </p>
          )}
        </div>

        <section className='space-y-2'>
          <h3 className='text-sm font-medium'>{t('Supplier lines')}</h3>
          <ul className='divide-y rounded-lg border'>
            {(data?.lines ?? []).map((line) => {
              const status = lineStatus(line)
              return (
                <li
                  key={line.channel_id}
                  className='flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm'
                >
                  <span className='min-w-0'>
                    <span className='font-medium'>{line.channel_name}</span>
                    <span className='text-muted-foreground ms-2 font-mono text-xs break-all'>
                      {line.sources.join(', ')}
                    </span>
                  </span>
                  <span className='flex items-center gap-2'>
                    {!line.enabled && (
                      <StatusBadge
                        size='sm'
                        variant='neutral'
                        label={t('Channel disabled')}
                      />
                    )}
                    <StatusBadge
                      size='sm'
                      variant={status.variant}
                      label={t(status.label)}
                    />
                  </span>
                </li>
              )
            })}
          </ul>
          {settled && data && data.missing_plugins.length > 0 && (
            <p className='text-muted-foreground text-sm'>
              {t(
                'Plugin {{names}} does not declare this name yet. Lines that need a plugin update keep their old names until the plugin is updated; merge again afterwards to add them.',
                { names: data.missing_plugins.join(', ') }
              )}
            </p>
          )}
          {settled && data && !data.target_error && readyLines === 0 && (
            <p role='alert' className='text-destructive text-sm'>
              {t('No supplier line can serve this name yet')}
            </p>
          )}
        </section>

        <section className='space-y-2'>
          <h3 className='text-sm font-medium'>
            {t('Price of the merged model')}
          </h3>
          <RadioGroup
            value={priceFrom ?? ''}
            onValueChange={(value) => setChosenPrice(value as string)}
          >
            {(data?.sources ?? []).map((source) => {
              const id = `${nameId}-price-${source.model_name}`
              const entry = prices.get(source.model_name)
              const usable = source.priced && source.misfit.length === 0
              let note = ''
              if (!source.priced) {
                note = t('No single price to copy')
              } else if (source.misfit.length > 0) {
                note = t('Does not fit supplier {{names}}', {
                  names: source.misfit.join(', '),
                })
              }
              return (
                <div key={source.model_name} className='flex items-start gap-2'>
                  <RadioGroupItem
                    id={id}
                    value={source.model_name}
                    disabled={!usable}
                    className='mt-1'
                  />
                  <Label
                    htmlFor={id}
                    className='flex min-w-0 flex-1 flex-col items-start gap-1 font-normal'
                  >
                    <span className='font-mono text-sm break-all'>
                      {source.model_name}
                    </span>
                    {entry && (
                      <ModelPriceCell
                        model={modelPricingDisplay(entry)}
                        options={{ tokenUnit: 'M' }}
                        showExpression={false}
                      />
                    )}
                    {note && (
                      <span className='text-muted-foreground text-xs'>
                        {note}
                      </span>
                    )}
                  </Label>
                </div>
              )
            })}
            {data?.target_priced && (
              <div className='flex items-start gap-2'>
                <RadioGroupItem
                  id={`${nameId}-price-keep`}
                  value={KEEP_PRICE}
                  className='mt-1'
                />
                <Label htmlFor={`${nameId}-price-keep`} className='font-normal'>
                  {t('Keep the price this name already has')}
                </Label>
              </div>
            )}
          </RadioGroup>
        </section>

        <div className='flex items-start gap-2'>
          <Checkbox
            id={hideId}
            className='mt-0.5'
            checked={hideSources}
            disabled={mutation.isPending}
            onCheckedChange={(checked) => setHideSources(checked === true)}
          />
          <Label htmlFor={hideId} className='leading-normal font-normal'>
            {t('Hide the old names from the model square')}
          </Label>
        </div>

        {preview.isError && (
          <p role='alert' className='text-destructive text-sm'>
            {preview.error.message}
          </p>
        )}
        {mutation.isError && (
          <p role='alert' className='text-destructive text-sm'>
            {mutation.error.message || t('Failed to merge models')}
          </p>
        )}
      </div>
    </Dialog>
  )
}
