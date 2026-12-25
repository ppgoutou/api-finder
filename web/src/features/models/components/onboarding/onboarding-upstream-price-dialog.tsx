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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { CopyButton } from '@/components/copy-button'
import {
  StaticDataTable,
  type StaticDataTableColumn,
} from '@/components/data-table'
import { Dialog } from '@/components/dialog'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Textarea } from '@/components/ui/textarea'
import type { ModelPricingEntry } from '@/features/model-pricing/api'
import {
  modelPricingDisplay,
  type PricingValues,
} from '@/features/model-pricing/pricing'
import { DynamicPricingBreakdown } from '@/features/pricing/components/dynamic-pricing-breakdown'
import { ModelPriceCell } from '@/features/pricing/components/model-price-cell'
import { isDynamicPricingModel } from '@/features/pricing/lib/dynamic-price'
import type { BillingUsageSchema, PricingModel } from '@/features/pricing/types'
import { getCurrencyDisplay } from '@/lib/currency'
import { formatPercent } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useSystemConfigStore } from '@/stores/system-config-store'

import {
  undeclaredUsageKeys,
  upstreamExpressionChanges,
} from '../../lib/onboarding'
import {
  appliedFinalPrice,
  comparePriceRows,
  convertedLineFields,
  keepSalePriceMarkup,
  markupRowCondition,
  markupTiersMissing,
  optionsWithdrawnBy,
  ratioPriceRows,
  type PriceComparisonRow,
} from '../../lib/onboarding-markup'
import type {
  OnboardingMarkup,
  UpstreamApplyMarkup,
  UpstreamModelPrice,
  UpstreamPriceChange,
} from '../../types'
import { ConvertedLineCosts } from './onboarding-converted-line-costs'
import { UpstreamExpressionChanges } from './onboarding-upstream-expression-change'
import { ChangeFields } from './onboarding-upstream-prices'

/**
 * The supplier price just fetched for one model next to the current one, so
 * the admin decides whether to apply it. Nothing changes before that.
 */
