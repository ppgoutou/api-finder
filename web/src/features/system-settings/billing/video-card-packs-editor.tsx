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
import { Plus, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { CardCurrencyToggle } from '@/features/video-cards/components/card-currency-toggle'
import {
  type CardMoney,
  useCardMoney,
} from '@/features/video-cards/hooks/use-card-money'
import { usePricingPreferencesStore } from '@/stores/pricing-preferences-store'

import {
  pricePerCard,
  type VideoCardSettingsDraft,
} from './video-card-settings'

type PackRow = VideoCardSettingsDraft['packs'][number]
type PackField = 'price' | 'cards' | 'newUserBonus' | 'usdtBonus'

const EMPTY_PACK: PackRow = {
  cards: '',
  price: '',
  newUserBonus: '0',
  usdtBonus: '0',
  recommended: false,
}

function perCardText(
  pack: PackRow,
  withExtras: boolean,
  money: CardMoney
): string {
  const usd = pricePerCard(pack, withExtras)
  return usd === null ? '-' : money.fromUsd(usd)
}

/**
 * The packs on sale and what a card comes to in each. Prices are always typed
 * in dollars, which is what customers pay; yuan is only for reading.
 */
export function VideoCardPacksEditor(props: {
  packs: PackRow[]
  cnyPerUsd: number
  onChange: (packs: PackRow[]) => void
}) {
  const { t } = useTranslation()
  const money = useCardMoney(props.cnyPerUsd)
  const inYuan =
    usePricingPreferencesStore((state) => state.cardCurrency) === 'CNY' &&
    props.cnyPerUsd > 0
  const update = (index: number, patch: Partial<PackRow>) =>
    props.onChange(
      props.packs.map((pack, at) =>
        at === index ? { ...pack, ...patch } : pack
      )
    )
  const field = (
    index: number,
    key: PackField,
    label: string,
    inputMode: 'numeric' | 'decimal' = 'numeric'
  ) => (
    <Input
      className='w-24'
      inputMode={inputMode}
      aria-label={t('{{field}}, pack {{number}}', {
        field: label,
        number: index + 1,
      })}
      value={props.packs[index][key]}
      onChange={(event) => update(index, { [key]: event.target.value })}
    />
  )

  return (
    <div className='flex flex-col gap-3'>
      {props.packs.length > 0 && (
        <div className='self-end'>
          <CardCurrencyToggle cnyPerUsd={props.cnyPerUsd} />
        </div>
      )}
      {props.packs.length > 0 && (
        <div className='rounded-card overflow-x-auto border'>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('Price (dollars)')}</TableHead>
                <TableHead>{t('Number of cards')}</TableHead>
                <TableHead className='text-end'>{t('Per card')}</TableHead>
                <TableHead className='ps-6'>
                  {t('Extra for new users')}
                </TableHead>
                <TableHead>{t('Extra for USDT')}</TableHead>
                <TableHead className='text-end'>
                  {t('Per card with both extras')}
                </TableHead>
                <TableHead className='ps-6'>{t('Recommended')}</TableHead>
                <TableHead>
                  <span className='sr-only'>{t('Remove')}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {props.packs.map((pack, index) => (
                // Rows have no identity of their own until they are saved.
                // eslint-disable-next-line react/no-array-index-key
                <TableRow key={index}>
                  <TableCell>
                    <div className='flex items-center gap-2'>
                      {field(index, 'price', t('Price (dollars)'), 'decimal')}
                      {inYuan && Number(pack.price) > 0 && (
                        <span className='text-muted-foreground text-xs tabular-nums'>
                          {money.fromUsd(Number(pack.price))}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    {field(index, 'cards', t('Number of cards'))}
                  </TableCell>
                  <TableCell className='text-end tabular-nums'>
                    {perCardText(pack, false, money)}
                  </TableCell>
                  <TableCell className='ps-6'>
                    {field(index, 'newUserBonus', t('Extra for new users'))}
                  </TableCell>
                  <TableCell>
                    {field(index, 'usdtBonus', t('Extra for USDT'))}
                  </TableCell>
                  <TableCell className='text-end tabular-nums'>
                    {perCardText(pack, true, money)}
                  </TableCell>
                  <TableCell className='ps-6'>
                    <Switch
                      aria-label={t('{{field}}, pack {{number}}', {
                        field: t('Recommended'),
                        number: index + 1,
                      })}
                      checked={pack.recommended}
                      onCheckedChange={(recommended) =>
                        update(index, { recommended })
                      }
                    />
                  </TableCell>
                  <TableCell>
                    <Button
                      type='button'
                      variant='ghost'
                      size='icon'
                      aria-label={t('{{field}}, pack {{number}}', {
                        field: t('Remove'),
                        number: index + 1,
                      })}
                      onClick={() =>
                        props.onChange(
                          props.packs.filter((_, at) => at !== index)
                        )
                      }
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <Button
        type='button'
        variant='outline'
        size='sm'
        className='self-start'
        onClick={() => props.onChange([...props.packs, EMPTY_PACK])}
      >
        <Plus aria-hidden />
        {t('Add a pack')}
      </Button>
    </div>
  )
}
