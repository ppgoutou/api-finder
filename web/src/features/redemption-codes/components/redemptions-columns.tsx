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
import type { ColumnDef } from '@tanstack/react-table'
import { useTranslation } from 'react-i18next'

import { Checkbox } from '@/components/ui/checkbox'
import { useShortTime } from '@/hooks/use-short-time'
import { formatQuota } from '@/lib/format'

import type { Redemption } from '../types'
import { DataTableRowActions } from './data-table-row-actions'
import { RedemptionStatusCell } from './redemption-status-cell'

export function useRedemptionsColumns(): ColumnDef<Redemption>[] {
  const { t } = useTranslation()
  const time = useShortTime()
  return [
    {
      id: 'select',
      header: ({ table }) => (
        <Checkbox
          checked={table.getIsAllPageRowsSelected()}
          indeterminate={table.getIsSomePageRowsSelected()}
          onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
          aria-label={t('Select all')}
          className='translate-y-[2px]'
        />
      ),
      cell: ({ row }) => (
        <Checkbox
          checked={row.getIsSelected()}
          onCheckedChange={(value) => row.toggleSelected(!!value)}
          aria-label={t('Select row')}
          className='translate-y-[2px]'
        />
      ),
      enableSorting: false,
      enableHiding: false,
      size: 40,
    },
    {
      id: 'code',
      accessorKey: 'key',
      header: t('Redemption Code'),
      meta: { mobileTitle: true },
      cell: ({ row }) => {
        const { id, key, name } = row.original
        return (
          <div className='min-w-0'>
            <div className='font-mono text-sm'>
              {`${key.slice(0, 4)}••••${key.slice(-4)}`}
            </div>
            <div className='text-muted-foreground truncate text-xs font-normal'>
              {name} · ID {id}
            </div>
          </div>
        )
      },
      enableSorting: false,
      enableHiding: false,
      size: 260,
    },
    {
      accessorKey: 'quota',
      header: t('Amount'),
      cell: ({ row }) => {
        const { quota, video_cards: cards } = row.original
        if (!cards) {
          return <span className='tabular-nums'>{formatQuota(quota)}</span>
        }
        return (
          <div className='tabular-nums'>
            <div>{t('{{count}} video cards', { count: cards })}</div>
            <div className='text-muted-foreground text-xs font-normal'>
              {formatQuota(quota)}
            </div>
          </div>
        )
      },
      size: 120,
    },
    {
      accessorKey: 'status',
      header: t('Status'),
      cell: ({ row }) => <RedemptionStatusCell redemption={row.original} />,
      size: 240,
    },
    {
      accessorKey: 'created_time',
      header: t('Created At'),
      meta: { mobileHidden: true },
      cell: ({ row }) => (
        <span className='text-muted-foreground tabular-nums'>
          {time.moment(row.original.created_time)}
        </span>
      ),
      size: 140,
    },
    {
      id: 'actions',
      header: () => t('Actions'),
      cell: ({ row }) => <DataTableRowActions row={row} />,
      meta: { pinned: 'right' as const },
    },
  ]
}
