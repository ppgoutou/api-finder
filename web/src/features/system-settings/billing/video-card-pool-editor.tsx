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
import type { PerVideoModel } from '@/features/video-cards/api'
import { cn } from '@/lib/utils'

import {
  type CardMargin,
  cardMargin,
  MAX_CARDS_PER_VIDEO,
  poolRowForModel,
  type PoolRowDraft,
} from './video-card-settings'

const CARD_COUNTS = Array.from(
  { length: MAX_CARDS_PER_VIDEO + 1 },
  (_, cards) => cards
)

/** What the video costs and keeps at this number of cards. */
function MarginNote(props: { margin: CardMargin }) {
  const { t } = useTranslation()
  const { costCny, percent, tooLow } = props.margin
  const cost = `¥${costCny.toFixed(2)}`
  return (
    <span
      className={cn(
        'text-muted-foreground text-xs tabular-nums',
        tooLow && 'text-destructive font-medium'
      )}
    >
      {percent === null
        ? t('cost {{cost}}', { cost })
        : t('cost {{cost}} · margin {{percent}}%', {
            cost,
            percent: percent.toFixed(0),
          })}
    </span>
  )
}

/** How many cards a video takes, or that it is not offered for cards. */
function CardCountSelect(props: {
  /** What is being priced: a resolution, or every video of the model. */
  label: string
  model: string
  value: number
  margin: CardMargin | null
  onChange: (cards: number) => void
}) {
  const { t } = useTranslation()
  const items = CARD_COUNTS.map((cards) => ({
    value: String(cards),
    label:
      cards === 0 ? t('Not offered') : t('{{count}} cards', { count: cards }),
  }))
  return (
    <div className='flex items-center gap-2'>
      <span className='text-muted-foreground text-sm tabular-nums'>
        {props.label}
      </span>
      <Select
        items={items}
        value={String(props.value)}
        onValueChange={(value) => props.onChange(Number(value))}
      >
        <SelectTrigger
          className='min-w-24'
          aria-label={`${props.model} ${props.label}`}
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
      {props.margin && <MarginNote margin={props.margin} />}
    </div>
  )
}

function PoolRow(props: {
  row: PoolRowDraft
  cardPrice: number | null
  offered: PerVideoModel | undefined
  onChange: (row: PoolRowDraft) => void
  onRemove: () => void
}) {
  const { t } = useTranslation()
  const { row, offered } = props
  return (
    <li className='rounded-control flex items-start gap-3 border p-3'>
      <div className='flex min-w-0 flex-1 flex-col gap-2.5'>
        <div className='flex flex-wrap items-center gap-2'>
          <span className='font-medium break-all'>
            {offered?.display_name || row.model}
          </span>
          {offered?.display_name && offered.display_name !== row.model && (
            <span className='text-muted-foreground text-xs break-all'>
              {row.model}
            </span>
          )}
          {!offered && (
            <Badge variant='destructive'>{t('No longer sold per video')}</Badge>
          )}
          {offered?.unavailable && (
            <Badge variant='secondary'>{t('Temporarily unavailable')}</Badge>
          )}
        </div>
        <div className='flex flex-wrap gap-x-5 gap-y-2'>
          {row.resolutions.length === 0 ? (
            <CardCountSelect
              label={t('Each video')}
              model={row.model}
              value={row.cards}
              margin={cardMargin(offered, '', row.cards, props.cardPrice)}
              onChange={(cards) => props.onChange({ ...row, cards })}
            />
          ) : (
            row.resolutions.map((entry) => (
              <CardCountSelect
                key={entry.resolution}
                label={entry.resolution}
                model={row.model}
                value={entry.cards}
                margin={cardMargin(
                  offered,
                  entry.resolution,
                  entry.cards,
                  props.cardPrice
                )}
                onChange={(cards) =>
                  props.onChange({
                    ...row,
                    resolutions: row.resolutions.map((other) =>
                      other.resolution === entry.resolution
                        ? { ...other, cards }
                        : other
                    ),
                  })
                }
              />
            ))
          )}
        </div>
      </div>
      <Button
        type='button'
        variant='ghost'
        size='icon'
        aria-label={t('Remove {{name}}', { name: row.model })}
        onClick={props.onRemove}
      >
        <Trash2 aria-hidden />
      </Button>
    </li>
  )
}

/**
 * The models cards pay for. Models are picked from those on sale per video,
 * and each comes with the resolutions it offers, so nothing is typed.
 */
export function VideoCardPoolEditor(props: {
  rows: PoolRowDraft[]
  models: PerVideoModel[]
  /** What one card sells for in yuan, to show what each video keeps. */
  cardPrice?: number | null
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
        <ul className='flex flex-col gap-2'>
          {props.rows.map((row, index) => (
            <PoolRow
              key={row.model}
              row={row}
              cardPrice={props.cardPrice ?? null}
              offered={props.models.find((model) => model.model === row.model)}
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
        </ul>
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
