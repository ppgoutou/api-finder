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
import { Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type { PerVideoModel } from '@/features/video-cards/api'
import { cn } from '@/lib/utils'

import {
  cardMargin,
  type CardSale,
  MAX_CARDS_PER_VIDEO,
  poolRowForModel,
  type PoolRowDraft,
  supplyCost,
} from './video-card-settings'

const CARD_COUNTS = Array.from(
  { length: MAX_CARDS_PER_VIDEO + 1 },
  (_, cards) => cards
)

/** Both ends of a range, or one value when they read the same. */
function rangeText(low: string, high: string): string {
  return low === high ? low : `${low} – ${high}`
}

/** How many cards a video takes, or that it is not offered for cards. */
function CardCountSelect(props: {
  /** What is being priced: the model with its resolution, if it has one. */
  label: string
  value: number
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
      <SelectTrigger className='min-w-24' aria-label={props.label}>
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

function ModelName(props: {
  model: string
  offered: PerVideoModel | undefined
}) {
  const { t } = useTranslation()
  const displayName = props.offered?.display_name
  return (
    <div className='flex flex-col items-start gap-1'>
      <span>{displayName || props.model}</span>
      {displayName && displayName !== props.model && (
        <span data-table-text='secondary' className='text-muted-foreground'>
          {props.model}
        </span>
      )}
      {!props.offered && (
        <Badge variant='destructive'>{t('No longer sold per video')}</Badge>
      )}
      {props.offered?.unavailable && (
        <Badge variant='secondary'>{t('Temporarily unavailable')}</Badge>
      )}
    </div>
  )
}

/** One table row per resolution of a pool model. */
function PoolRows(props: {
  row: PoolRowDraft
  sales: CardSale[]
  offered: PerVideoModel | undefined
  onChange: (row: PoolRowDraft) => void
  onRemove: () => void
}) {
  const { t } = useTranslation()
  const { row } = props
  const entries =
    row.resolutions.length > 0
      ? row.resolutions
      : [{ resolution: '', cards: row.cards }]
  const setCards = (resolution: string, cards: number) =>
    props.onChange(
      resolution === ''
        ? { ...row, cards }
        : {
            ...row,
            resolutions: row.resolutions.map((entry) =>
              entry.resolution === resolution ? { ...entry, cards } : entry
            ),
          }
    )
  return entries.map((entry, index) => {
    const cost = supplyCost(props.offered, entry.resolution)
    const margin = cardMargin(
      props.offered,
      entry.resolution,
      entry.cards,
      props.sales
    )
    return (
      // The model's cell spans several rows, so a hover tint would cut it up.
      <TableRow
        key={entry.resolution}
        className='hover:[background-color:transparent] has-aria-expanded:[background-color:transparent]'
      >
        {index === 0 && (
          <TableCell rowSpan={entries.length} className='py-3 align-top'>
            <ModelName model={row.model} offered={props.offered} />
          </TableCell>
        )}
        <TableCell>{entry.resolution || t('Each video')}</TableCell>
        <TableCell className='text-end'>
          {cost
            ? rangeText(
                `¥${cost.low_cny.toFixed(2)}`,
                `¥${cost.high_cny.toFixed(2)}`
              )
            : t('Unknown')}
        </TableCell>
        <TableCell className='ps-8'>
          <CardCountSelect
            label={`${row.model} ${entry.resolution || t('Each video')}`}
            value={entry.cards}
            onChange={(cards) => setCards(entry.resolution, cards)}
          />
        </TableCell>
        <TableCell
          className={cn('text-end', margin?.tooLow && 'text-destructive')}
        >
          {margin ? rangeText(`${margin.low}%`, `${margin.high}%`) : '-'}
        </TableCell>
        {index === 0 && (
          <TableCell
            rowSpan={entries.length}
            className='py-3 text-end align-top'
          >
            <Button
              type='button'
              variant='ghost'
              size='icon'
              aria-label={t('Remove {{name}}', { name: row.model })}
              onClick={props.onRemove}
            >
              <Trash2 aria-hidden />
            </Button>
          </TableCell>
        )}
      </TableRow>
    )
  })
}

/**
 * The models cards pay for. Models are picked from those on sale per video,
 * and each comes with the resolutions it offers, so nothing is typed.
 */
export function VideoCardPoolEditor(props: {
  rows: PoolRowDraft[]
  models: PerVideoModel[]
  /** What cards are sold for, to show what each video keeps. */
  sales: CardSale[]
  onChange: (rows: PoolRowDraft[]) => void
}) {
  const { t } = useTranslation()
  const left = props.models.filter(
    (model) => !props.rows.some((row) => row.model === model.model)
  )
  let placeholder = t('Add a model')
  if (props.models.length === 0) {
    placeholder = t('No model is sold per video right now')
  } else if (left.length === 0) {
    placeholder = t('Every per-video model is in the pool')
  }
  const add = (name: string | null) => {
    const model = left.find((candidate) => candidate.model === name)
    if (model) props.onChange([...props.rows, poolRowForModel(model)])
  }

  return (
    <>
      {props.rows.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('Model')}</TableHead>
              <TableHead>{t('Resolution')}</TableHead>
              <TableHead className='text-end'>{t('Supply cost')}</TableHead>
              <TableHead className='ps-8'>{t('Cards per video')}</TableHead>
              <TableHead className='text-end'>{t('Margin range')}</TableHead>
              <TableHead>
                <span className='sr-only'>{t('Actions')}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {props.rows.map((row, index) => (
              <PoolRows
                key={row.model}
                row={row}
                sales={props.sales}
                offered={props.models.find(
                  (model) => model.model === row.model
                )}
                onChange={(next) =>
                  props.onChange(
                    props.rows.map((other, at) => (at === index ? next : other))
                  )
                }
                onRemove={() =>
                  props.onChange(props.rows.filter((_, at) => at !== index))
                }
              />
            ))}
          </TableBody>
        </Table>
      )}
      <Select value={null} onValueChange={add} disabled={left.length === 0}>
        <SelectTrigger className='w-full sm:w-80' aria-label={t('Add a model')}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false} align='start'>
          <SelectGroup>
            {left.map((model) => (
              <SelectItem key={model.model} value={model.model}>
                <span>{model.display_name || model.model}</span>
                <span className='text-muted-foreground text-xs'>
                  {model.resolutions.join(' / ')}
                </span>
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </>
  )
}
