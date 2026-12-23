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
import { flexRender, type Row } from '@tanstack/react-table'
import { memo } from 'react'
import { useTranslation } from 'react-i18next'

import type { Channel } from '../types'

/**
 * Channel card for the card view. It lays out the table's own cells, so both
 * views show the same information and offer the same actions.
 */
function ChannelCardComponent({
  row,
  isSelected,
}: {
  row: Row<Channel>
  isSelected: boolean
}) {
  const { t } = useTranslation()
  const cells = row.getAllCells()
  const renderCell = (id: string) => {
    const cell = cells.find((item) => item.column.id === id)
    if (!cell?.column.columnDef.cell) return null
    return flexRender(cell.column.columnDef.cell, cell.getContext())
  }
  const fields = [
    { id: 'models', label: t('Models') },
    { id: 'balance', label: t('Balance') },
    { id: 'response_time', label: t('Last Tested') },
    { id: 'priority', label: t('Priority') },
  ]

  return (
    <div
      data-state={isSelected ? 'selected' : undefined}
      className='flex min-w-0 flex-col gap-3'
    >
      <div className='flex items-start justify-between gap-3'>
        <div className='flex min-w-0 flex-1 items-start gap-2'>
          {renderCell('select')}
          <div className='min-w-0 flex-1'>{renderCell('name')}</div>
        </div>
        <div className='max-w-1/2 shrink-0'>{renderCell('status')}</div>
      </div>
      <dl className='grid grid-cols-2 gap-3'>
        {fields.map((field) => (
          <div key={field.id} className='min-w-0'>
            <dt className='text-muted-foreground text-caption font-medium'>
              {field.label}
            </dt>
            <dd className='min-w-0 text-sm tabular-nums'>
              {renderCell(field.id)}
            </dd>
          </div>
        ))}
      </dl>
      <div className='flex justify-end'>{renderCell('actions')}</div>
    </div>
  )
}

/**
 * Memoized so each card only re-renders when its own react-table row reference
 * changes, instead of every card re-rendering whenever the parent table state
 * (filters, pagination, sensitive toggle, etc.) updates.
 */
export const ChannelCard = memo(ChannelCardComponent)
