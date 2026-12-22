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

import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useElapsedText } from '@/features/dashboard/hooks/use-elapsed-text'
import { useModelDisplayName } from '@/features/pricing/hooks'
import { useMediaQuery } from '@/hooks'
import dayjs from '@/lib/dayjs'

import {
  CALL_STATUS_LABELS,
  CALL_STATUS_VARIANTS,
  callCost,
  callFailure,
  callSeconds,
  callSource,
  callSpec,
  callStatus,
  callTime,
} from '../lib/call'
import type { CallRecord } from '../types'
import { CallDownload } from './call-download'

interface CallListProps {
  records: readonly CallRecord[]
  now: number
  onOpen: (record: CallRecord) => void
}

function CallStatusBadge(props: { record: CallRecord }) {
  const { t } = useTranslation()
  const status = callStatus(props.record)
  return (
    <StatusBadge
      type='text'
      label={t(CALL_STATUS_LABELS[status])}
      variant={CALL_STATUS_VARIANTS[status]}
      copyable={false}
    />
  )
}

export function CallList(props: CallListProps) {
  const { t } = useTranslation()
  const isMobile = useMediaQuery('(max-width: 640px)')
  const displayName = useModelDisplayName()
  const elapsedText = useElapsedText()

  const rows = props.records.map((record) => {
    const status = callStatus(record)
    const seconds = callSeconds(record, props.now)
    const time = dayjs(callTime(record) * 1000)
    let note = callFailure(record, t)
    if (status !== 'failed' && seconds !== null) {
      note = t(status === 'running' ? 'Waited {{time}}' : 'Took {{time}}', {
        time: elapsedText(seconds),
      })
    }
    return {
      record,
      name: record.model_name ? displayName(record.model_name) : '-',
      time: time.isSame(dayjs(props.now * 1000), 'day')
        ? t('Today {{time}}', { time: time.format('HH:mm') })
        : time.format('MM-DD HH:mm'),
      note,
    }
  })

  if (isMobile) {
    return (
      <ul className='space-y-2.5'>
        {rows.map((row) => (
          <li key={row.record.request_id}>
            <Button
              type='button'
              variant='plain'
              className='bg-card rounded-card border-border block h-auto w-full px-4 py-3 text-left font-normal whitespace-normal'
              onClick={() => props.onOpen(row.record)}
            >
              <span className='flex items-start justify-between gap-2'>
                <span className='min-w-0 font-medium break-words'>
                  {row.name}
                </span>
                <CallStatusBadge record={row.record} />
              </span>
              <span className='text-muted-foreground block'>
                {callSpec(row.record, t)}
              </span>
              <span className='mt-1.5 flex justify-between gap-3'>
                <span className='text-muted-foreground min-w-0 truncate'>
                  {[row.time, row.note].filter(Boolean).join(' · ')}
                </span>
                <span className='shrink-0'>{callCost(row.record, t)}</span>
              </span>
            </Button>
          </li>
        ))}
      </ul>
    )
  }

  return (
    <div className='bg-card rounded-card border px-2 py-1'>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t('Time')}</TableHead>
            <TableHead>{t('Model')}</TableHead>
            <TableHead>{t('Status')}</TableHead>
            <TableHead>{t('Source')}</TableHead>
            <TableHead className='text-right'>{t('Cost')}</TableHead>
            <TableHead className='text-right'>{t('Actions')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.record.request_id}>
              <TableCell className='text-muted-foreground'>
                {row.time}
              </TableCell>
              <TableCell className='max-w-56'>
                <p className='truncate font-medium' title={row.name}>
                  {row.name}
                </p>
                <p
                  data-table-text='secondary'
                  className='text-muted-foreground truncate'
                >
                  {callSpec(row.record, t)}
                </p>
              </TableCell>
              <TableCell className='max-w-64'>
                <CallStatusBadge record={row.record} />
                <p
                  data-table-text='secondary'
                  title={row.note}
                  className='text-muted-foreground mt-0.5 truncate'
                >
                  {row.note}
                </p>
              </TableCell>
              <TableCell className='max-w-40 truncate'>
                {callSource(row.record, t)}
              </TableCell>
              <TableCell className='text-right tabular-nums'>
                {callCost(row.record, t)}
              </TableCell>
              <TableCell>
                <span className='flex justify-end gap-3'>
                  <CallDownload record={row.record} now={props.now} />
                  <Button
                    type='button'
                    variant='link'
                    size='inline'
                    onClick={() => props.onOpen(row.record)}
                  >
                    {t('Details')}
                  </Button>
                </span>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
