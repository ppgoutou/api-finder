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
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import type { ModelPricingEntry } from '@/features/model-pricing/api'
import { modelPricingDisplay } from '@/features/model-pricing/pricing'
import { DynamicPricingBreakdown } from '@/features/pricing/components/dynamic-pricing-breakdown'
import { ModelPriceCell } from '@/features/pricing/components/model-price-cell'
import { isDynamicPricingModel } from '@/features/pricing/lib/dynamic-price'

import { PriceSectionCard } from './price-section-card'

/**
 * The price card body of a model the tier table cannot show: a price made
 * another way, such as per token or a hand-written expression, edited in the
 * full pricing editor; or no price yet, set from the supplier's price or by
 * hand.
 */
export function PriceOtherBody(props: {
  entry?: ModelPricingEntry
  priced: boolean
  /** The supplier's price was read, so it can price the model. */
  hasSupplierPrice: boolean
  busy: boolean
  /** Opens the full pricing editor; absent when the model has no row to edit. */
  onEdit?: () => void
  onUseSupplierPrice: () => void
  /** Shown beside the edit button. */
  action?: ReactNode
}) {
  const { t } = useTranslation()
  if (props.priced && props.entry) {
    const model = modelPricingDisplay(props.entry)
    return (
      <PriceSectionCard
        tone='price'
        title={t('Selling price')}
        action={
          <div className='flex flex-wrap gap-2'>
            {props.onEdit && (
              <Button
                variant='outline'
                size='sm'
                disabled={props.busy}
                onClick={props.onEdit}
              >
                {t('Edit price')}
              </Button>
            )}
            {props.action}
          </div>
        }
      >
        <div className='p-4'>
          {isDynamicPricingModel(model) ? (
            <DynamicPricingBreakdown
              compact
              sortTiersBySchema
              billingExpr={model.billing_expr}
              usageSchema={props.entry.usage_schema}
            />
          ) : (
            <ModelPriceCell
              model={model}
              options={{ tokenUnit: 'M' }}
              showExpression={false}
            />
          )}
        </div>
      </PriceSectionCard>
    )
  }
  return (
    <div className='bg-card flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4'>
      <p className='text-muted-foreground text-sm'>
        {props.hasSupplierPrice
          ? t('Not priced yet. Price it from the supplier’s price, or by hand.')
          : t(
              'Not priced yet, and no supplier price was read. Fetch the latest price, or price it by hand.'
            )}
      </p>
      <div className='flex flex-wrap gap-2'>
        {props.action}
        {props.hasSupplierPrice && (
          <Button
            size='sm'
            disabled={props.busy}
            onClick={props.onUseSupplierPrice}
          >
            {t('Use supplier price')}
          </Button>
        )}
        {props.onEdit && (
          <Button
            variant='outline'
            size='sm'
            disabled={props.busy}
            onClick={props.onEdit}
          >
            {t('Price by hand')}
          </Button>
        )}
      </div>
    </div>
  )
}