export function UpstreamPriceDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  modelName: string
  entry: ModelPricingEntry | undefined
  priced: boolean
  upstream: UpstreamModelPrice | undefined
  /** The line's cost when last handled, for a review of one supplier line. */
  baseline?: PricingValues
  /**
   * How far the line's one base price moved, for a model priced by hand as
   * multiples of it: applying moves every tier by this ratio.
   */
  priceRatio?: number
  change: UpstreamPriceChange | undefined
  markup: OnboardingMarkup | undefined
  priceFactor: number
  busy: boolean
  applying: boolean
  /** New adjustments when the sale price is kept; absent keeps the saved ones. */
  onApply: (markup?: UpstreamApplyMarkup) => void
  /** Absent when there is no change to handle. */
  onAcknowledge?: () => void
  /** The supplier line under review, named in the plugin instruction. */
  channelName?: string
  /** The supplier's price list dropped the model. */
  gone?: boolean
  takingDown?: boolean
  /** Takes the model off this line; absent where nothing is on sale yet. */
  onTakeDown?: () => void
}) {
  const { t } = useTranslation()
  // A model the supplier dropped has no price to apply.
  const latest =
    props.gone || props.upstream?.error ? undefined : props.upstream?.pricing
  const undeclared = undeclaredUsageKeys(
    latest?.['billing_setting.billing_expr'],
    props.entry?.usage_schema
  )
  // A line whose plugin converts usage is costed on its own: the model price
  // is neither compared with it nor replaced by it.
  const converted =
    props.priced && props.entry
      ? convertedLineFields(props.baseline, latest, props.entry.usage_schema)
      : []
  const ownCost = converted.length > 0
  const missingTiers = latest ? markupTiersMissing(props.markup, latest) : []
  // A schema that lacks the price's fields would misread its tiers.
  const schema = undeclared.length ? undefined : props.entry?.usage_schema
  // A price set by hand as multiples of the supplier's base follows the base
  // as a whole: its tiers are not the supplier's, so nothing is compared.
  const ratio =
    props.priced && !props.markup && latest && props.entry && !ownCost
      ? props.priceRatio
      : undefined
  let rows: PriceComparisonRow[] = []
  if (ratio !== undefined && props.entry) {
    rows = ratioPriceRows(props.entry, ratio, props.priceFactor)
  } else if (latest && props.entry) {
    rows = comparePriceRows(
      { ...props.entry, usage_schema: schema },
      props.markup,
      latest,
      props.priceFactor
    )
  }
  // Keeping the sale price needs the current final price of some tier.
  const canKeepSalePrice =
    ratio !== undefined ||
    rows.some(
      (row) => row.currentFinal !== undefined && row.latestSupply !== undefined
    )
  const [mode, setMode] = useState<'follow' | 'keep_sale'>('follow')
  // Each review starts from the default: the final price follows.
  const [wasOpen, setWasOpen] = useState(props.open)
  if (props.open !== wasOpen) {
    setWasOpen(props.open)
    if (props.open) setMode('follow')
  }
  const expressionChanges =
    props.change && props.change.channel_id === props.upstream?.channel_id
      ? upstreamExpressionChanges(props.change, [
          props.entry?.configured,
          props.markup?.base_expr,
        ])
      : []
  const gone =
    props.gone ?? (!props.upstream && props.change?.kind === 'removed')
  // Tiers the current price has and the latest one lacks.
  const droppedTiers = [
    ...new Set([
      ...missingTiers,
      ...rows
        .filter((row) => row.latestSupply === undefined)
        .map((row) => row.row.tier),
    ]),
  ]
  // More than a price moved: the model is gone, its tiers differ, or the
  // supplier bills other usage fields. The choice is then to follow the
  // supplier or stop selling, not how to carry a price change over.
  const reshaped =
    !ownCost &&
    ratio === undefined &&
    props.priced &&
    (gone ||
      undeclared.length > 0 ||
      droppedTiers.length > 0 ||
      rows.some((row) => row.currentSupply === undefined) ||
      expressionChanges.some(
        (change) => change.added.length > 0 || change.removed.length > 0
      ))
  const keepSalePrice = !reshaped && canKeepSalePrice && mode === 'keep_sale'
  const [pluginTask, setPluginTask] = useState<'tiers' | 'fields' | null>(null)
  const [confirmingTakeDown, setConfirmingTakeDown] = useState(false)
  // A supplier that dropped some tiers still shares the others with the
  // current price: applying takes the dropped tiers and their adjustments
  // out. A price with no tier in common was built on something else, and
  // dropping every adjustment would sell at cost.
  const dropsTiers =
    missingTiers.length > 0 &&
    rows.some(
      (row) => row.currentSupply !== undefined && row.latestSupply !== undefined
    )
  const canApply =
    !ownCost &&
    latest !== undefined &&
    undeclared.length === 0 &&
    (missingTiers.length === 0 || dropsTiers)
  const applyMarkup = (): UpstreamApplyMarkup | undefined => {
    if (ratio !== undefined) return undefined
    if (keepSalePrice) return keepSalePriceMarkup(rows, props.priceFactor)
    if (!dropsTiers) return undefined
    return {
      tiers: Object.fromEntries(
        Object.entries(props.markup?.tiers ?? {}).filter(
          ([tier]) => !missingTiers.includes(tier)
        )
      ),
    }
  }
  // Options that stop being sold with this price, told before syncing.
  const withdrawing =
    latest && canApply
      ? optionsWithdrawnBy(
          schema,
          rows
            .filter((row) => row.currentSupply !== undefined)
            .map((row) => row.row.tier),
          latest
        )
      : []
  let applyLabel = reshaped ? t('Sync') : t('Apply upstream price')
  if (props.applying) applyLabel = t('Saving...')
  const pluginInstruction =
    pluginTask === 'fields'
      ? t(
          'Supplier channel {{channel}} now charges model {{model}} by usage fields its task plugin does not declare: {{fields}}. Please update the task plugin this channel uses: declare these fields in the usage schema of this model and report them at settlement, raise the plugin version, then upload and activate it. Do not change other models.',
          {
            channel: props.channelName ?? props.upstream?.channel_name ?? '',
            model: props.modelName,
            fields: undeclared.join(', '),
          }
        )
      : t(
          'Supplier channel {{channel}} no longer offers these tiers of model {{model}}: {{tiers}}. Please update the task plugin this channel uses: stop declaring these tiers for this model in its request limits, usage schema and usage examples, raise the plugin version, then upload and activate it. Do not change other models.',
          {
            channel: props.channelName ?? props.upstream?.channel_name ?? '',
            model: props.modelName,
            tiers: droppedTiers.join(', '),
          }
        )

  return (
    <>
      <Dialog
        open={props.open}
        onOpenChange={props.onOpenChange}
        title={t('Latest upstream price')}
        description={t(
          '{{model}}: check the change, then decide whether to apply it. Nothing changes until you apply it.',
          { model: props.modelName }
        )}
        contentClassName='sm:max-w-4xl'
        footer={
          <>
            <Button
              variant='outline'
              disabled={props.busy}
              onClick={() => props.onOpenChange(false)}
            >
              {latest ? t('Keep current price') : t('Close')}
            </Button>
            {props.onAcknowledge && (
              <Button
                variant='outline'
                disabled={props.busy}
                onClick={props.onAcknowledge}
              >
                {t('Mark handled')}
              </Button>
            )}
            {(reshaped || ownCost) && props.onTakeDown && (
              <Button
                variant='destructive'
                disabled={props.busy}
                onClick={() => {
                  // A dropped tier stays requestable until the plugin stops
                  // declaring it.
                  if (!gone && droppedTiers.length > 0) setPluginTask('tiers')
                  else setConfirmingTakeDown(true)
                }}
              >
                {t('Take down')}
              </Button>
            )}
            {reshaped && latest && undeclared.length > 0 && (
              <Button
                disabled={props.busy}
                onClick={() => setPluginTask('fields')}
              >
                {t('Sync')}
              </Button>
            )}
            {canApply && (
              <Button
                disabled={
                  props.busy ||
                  (ratio !== undefined && keepSalePrice && !props.onAcknowledge)
                }
                onClick={() => {
                  // With no cost to rewrite, keeping the sale price of a
                  // price that follows a base only accepts the new base.
                  if (ratio !== undefined && keepSalePrice) {
                    props.onAcknowledge?.()
                  } else {
                    props.onApply(applyMarkup())
                  }
                }}
              >
                {applyLabel}
              </Button>
            )}
          </>
        }
      >
        <div className='space-y-4'>
          {props.gone ? (
            <div className='min-w-0 space-y-1.5'>
              <StatusBadge
                size='sm'
                variant='danger'
                label={t('Gone from price list')}
              />
              <p className='text-sm'>
                {t(
                  'The price list of {{name}} no longer has this model, so there is no upstream price to apply. The current price stays as it is.',
                  { name: props.channelName ?? '' }
                )}
              </p>
            </div>
          ) : (
            <UpstreamPriceStatus
              upstream={props.upstream}
              change={props.change}
              priced={props.priced}
              watched
            />
          )}
          {!ownCost && (
            <UpstreamExpressionChanges
              changes={expressionChanges}
              usageSchema={props.entry?.usage_schema}
            />
          )}
          {latest && undeclared.length > 0 && !ownCost && (
            <p role='alert' className='text-destructive text-sm'>
              {t(
                'The task plugin does not declare these usage fields yet: {{fields}}. Update the plugin first.',
                { fields: undeclared.join(', ') }
              )}
            </p>
          )}
          {latest && undeclared.length === 0 && dropsTiers && (
            <p role='status' className='text-warning text-sm'>
              {t(
                'This supplier price no longer has these tiers: {{tiers}}. Applying it removes them and their price adjustments.',
                { tiers: missingTiers.join(', ') }
              )}
            </p>
          )}
          {withdrawing.length > 0 && (
            <p role='note' className='text-warning text-sm'>
              {t(
                'Syncing also stops selling these options: {{options}}. They leave the model card, requests for them are refused without charge, and you are asked to confirm an updated description.',
                { options: withdrawing.join(', ') }
              )}
            </p>
          )}
          {latest &&
            undeclared.length === 0 &&
            missingTiers.length > 0 &&
            !dropsTiers && (
              <p role='alert' className='text-destructive text-sm'>
                {t(
                  'The saved price adjustments are for tiers this supplier price does not have: {{tiers}}. It cannot be applied as it is; set the price by hand or clear the adjustments first.',
                  { tiers: missingTiers.join(', ') }
                )}
              </p>
            )}
          {ratio !== undefined && (
            <p role='note' className='text-sm'>
              {t(
                'The supplier lists one base price for this model, and its tiers are set by hand as multiples of it. The base moved by {{change}}: following it moves every tier by the same ratio, and keeping the sale price only accepts the new base.',
                { change: formatPercent((ratio - 1) * 100) }
              )}
            </p>
          )}
          {latest &&
            undeclared.length === 0 &&
            canKeepSalePrice &&
            !reshaped && (
              <RadioGroup
                aria-label={t('How to apply')}
                value={mode}
                onValueChange={(value) => setMode(value as typeof mode)}
                className='grid gap-2 sm:grid-cols-2'
              >
                <ApplyModeOption
                  value='follow'
                  label={t('Final price follows the supply price')}
                  description={t(
                    'Saved price adjustments stay; the final price moves with the supply price.'
                  )}
                />
                <ApplyModeOption
                  value='keep_sale'
                  label={t('Keep the sale price, update the cost')}
                  description={t(
                    'Customers keep paying the current final price; price adjustments are recalculated for the new supply price.'
                  )}
                />
              </RadioGroup>
            )}
          {ownCost && props.entry && props.upstream && (
            <ConvertedLineCosts
              entry={props.entry}
              markup={props.markup}
              line={{
                channel_id: props.upstream.channel_id,
                channel_name: props.upstream.channel_name,
                serving: true,
                baseline: props.baseline,
                latest,
                changed: !props.upstream.in_sync,
              }}
              fields={converted}
              priceFactor={props.priceFactor}
            />
          )}
          {latest && !ownCost && (ratio === undefined || rows.length > 0) && (
            <PriceComparison
              modelName={props.modelName}
              entry={props.entry}
              priced={props.priced}
              latest={latest}
              schema={schema}
              rows={rows}
              keepSalePrice={keepSalePrice}
              byRatio={ratio !== undefined}
            />
          )}
        </div>
      </Dialog>
      <Dialog
        open={pluginTask !== null}
        onOpenChange={(open) => {
          if (!open) setPluginTask(null)
        }}
        title={t('Update the plugin first')}
        description={
          pluginTask === 'fields'
            ? t(
                'The new upstream price charges usage the plugin does not report yet, so it cannot be synced from here. Copy the instruction below and send it to Claude to update the plugin.'
              )
            : t(
                'Sync already stops selling a dropped tier: it leaves the model card and its requests are refused. To also remove it from what the plugin declares, copy the instruction below and send it to Claude.'
              )
        }
        footer={
          <>
            <Button variant='outline' onClick={() => setPluginTask(null)}>
              {t('Close')}
            </Button>
            <CopyButton
              value={pluginInstruction}
              aria-label={t('Copy instruction')}
              variant='default'
              size='default'
            >
              {t('Copy instruction')}
            </CopyButton>
          </>
        }
      >
        <Textarea
          readOnly
          rows={6}
          aria-label={t('Instruction for Claude')}
          value={pluginInstruction}
        />
      </Dialog>
      <ConfirmDialog
        open={confirmingTakeDown}
        onOpenChange={setConfirmingTakeDown}
        title={t('Take down {{model}}?', { model: props.modelName })}
        desc={t(
          'If another supplier line still serves this model, it only leaves the delisted line and stays on sale. Otherwise the model is taken down: it is hidden from the model square, removed from every channel, and its price is removed.'
        )}
        confirmText={t('Take down')}
        destructive
        isLoading={props.takingDown}
        handleConfirm={() => {
          setConfirmingTakeDown(false)
          props.onTakeDown?.()
        }}
      />
    </>
  )
}

