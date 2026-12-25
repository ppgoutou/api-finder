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
import { Wallet } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { CardGlyph } from '@/features/video-cards/components/card-glyph'
import type { ModelProduct } from '@/features/video-cards/lib/products'

const TAB_CLASS =
  'min-h-9 min-w-0 flex-initial rounded-full border-[1.5px] px-3 font-semibold max-sm:whitespace-normal max-sm:leading-tight sm:px-4'

/**
 * What the wallet sells: credit or video cards. Small and to the left, so it
 * does not read as one more way to pay beside the options below it.
 */
export function PurchaseSwitch(props: {
  value: ModelProduct
  onChange: (product: ModelProduct) => void
}) {
  const { t } = useTranslation()
  return (
    <Tabs
      value={props.value}
      onValueChange={(value) => props.onChange(value as ModelProduct)}
      className='min-w-0'
    >
      <TabsList
        aria-label={t('Choose a product')}
        className='h-auto! max-w-full rounded-full'
      >
        <TabsTrigger
          value='standard'
          className={`${TAB_CLASS} data-active:text-brand-hover dark:data-active:text-brand-on-dark`}
        >
          <Wallet className='max-sm:hidden' aria-hidden />
          {t('Buy credit')}
        </TabsTrigger>
        <TabsTrigger
          value='cards'
          className={`${TAB_CLASS} purchase-tab-cards`}
        >
          <span className='hidden sm:inline-flex'>
            <CardGlyph className='h-4.5 w-7' />
          </span>
          {t('Buy video cards')}
        </TabsTrigger>
      </TabsList>
    </Tabs>
  )
}
