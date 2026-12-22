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
import { Search, SlidersHorizontal } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useModelDisplayName } from '@/features/pricing/hooks'
import { CompactDateTimeRangePicker } from '@/features/usage-logs/components/compact-date-time-range-picker'
import { useMediaQuery } from '@/hooks'

import { callTimeRange } from '../api'
import { CALL_KIND_LABELS } from '../lib/call'
import {
  CALL_KINDS,
  type CallKind,
  type CallSearch,
  type CallSummary,
} from '../types'

const ALL = 'all'
const STUDIO = 'studio'
const TOKEN_PREFIX = 'token:'

interface CallFiltersProps {
  search: CallSearch
  summary: CallSummary | undefined
  onChange: (change: Partial<CallSearch>) => void
}

function FilterSelect(props: {
  label: string
  value: string
  items: { value: string; label: string }[]
  onChange: (value: string) => void
}) {
  return (
    <Select
      items={props.items}
      value={props.value}
      onValueChange={(value) => props.onChange(value ?? ALL)}
    >
      <SelectTrigger
        aria-label={props.label}
        className='w-full sm:w-auto sm:max-w-44'
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} className='w-auto'>
        <SelectGroup>
          {props.items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}

export function CallFilters(props: CallFiltersProps) {
  const { t } = useTranslation()
  const displayName = useModelDisplayName()
  const isMobile = useMediaQuery('(max-width: 640px)')
  const { search, onChange } = props
  const [id, setId] = useState(search.id ?? '')
  const active = [
    search.kind,
    search.model,
    search.token ?? search.studio,
    search.id,
    search.startTime,
  ].filter(Boolean).length
  const [open, setOpen] = useState(false)
  const range = callTimeRange(search)

  useEffect(() => setId(search.id ?? ''), [search.id])

  // A filter from a link stays selectable when the period has no such call.
  const models = new Set(props.summary?.models)
  if (search.model) models.add(search.model)
  const tokens = new Set(props.summary?.tokens)
  if (search.token) tokens.add(search.token)
  let source = ALL
  if (search.studio) source = STUDIO
  else if (search.token) source = TOKEN_PREFIX + search.token

  const filters = (
    <>
      <form
        role='search'
        className='sm:min-w-52 sm:flex-1'
        onSubmit={(event) => {
          event.preventDefault()
          onChange({ id: id.trim() || undefined })
        }}
      >
        <InputGroup>
          <InputGroupAddon>
            <Search aria-hidden='true' />
          </InputGroupAddon>
          <InputGroupInput
            type='search'
            autoComplete='off'
            aria-label={t('Search by task ID or request ID')}
            placeholder={t('Search by task ID or request ID')}
            value={id}
            onChange={(event) => {
              setId(event.target.value)
              // Clearing the box shows the whole list again.
              if (!event.target.value && search.id) onChange({ id: undefined })
            }}
          />
        </InputGroup>
      </form>
      <div className='sm:w-88'>
        <CompactDateTimeRangePicker
          start={range.start}
          end={range.end}
          onChange={({ start, end }) =>
            onChange({ startTime: start?.getTime(), endTime: end?.getTime() })
          }
        />
      </div>
      <FilterSelect
        label={t('Type')}
        value={search.kind ?? ALL}
        items={[
          { value: ALL, label: t('All types') },
          ...CALL_KINDS.map((kind) => ({
            value: kind,
            label: t(CALL_KIND_LABELS[kind]),
          })),
        ]}
        onChange={(value) =>
          onChange({ kind: value === ALL ? undefined : (value as CallKind) })
        }
      />
      <FilterSelect
        label={t('Model')}
        value={search.model ?? ALL}
        items={[
          { value: ALL, label: t('All models') },
          ...[...models].map((model) => ({
            value: model,
            label: displayName(model),
          })),
        ]}
        onChange={(value) =>
          onChange({ model: value === ALL ? undefined : value })
        }
      />
      <FilterSelect
        label={t('Source')}
        value={source}
        items={[
          { value: ALL, label: t('All sources') },
          ...(props.summary?.studio || search.studio
            ? [{ value: STUDIO, label: t('AI Studio') }]
            : []),
          ...[...tokens].map((token) => ({
            value: TOKEN_PREFIX + token,
            label: token,
          })),
        ]}
        onChange={(value) =>
          onChange({
            studio: value === STUDIO ? true : undefined,
            token: value.startsWith(TOKEN_PREFIX)
              ? value.slice(TOKEN_PREFIX.length)
              : undefined,
          })
        }
      />
    </>
  )

  if (!isMobile) {
    return <div className='flex flex-wrap items-center gap-2'>{filters}</div>
  }
  return (
    <div className='space-y-2'>
      <Button
        type='button'
        variant='outline'
        className='w-full'
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <SlidersHorizontal />
        {active > 0 ? `${t('Filter')} (${active})` : t('Filter')}
      </Button>
      {open && <div className='grid gap-2'>{filters}</div>}
    </div>
  )
}