function ApplyModeOption(props: {
  value: string
  label: string
  description: string
}) {
  const id = `upstream-apply-${props.value}`
  return (
    <div className='has-data-checked:border-primary flex items-start gap-2 rounded-lg border p-3'>
      <RadioGroupItem value={props.value} id={id} className='mt-0.5' />
      <Label htmlFor={id} className='grid cursor-pointer gap-1 font-normal'>
        <span className='font-medium'>{props.label}</span>
        <span className='text-muted-foreground text-xs'>
          {props.description}
        </span>
      </Label>
    </div>
  )
}

function PriceComparison(props: {
  modelName: string
  entry: ModelPricingEntry | undefined
  priced: boolean
  latest: NonNullable<UpstreamModelPrice['pricing']>
  schema: BillingUsageSchema | undefined
  rows: PriceComparisonRow[]
  keepSalePrice: boolean
  /** The rows hold final prices alone: every tier follows one base price. */
  byRatio?: boolean
}) {
  const { t, i18n } = useTranslation()
  useSystemConfigStore((s) => s.config.currency)
  const rows = props.rows
  if (rows.length === 0) {
    return (
      <div className='grid gap-4 lg:grid-cols-2'>
        <section className='min-w-0 space-y-2'>
          <h4 className='text-sm font-medium'>{t('Current price')}</h4>
          {props.entry && props.priced ? (
            <PriceSummary
              model={modelPricingDisplay(props.entry)}
              usageSchema={props.entry.usage_schema}
            />
          ) : (
            <p className='text-muted-foreground text-sm'>{t('No price yet')}</p>
          )}
        </section>
        <section className='min-w-0 space-y-2'>
          <h4 className='text-sm font-medium'>{t('Latest upstream price')}</h4>
          <PriceSummary
            model={modelPricingDisplay({
              model_name: props.modelName,
              effective: props.latest,
              usage_schema: props.schema,
            })}
            usageSchema={props.schema}
          />
        </section>
      </div>
    )
  }

  const { meta } = getCurrencyDisplay()
  const symbol = meta.kind === 'tokens' ? '$' : meta.symbol
  const rate = meta.kind === 'tokens' ? 1 : meta.exchangeRate
  const language = i18n.resolvedLanguage || i18n.language
  const price = (usd: number | undefined, row: PriceComparisonRow) => {
    if (usd === undefined) return '—'
    let unit = t('s')
    if (row.row.unit === 'image') unit = t('image')
    else if (row.row.unit === 'video') unit = t('video')
    return `${symbol}${(usd * rate).toFixed(4)}/${unit}`
  }
  const columns: StaticDataTableColumn<PriceComparisonRow>[] = [
    {
      id: 'condition',
      header: t('Conditions'),
      cell: ({ row }) =>
        markupRowCondition(row, rows.length === 1, props.schema, language, t),
    },
    {
      id: 'current-supply',
      header: t('Current supply price'),
      cellClassName: 'font-mono',
      cell: (row) => price(row.currentSupply, row),
    },
    {
      id: 'latest-supply',
      header: t('Latest supply price'),
      cellClassName: 'font-mono font-medium',
      cell: (row) => (
        <div>
          {price(row.latestSupply, row)}
          <PriceDelta from={row.currentSupply} to={row.latestSupply} />
        </div>
      ),
    },
    {
      id: 'current-final',
      header: t('Current final price'),
      cellClassName: 'font-mono',
      cell: (row) => price(row.currentFinal, row),
    },
    {
      id: 'latest-final',
      header: t('Final price after applying'),
      cellClassName: 'font-mono font-medium',
      cell: (row) => {
        const final = props.byRatio
          ? ratioFinalPrice(row, props.keepSalePrice)
          : appliedFinalPrice(row, props.keepSalePrice)
        const loss =
          final !== undefined &&
          row.latestSupply !== undefined &&
          final < row.latestSupply
        return (
          <div className={cn(loss && 'text-destructive')}>
            {price(final, row)}
            {loss && (
              <div className='font-sans text-xs font-normal'>
                {t('Below supply price')}
              </div>
            )}
          </div>
        )
      },
    },
    {
      id: 'margin',
      header: t('Margin: now → after applying'),
      cellClassName: 'font-mono',
      cell: (row) => {
        const before = margin(row.currentSupply, row.currentFinal)
        const after = margin(
          row.latestSupply,
          appliedFinalPrice(row, props.keepSalePrice)
        )
        return (
          <div>
            {formatPercent(before)} → {formatPercent(after)}
          </div>
        )
      },
    },
  ]
  // A price that follows one base price has no supply price per tier.
  const finalOnly = ['condition', 'current-final', 'latest-final']
  return (
    <section className='space-y-2'>
      <StaticDataTable
        tableClassName='text-sm'
        headerRowClassName='hover:bg-transparent'
        data={rows}
        getRowKey={(row) => row.row.tier}
        columns={
          props.byRatio
            ? columns.filter((column) => finalOnly.includes(column.id))
            : columns
        }
      />
      <p className='text-muted-foreground text-xs'>
        {t(
          'Supply prices already include the key group ratio. Final prices and margins are for the default group.'
        )}
      </p>
    </section>
  )
}

