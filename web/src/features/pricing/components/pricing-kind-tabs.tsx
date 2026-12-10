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
import { useTranslation } from 'react-i18next'

import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

import { MODEL_TYPES, getModelTypeLabels } from '../constants'

type PricingKindTabsProps = {
  value: string
  /** Models of each kind the current search finds. */
  counts: { video: number; image: number }
  onChange: (value: string) => void
  className?: string
}

/** Video or image models: the page lists one kind at a time. */
export function PricingKindTabs(props: PricingKindTabsProps) {
  const { t } = useTranslation()
  const labels = getModelTypeLabels(t)
  const kinds = [
    { value: MODEL_TYPES.VIDEO, count: props.counts.video },
    { value: MODEL_TYPES.IMAGE, count: props.counts.image },
  ]

  return (
    <Tabs
      value={props.value}
      onValueChange={(value) => props.onChange(String(value))}
      className={props.className}
    >
      <TabsList aria-label={t('Model Type')} className='p-1 group-data-horizontal/tabs:h-11'>
        {kinds.map((kind) => (
          <TabsTrigger
            key={kind.value}
            value={kind.value}
            className='text-body-sm gap-2 px-4'
          >
            {labels[kind.value]}
            <span className='bg-muted text-muted-foreground text-caption rounded-md px-1.5 py-0.5 tabular-nums'>
              {kind.count}
            </span>
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}
