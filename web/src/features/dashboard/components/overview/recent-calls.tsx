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
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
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
import { useModelDisplayName } from '@/features/pricing/hooks'
import { FailReasonDialog } from '@/features/usage-logs/components/dialogs/fail-reason-dialog'
import { TASK_STATUS } from '@/features/usage-logs/constants'
import type { TaskLog } from '@/features/usage-logs/types'
import { useUnixNow } from '@/features/video-studio/hooks/use-expiring-works'
import { useWorkArtifacts } from '@/features/video-studio/hooks/use-work-artifacts'
import {
  formatWorkCost,
  workCostLabel,
} from '@/features/video-studio/lib/work-cost'
import {
  isFinishedTask,
  isImageTask,
  taskRetention,
} from '@/features/video-studio/lib/work-retention'
import { useSegmentedDownload } from '@/hooks/use-segmented-download'
import dayjs from '@/lib/dayjs'
import { translateServerText } from '@/lib/server-error-message'

import { useElapsedText } from '../../hooks/use-elapsed-text'

const RECENT_CALLS_LIMIT = 5

function callTime(timestamp: number, now: number): string {
  const time = dayjs(timestamp * 1000)
  return time.isSame(dayjs(now * 1000), 'day')
    ? time.format('HH:mm')
    : time.format('MM-DD HH:mm')
}

function ResultLink(props: { url: string; filename: string }) {
  const { t } = useTranslation()
  const download = useSegmentedDownload(props.url, props.filename)

  return (
    <Button
      variant='link'
      size='inline'
      className='tabular-nums'
      nativeButton={false}
      render={<a href={props.url} download={props.filename} />}
      onClick={download.onClick}
      aria-busy={download.percent !== null}
    >
      {download.percent === null ? t('Download') : `${download.percent}%`}
    </Button>
  )
}

function CallResult(props: { task: TaskLog }) {
  const { task } = props
  const artifacts = useWorkArtifacts(task.task_id)
  const url =
    artifacts.data?.artifacts.find((artifact) => artifact.content_url)
      ?.content_url ?? artifacts.data?.legacyContentUrl

  if (!url) return null
  return (
    <ResultLink
      url={url}
      // An image is named by its own type once it is read.
      filename={isImageTask(task) ? task.task_id : `${task.task_id}.mp4`}
    />
  )
}

function CallAction(props: { task: TaskLog; now: number; reason: string }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const { task } = props

  if (task.status === TASK_STATUS.FAILURE && props.reason) {
    return (
      <>
        <Button variant='link' size='inline' onClick={() => setOpen(true)}>
          {t('How to fix')}
        </Button>
        <FailReasonDialog
          failReason={props.reason}
          open={open}
          onOpenChange={setOpen}
        />
      </>
    )
  }
  if (task.status !== TASK_STATUS.SUCCESS || task.result_discarded) return null
  if (taskRetention(task, props.now)?.state === 'expired') {
    return <span className='text-muted-foreground'>{t('Expired')}</span>
  }
  return <CallResult task={task} />
}

function CallRow(props: { task: TaskLog; now: number }) {
  const { t } = useTranslation()
  const displayName = useModelDisplayName()
  const elapsedText = useElapsedText()
  const { task } = props
  const model = task.properties?.origin_model_name ?? ''
  const name = model ? displayName(model) : task.task_id
  const reason = task.fail_reason
    ? translateServerText(t, task.fail_reason, task.fail_reason_params)
    : ''

  let status = t('Queued')
  let variant: 'yellow' | 'blue' | 'green' | 'red' = 'yellow'
  let note = t('Waited {{time}}', {
    time: elapsedText(props.now - task.submit_time),
  })
  if (task.status === TASK_STATUS.IN_PROGRESS) {
    status = t('Generating')
    variant = 'blue'
  }
  if (task.status === TASK_STATUS.SUCCESS) {
    status = t('Success')
    variant = 'green'
    note = task.finish_time
      ? t('Took {{time}}', {
          time: elapsedText(task.finish_time - task.submit_time),
        })
      : ''
  }
  if (task.status === TASK_STATUS.FAILURE) {
    status = t('Failed')
    variant = 'red'
    note = reason
  }

  const time = callTime(task.submit_time, props.now)
  let cost = workCostLabel(task, t) || formatWorkCost(0)
  if (task.status === TASK_STATUS.FAILURE) {
    if (task.video_cards_refunded) cost = t('Cards returned')
    else if (task.refunded_quota) cost = t('Refunded')
  }

  return (
    <TableRow>
      <TableCell className='text-muted-foreground hidden sm:table-cell'>
        {time}
      </TableCell>
      <TableCell className='max-w-28 sm:max-w-44'>
        <p className='truncate'>{name}</p>
        {model && model !== name && (
          <p
            data-table-text='secondary'
            className='text-muted-foreground hidden truncate sm:block'
          >
            {model}
          </p>
        )}
        <p
          data-table-text='secondary'
          className='text-muted-foreground whitespace-normal sm:hidden'
        >
          {time} · {cost}
        </p>
      </TableCell>
      <TableCell className='max-w-28 sm:max-w-64'>
        <StatusBadge
          type='text'
          label={status}
          variant={variant}
          copyable={false}
        />
        <p
          data-table-text='secondary'
          title={note}
          className='text-muted-foreground truncate'
        >
          {note}
        </p>
      </TableCell>
      <TableCell className='hidden text-right sm:table-cell'>{cost}</TableCell>
      <TableCell>
        <CallAction task={task} now={props.now} reason={reason} />
      </TableCell>
    </TableRow>
  )
}

/** The latest tasks with how they went, what they cost and what to do next. */
export function RecentCalls(props: { tasks: readonly TaskLog[] }) {
  const { t } = useTranslation()
  const shown = props.tasks.slice(0, RECENT_CALLS_LIMIT)
  const running = shown.some((task) => !isFinishedTask(task))
  const now = useUnixNow(running ? 1000 : undefined)

  return (
    <section
      aria-labelledby='overview-calls'
      className='bg-card rounded-card min-w-0 border p-4 sm:p-5'
    >
      <div className='mb-2 flex items-center justify-between gap-3'>
        <h2 id='overview-calls' className='text-card-title'>
          {t('Recent calls')}
        </h2>
        <Link
          to='/usage-logs/calls'
          className='text-primary text-sm font-medium hover:underline'
        >
          {t('View all')}
        </Link>
      </div>
      {shown.length === 0 ? (
        <p className='text-muted-foreground py-8 text-center text-sm'>
          {t('No video or image tasks yet')}
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className='hidden sm:table-cell'>
                {t('Time')}
              </TableHead>
              <TableHead>{t('Model')}</TableHead>
              <TableHead>{t('Status')}</TableHead>
              <TableHead className='hidden text-right sm:table-cell'>
                {t('Cost')}
              </TableHead>
              <TableHead>{t('Actions')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((task) => (
              <CallRow key={task.task_id} task={task} now={now} />
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  )
}