/** What a tier that follows the base price charges once it is handled. */
function ratioFinalPrice(
  row: PriceComparisonRow,
  keepSalePrice: boolean
): number | undefined {
  return keepSalePrice ? row.currentFinal : row.latestFinal
}

/** The share of the final price kept as profit, in percent. */
function margin(
  supply: number | undefined,
  final: number | undefined
): number | undefined {
  if (supply === undefined || !final) return undefined
  return Number((((final - supply) / final) * 100).toFixed(2))
}

/** How far the supply price moves: a rise costs more, a cut costs less. */
function PriceDelta(props: {
  from: number | undefined
  to: number | undefined
}) {
  if (!props.from || props.to === undefined) return null
  const percent = Number(((props.to / props.from - 1) * 100).toFixed(2))
  if (percent === 0) return null
  return (
    <div
      className={cn(
        'text-xs font-normal',
        percent > 0 ? 'text-destructive' : 'text-success'
      )}
    >
      {percent > 0 ? '+' : ''}
      {formatPercent(percent)}
    </div>
  )
}

export function PriceSummary(props: {
  model: PricingModel
  usageSchema: BillingUsageSchema | undefined
}) {
  return (
    <div className='space-y-2'>
      <div className='max-w-xs'>
        <ModelPriceCell
          model={props.model}
          options={{ tokenUnit: 'M' }}
          showExpression={false}
        />
      </div>
      {isDynamicPricingModel(props.model) && (
        <DynamicPricingBreakdown
          compact
          sortTiersBySchema
          billingExpr={props.model.billing_expr}
          usageSchema={props.usageSchema}
        />
      )}
    </div>
  )
}

