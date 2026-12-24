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

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { TableCell } from '@/components/ui/table'
import { cn } from '@/lib/utils'

import { useCardMoney } from '../hooks/use-card-money'
import {
  cardMargin,
  type CardPrices,
  MAX_CARDS_PER_VIDEO,
  type PoolRow,
  rangeText,
  supplyCost,
} from '../lib/card-pool'

const CARD_COUNTS = Array.from(
  { length: MAX_CARDS_PER_VIDEO + 1 },
  (_, cards) => cards
)

/** How many cards a video takes, or that it is not offered for cards. */
function CardCountSelect(props: {
  /** What is being priced: the model with its resolution, if it has one. */
  label: string
  value: number
  edited: boolean
  onChange: (cards: number) => void
}) {
  const { t } = useTranslation()
  const items = CARD_COUNTS.map((cards) => ({
    value: String(cards),
    label:
      cards === 0 ? t('Not offered') : t('{{count}} cards', { count: cards }),
  }))
  return (
    <Select
      items={items}
      value={String(props.value)}
      onValueChange={(value) => props.onChange(Number(value))}
    >
      <SelectTrigger
        className={cn('min-w-24', props.edited && 'border-primary')}
        aria-label={props.label}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        <SelectGroup>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}

/**
 * The cells of one resolution of a model paid with cards: its supply cost, how
 * many cards a video takes, and the margin range that leaves.
 */
export function PoolResolutionCells(props: {
  row: PoolRow
  entry: PoolRow['entries'][number]
  prices: CardPrices
  edited?: boolean
  onChange: (cards: number) => void
}) {
  const { t } = useTranslation()
  const { entry, row } = props
  const money = useCardMoney(props.prices.cnyPerUsd)
  const resolution = entry.resolution || t('Each video')
  const cost = supplyCost(row.offered, entry.resolution)
  const margin = cardMargin(
    row.offered,
    entry.resolution,
    entry.cards,
    props.prices
  )
  return (
    <>
      <TableCell>{resolution}</TableCell>
      <TableCell className='text-end tabular-nums'>
        {cost
          ? rangeText(money.fromCny(cost.low_cny), money.fromCny(cost.high_cny))
          : t('Unknown')}
        {cost && entry.cards > 1 && (
          <p className='text-muted-foreground text-xs'>
            {t('{{cost}} per card', {
              cost: rangeText(
                money.fromCny(cost.low_cny / entry.cards),
                money.fromCny(cost.high_cny / entry.cards)
              ),
            })}
          </p>
        )}
      </TableCell>
      <TableCell className='ps-8'>
        <CardCountSelect
          label={`${row.model} ${resolution}`}
          value={entry.cards}
          edited={props.edited === true}
          onChange={props.onChange}
        />
      </TableCell>
      <TableCell>
        {margin ? (
          <>
            <span
              className={cn(
                'font-medium',
                margin.tooLow ? 'text-destructive' : 'text-success'
              )}
            >
              {rangeText(`${margin.low}%`, `${margin.high}%`)}
            </span>
            {margin.tooLow && (
              <p className='text-destructive text-xs'>
                {t('Can fall under the lowest margin of {{percent}}%', {
                  percent: row.offered?.min_margin_percent ?? 0,
                })}
              </p>
            )}
          </>
        ) : (
          <span className='text-muted-foreground'>-</span>
        )}
      </TableCell>
    </>
  )
}
