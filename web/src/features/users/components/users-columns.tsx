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
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { toIntlLocale } from '@/i18n/languages'
import { getCurrencyDisplay } from '@/lib/currency'
import { formatNumber } from '@/lib/format'
import { useSystemConfigStore } from '@/stores/system-config-store'

import type { User } from '../types'
import { DataTableRowActions } from './data-table-row-actions'
import { UserQuotaCell } from './user-quota-cell'
import {
  LoginCell,
  RegisterIpCell,
  RiskCell,
  SourceCell,
  UserCell,
} from './users-cells'

export function useUsersColumns(): ColumnDef<User>[] {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const currencyConfig = useSystemConfigStore((state) => state.config.currency)
  const { meta: currency } = getCurrencyDisplay()
  const quotaUnit = currency.kind === 'tokens' ? t('Tokens') : currency.symbol
  return useMemo<ColumnDef<User>[]>(
    () => [
      {
        accessorKey: 'username',
        header: t('User'),
        cell: ({ row }) => <UserCell user={row.original} />,
        enableSorting: false,
        enableHiding: false,
        size: 300,
        meta: { mobileTitle: true },
      },
      // Filter-only columns, hidden by the table.
      { accessorKey: 'status', header: t('Status'), enableSorting: false },
      { accessorKey: 'role', header: t('Role'), enableSorting: false },
      { accessorKey: 'group', header: t('User Group'), enableSorting: false },
      {
        id: 'quota',
        accessorKey: 'quota',
        header: `${t('Available Balance')} (${quotaUnit})`,
        cell: ({ row }) => (
          <UserQuotaCell
            remaining={row.original.quota}
            used={row.original.used_quota}
          />
        ),
        size: 170,
        minSize: 150,
        meta: { mobileOrder: 10 },
      },
      {
        accessorKey: 'request_count',
        header: t('Calls'),
        cell: ({ row }) => (
          <span className='text-sm tabular-nums'>
            {formatNumber(row.original.request_count, locale)}
          </span>
        ),
        size: 110,
        meta: { mobileOrder: 20 },
      },
      {
        id: 'source',
        header: t('Source'),
        cell: ({ row }) => <SourceCell user={row.original} locale={locale} />,
        size: 190,
        enableSorting: false,
        meta: { mobileOrder: 30 },
      },
      {
        id: 'register_ip',
        header: t('Sign-up IP'),
        cell: ({ row }) => <RegisterIpCell user={row.original} />,
        size: 170,
        enableSorting: false,
        meta: { mobileOrder: 32 },
      },
      {
        id: 'risk',
        header: t('Risk'),
        cell: ({ row }) => <RiskCell user={row.original} />,
        size: 90,
        enableSorting: false,
        meta: { mobileOrder: 34 },
      },
      {
        accessorKey: 'last_login_at',
        header: t('Last login'),
        cell: ({ row }) => <LoginCell user={row.original} />,
        size: 170,
        meta: { mobileOrder: 40 },
      },
      {
        id: 'actions',
        header: () => t('Actions'),
        cell: ({ row }) => <DataTableRowActions row={row} />,
        size: 170,
        meta: { pinned: 'right' as const },
      },
    ],
    // The balance cell reads the currency configuration from the store.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, locale, quotaUnit, currencyConfig]
  )
}
