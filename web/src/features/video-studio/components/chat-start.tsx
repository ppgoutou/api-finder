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
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useBillingTime } from '@/features/pricing/hooks/use-billing-time'
import {
  getDynamicDisplayGroupRatio,
  getDynamicPricingSummary,
} from '@/features/pricing/lib/dynamic-price'
import type { PricingModel } from '@/features/pricing/types'
import { getLobeIcon } from '@/lib/lobe-icon'
import { cn } from '@/lib/utils'
import { useSystemConfigStore } from '@/stores/system-config-store'

/** Sent as they read, so each is a complete request. */
const STARTER_PROMPTS = [
  'Write a prompt for a 5-second video of a cat walking toward the camera in morning light',
  'Write three short scripts for a product video',
  'Explain what makes a good video prompt',
  'Suggest five ideas for a short video',
] as const

interface ChatModelCardProps {
  model: PricingModel
  group: string
  selected: boolean
  priceRate: number
  usdExchangeRate: number
  onSelect: () => void
}

function ChatModelCard(props: ChatModelCardProps) {
  const { t } = useTranslation()
  const billingTime = useBillingTime(props.model.billing_expr)
  const currency = useSystemConfigStore((state) => state.config.currency)
  const prices = useMemo(
    () =>
      getDynamicPricingSummary(props.model, {
        now: billingTime === undefined ? undefined : new Date(billingTime),
        tokenUnit: 'M',
        priceRate: props.priceRate,
        usdExchangeRate: props.usdExchangeRate,
        groupRatioMultiplier: getDynamicDisplayGroupRatio(
          props.model,
          props.group
        ),
      })?.primaryEntries.filter((entry) => entry.labelKind === 'i18n') ?? [],
    // Currency is read indirectly by the price formatter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      props.model,
      props.group,
      props.priceRate,
      props.usdExchangeRate,
      billingTime,
      currency,
    ]
  )
  const iconKey = props.model.icon || props.model.vendor_icon

  return (
    <Button
      variant='outline'
      aria-pressed={props.selected}
      onClick={props.onSelect}
      className={cn(
        'rounded-card h-auto flex-col items-stretch gap-2 p-4 text-left whitespace-normal',
        props.selected && 'border-primary ring-primary/20 ring-2'
      )}
    >
      <span className='flex items-center gap-2 text-sm font-semibold'>
        {iconKey && getLobeIcon(iconKey, 22)}
        <span className='min-w-0 truncate'>
          {props.model.display_name || props.model.model_name}
        </span>
      </span>
      {props.model.description && (
        <span className='text-muted-foreground line-clamp-2 text-xs font-normal'>
          {props.model.description}
        </span>
      )}
      {prices.length > 0 && (
        <span className='text-muted-foreground flex flex-wrap gap-x-3 text-xs font-normal'>
          {prices.map((entry) => (
            <span key={entry.key}>
              {t(entry.shortLabel)}{' '}
              <span className='text-foreground font-price font-medium tabular-nums'>
                {entry.formatted}
              </span>
            </span>
          ))}
          <span>/ 1M tokens</span>
        </span>
      )}
    </Button>
  )
}

interface ChatStartProps {
  models: PricingModel[]
  selectedModel: string
  group: string
  priceRate: number
  usdExchangeRate: number
  disabled: boolean
  onSelectModel: (model: string) => void
  onSelectPrompt: (prompt: string) => void
}

/** Before the first message: the chat models with prices, and things to ask. */
export function ChatStart(props: ChatStartProps) {
  const { t } = useTranslation()

  return (
    <div className='flex flex-col gap-4'>
      <div className='grid gap-3 sm:grid-cols-2'>
        {props.models.map((model) => (
          <ChatModelCard
            key={model.model_name}
            model={model}
            group={props.group}
            selected={model.model_name === props.selectedModel}
            priceRate={props.priceRate}
            usdExchangeRate={props.usdExchangeRate}
            onSelect={() => props.onSelectModel(model.model_name)}
          />
        ))}
      </div>
      <div className='flex flex-col gap-2'>
        <span className='text-muted-foreground text-xs'>{t('Try asking')}</span>
        <div className='flex flex-wrap gap-2'>
          {STARTER_PROMPTS.map((prompt) => (
            <Button
              key={prompt}
              variant='outline'
              size='sm'
              disabled={props.disabled}
              className='h-auto min-h-7 rounded-full py-1 text-left whitespace-normal'
              onClick={() => props.onSelectPrompt(t(prompt))}
            >
              {t(prompt)}
            </Button>
          ))}
        </div>
      </div>
    </div>
  )
}
