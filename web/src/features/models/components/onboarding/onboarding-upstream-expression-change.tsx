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
import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { taskPriceLabel } from '@/features/pricing/lib/task-price-display'
import type { BillingUsageSchema } from '@/features/pricing/types'
import { cn } from '@/lib/utils'

import {
  upstreamFieldLabel,
  type UpstreamExpressionChange,
} from '../../lib/onboarding'

/**
 * What a supplier changed in its price expression. The comparison table
 * shows one price per tier, so a newly charged usage field, such as
 * reference video seconds, would otherwise leave the change invisible.
 */
export function UpstreamExpressionChanges(props: {
  changes: UpstreamExpressionChange[]
  usageSchema: BillingUsageSchema | undefined
}) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  if (props.changes.length === 0) return null
  const language = i18n.resolvedLanguage || i18n.language
  const label = (key: string) =>
    taskPriceLabel(props.usageSchema?.[key]?.description, key, language)
  const added = props.changes.flatMap((change) => change.added)
  const removed = [
    ...new Set(props.changes.flatMap((change) => change.removed)),
  ]

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className='space-y-2 rounded-lg border p-3 text-sm'
    >
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <span className='font-medium'>
          {t('The supplier changed its billing expression')}
        </span>
        <CollapsibleTrigger render={<Button size='sm' variant='outline' />}>
          <ChevronDown
            aria-hidden
            className={cn('size-4 transition-transform', open && 'rotate-180')}
          />
          {open ? t('Hide expressions') : t('Show expressions')}
        </CollapsibleTrigger>
      </div>
      {added.map((item) => (
        <div key={item.key} className='flex flex-wrap items-center gap-2'>
          <span>
            {t('Newly charged: {{field}}', { field: label(item.key) })}
          </span>
          <StatusBadge
            size='sm'
            variant={item.charged ? 'success' : 'warning'}
            label={
              item.charged
                ? t('Already in the current price')
                : t('Not in the current price')
            }
          />
        </div>
      ))}
      {removed.map((key) => (
        <div key={key}>
          {t('No longer charged: {{field}}', { field: label(key) })}
        </div>
      ))}
      {added.length === 0 && removed.length === 0 && (
        <p className='text-muted-foreground'>
          {t(
            'The charged usage stays the same. Compare the expressions for the other changes.'
          )}
        </p>
      )}
      <CollapsibleContent className='space-y-3'>
        {props.changes.map((change) => (
          <dl
            key={change.field}
            className='grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs'
          >
            <dt className='text-muted-foreground col-span-2 font-medium'>
              {upstreamFieldLabel(change.field, t)}
            </dt>
            <dt className='text-muted-foreground'>{t('Before change')}</dt>
            <dd className='font-mono break-all'>{change.previous}</dd>
            <dt className='text-muted-foreground'>{t('After change')}</dt>
            <dd className='font-mono break-all'>{change.current}</dd>
          </dl>
        ))}
      </CollapsibleContent>
    </Collapsible>
  )
}
