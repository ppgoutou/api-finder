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
import { Download, Loader2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { downloadCsv } from '@/features/usage-logs/lib/export'
import { useStatus } from '@/hooks/use-status'
import dayjs from '@/lib/dayjs'
import { handleServerError } from '@/lib/handle-server-error'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import { callTimeRange, exportCalls } from '../api'
import { callCsvHeader, callCsvRow } from '../lib/export'
import type { CallSearch } from '../types'

/** Downloads every call the current filters match as a CSV file. */
export function CallExport(props: { search: CallSearch }) {
  const { t } = useTranslation()
  const { status } = useStatus()
  const role = useAuthStore((state) => state.auth.user?.role ?? 0)
  const [count, setCount] = useState<number | null>(null)
  const running = useRef<AbortController | null>(null)

  useEffect(() => () => running.current?.abort(), [])

  if (role < ROLE.ADMIN && status?.log_export_enabled === false) return null

  const handleExport = async () => {
    const controller = new AbortController()
    running.current = controller
    setCount(0)
    const lines = [callCsvHeader(t)]
    try {
      const total = await exportCalls(props.search, {
        signal: controller.signal,
        onRow: (record) => {
          lines.push(callCsvRow(record, t))
          if (lines.length % 500 === 0) setCount(lines.length - 1)
        },
      })
      const { start, end } = callTimeRange(props.search)
      downloadCsv(
        `call-records-${dayjs(start).format('YYYYMMDD')}-${dayjs(end).format('YYYYMMDD')}.csv`,
        lines
      )
      toast.success(t('Exported {{count}} calls', { count: total }))
    } catch (error) {
      if (!controller.signal.aborted) {
        handleServerError(error, t('Failed to export the records'))
      }
    } finally {
      running.current = null
      setCount(null)
    }
  }

  return (
    <Button
      type='button'
      variant='outline'
      disabled={count !== null}
      aria-busy={count !== null}
      onClick={() => void handleExport()}
    >
      {count === null ? <Download /> : <Loader2 className='animate-spin' />}
      {count ? t('Exported {{count}} calls', { count }) : t('Export')}
    </Button>
  )
}
