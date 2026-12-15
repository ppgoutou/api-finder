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
import { Video } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { StatusBadge, type StatusVariant } from '@/components/status-badge'
import { cn } from '@/lib/utils'

import { getBillingModeLabelKey } from '../lib/billing-mode'
import { isDynamicPricingModel } from '../lib/dynamic-price'
import type { PricingModel } from '../types'

// The shared text colours sit near 3:1 on white; a caption is small text and
// needs 4.5:1, so it takes a darker shade of the same hue in light mode.
const CAPTION_TEXT_CLASS: Partial<Record<StatusVariant, string>> = {
  warning: 'text-warning',
  info: 'text-info',
  // oxlint-disable-next-line design/no-raw-palette-color -- darker shade for 4.5:1 caption text
  purple: 'text-fuchsia-700 dark:text-chart-4',
}

interface ModelBillingModeBadgeProps {
  model: PricingModel
  appearance?: 'default' | 'caption'
  className?: string
}

export function ModelBillingModeBadge(props: ModelBillingModeBadgeProps) {
  const { t } = useTranslation()
  const labelKey = getBillingModeLabelKey(props.model)
  const label = t(labelKey)
  const isCaption = props.appearance === 'caption'
  const billsVideo =
    labelKey === 'Video billing (per second)' || labelKey === 'Per video'
  let variant: StatusVariant = 'purple'

  // Models sharing the label share its color, however their price is stored.
  if (labelKey !== 'Per Request' && isDynamicPricingModel(props.model)) {
    variant = 'warning'
  } else if (labelKey === 'Token-based') {
    variant = 'info'
  }

  return (
    <StatusBadge
      label={label}
      variant={variant}
      icon={isCaption && billsVideo ? Video : undefined}
      type={isCaption ? 'text' : undefined}
      copyable={false}
      size='sm'
      className={cn(
        isCaption && cn('text-xs font-normal', CAPTION_TEXT_CLASS[variant]),
        props.className
      )}
    />
  )
}
