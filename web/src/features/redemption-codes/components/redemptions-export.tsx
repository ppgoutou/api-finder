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
import { useMutation } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { Download, Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { downloadCsv } from '@/features/usage-logs/lib/export'
import dayjs from '@/lib/dayjs'
import { handleServerError } from '@/lib/handle-server-error'
import { createServerError } from '@/lib/server-error-message'

import { searchRedemptions } from '../api'
import { redemptionCsvHeader, redemptionCsvRow } from '../lib'
import type { Redemption } from '../types'

const route = getRouteApi('/_authenticated/redemption-codes/')
const PAGE_SIZE = 100

/** Downloads every code the current search and status match. */
export function RedemptionsExport() {
  const { t } = useTranslation()
  const search = route.useSearch()
  const exporting = useMutation({
    mutationFn: async () => {
      const codes = new Map<number, Redemption>()
      for (let page = 1; ; page++) {
        const result = await searchRedemptions({
          keyword: search.filter ?? '',
          status: search.status?.[0] ?? '',
          p: page,
          page_size: PAGE_SIZE,
        })
        if (!result.success || !result.data) throw createServerError(result)
        for (const code of result.data.items) codes.set(code.id, code)
        if (page * PAGE_SIZE >= result.data.total) break
      }
      return [...codes.values()]
    },
    onSuccess: (codes) => {
      downloadCsv(`redemption-codes-${dayjs().format('YYYYMMDD-HHmmss')}.csv`, [
        redemptionCsvHeader(t),
        ...codes.map((code) => redemptionCsvRow(code, t)),
      ])
      toast.success(t('Codes exported: {{total}}', { total: codes.length }))
    },
    onError: (error) =>
      handleServerError(error, t('Failed to export the redemption codes')),
  })

  return (
    <Button
      variant='outline'
      disabled={exporting.isPending}
      aria-busy={exporting.isPending}
      onClick={() => exporting.mutate()}
    >
      {exporting.isPending ? (
        <Loader2 className='animate-spin' />
      ) : (
        <Download />
      )}
      {t('Export')}
    </Button>
  )
}