/** Where the model's supplier price stands and what changed about it. */
export function UpstreamPriceStatus(props: {
  upstream: UpstreamModelPrice | undefined
  change: UpstreamPriceChange | undefined
  priced: boolean
  /** Whether a channel of the model has a supplier token. */
  watched: boolean
}) {
  const { t } = useTranslation()
  const upstream = props.upstream
  if (!upstream && props.change?.kind === 'removed') {
    return (
      <div className='min-w-0 space-y-1.5'>
        <StatusBadge
          size='sm'
          variant='danger'
          label={t('Gone from price list')}
        />
        <p className='text-sm'>
          {t(
            'The price list of {{name}} no longer has this model, so there is no upstream price to apply. The current price stays as it is.',
            { name: props.change.channel_name }
          )}
        </p>
      </div>
    )
  }
  if (!upstream) {
    return (
      <p className='text-muted-foreground text-sm'>
        {props.watched
          ? t("The supplier's price list has no price for this model.")
          : t(
              'No upstream price yet. Add the supplier token, then check upstream prices.'
            )}
      </p>
    )
  }
  if (upstream.error) {
    return (
      <p role='alert' className='text-destructive text-sm'>
        {t(upstream.error)}
      </p>
    )
  }
  if (upstream.in_sync) {
    return (
      <StatusBadge
        size='sm'
        variant='success'
        label={t('Upstream price of {{name}} unchanged', {
          name: upstream.channel_name,
        })}
      />
    )
  }
  return (
    <div className='min-w-0 space-y-1.5'>
      <StatusBadge
        size='sm'
        variant='warning'
        label={
          props.priced
            ? t('Upstream price of {{name}} changed', {
                name: upstream.channel_name,
              })
            : t('No price yet')
        }
      />
      {props.change?.channel_id === upstream.channel_id && (
        <ChangeFields change={props.change} hideExpressions />
      )}
    </div>
  )
}
