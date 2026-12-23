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
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { useElapsedText } from '@/features/dashboard/hooks/use-elapsed-text'
import { SUPPORT_TELEGRAM } from '@/features/home/lib/video-home'
import { useModelDisplayName } from '@/features/pricing/hooks'
import { TaskArtifacts } from '@/features/usage-logs/components/task-artifacts'
import { TASK_STATUS } from '@/features/usage-logs/constants'
import { taskRetention } from '@/features/video-studio/lib/work-retention'
import { formatTimestampToDate } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  CALL_STATUS_LABELS,
  callCost,
  callFailure,
  callSeconds,
  callSource,
  callSpec,
  callStatus,
  callTime,
} from '../lib/call'
import type { CallRecord } from '../types'

function DetailLine(props: {
  label: string
  mono?: boolean
  children: ReactNode
}) {
  return (
    <div className='flex justify-between gap-4 border-t py-2.5'>
      <dt className='text-muted-foreground shrink-0'>{props.label}</dt>
      <dd
        className={cn(
          'min-w-0 text-right [overflow-wrap:anywhere]',
          props.mono && 'font-mono text-xs leading-5'
        )}
      >
        {props.children}
      </dd>
    </div>
  )
}

function CallDetailsBody(props: { record: CallRecord; now: number }) {
  const { t } = useTranslation()
  const elapsedText = useElapsedText()
  const { record } = props
  const { task } = record
  const status = callStatus(record)
  const failure = callFailure(record, t)
  const seconds = callSeconds(record, props.now)
  const hasFile =
    task?.status === TASK_STATUS.SUCCESS &&
    !task.result_discarded &&
    taskRetention(task, props.now)?.state !== 'expired'
  const supportId = task?.task_id ?? record.request_id
  let notChargedNote = t('This call was not charged.')
  if (task?.video_cards_refunded) {
    notChargedNote = t('The video cards are back in your account.')
  } else if (task?.refunded_quota) {
    notChargedNote = t('The full cost is back in your balance.')
  }

  return (
    <div className='min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-6'>
      {status === 'failed' && (
        <section className='bg-destructive/8 rounded-lg p-4'>
          <h3 className='text-destructive font-medium'>{t('Why it failed')}</h3>
          <p className='mt-1 [overflow-wrap:anywhere]'>{failure}</p>
          {!task?.quota && (
            <p className='text-muted-foreground mt-2'>{notChargedNote}</p>
          )}
        </section>
      )}
      {hasFile && <TaskArtifacts taskId={task.task_id} enabled />}
      <dl>
        <DetailLine label={t('Status')}>
          {t(CALL_STATUS_LABELS[status])}
        </DetailLine>
        <DetailLine label={t('Submit Time')}>
          {formatTimestampToDate(callTime(record))}
        </DetailLine>
        {seconds !== null && (
          <DetailLine label={t('Duration')}>{elapsedText(seconds)}</DetailLine>
        )}
        <DetailLine label={t('Source')}>{callSource(record, t)}</DetailLine>
        <DetailLine label={t('Cost')}>{callCost(record, t)}</DetailLine>
        {record.kind === 'chat' && status === 'success' && (
          <>
            <DetailLine label={t('Input Tokens')}>
              {record.prompt_tokens.toLocaleString()}
            </DetailLine>
            <DetailLine label={t('Output Tokens')}>
              {record.completion_tokens.toLocaleString()}
            </DetailLine>
          </>
        )}
        <DetailLine label={t('Model Name')} mono>
          {record.model_name || '-'}
        </DetailLine>
        {task && (
          <DetailLine label={t('Task ID')} mono>
            {task.task_id}
          </DetailLine>
        )}
        <DetailLine label={t('Request ID')} mono>
          {record.request_id}
        </DetailLine>
        {record.ip && (
          <DetailLine label={t('IP')} mono>
            {record.ip}
          </DetailLine>
        )}
      </dl>
      <div className='flex flex-wrap gap-2'>
        <CopyButton
          value={supportId}
          variant='outline'
          size='default'
          aria-label={task ? t('Copy task ID') : t('Copy request ID')}
        >
          {task ? t('Copy task ID') : t('Copy request ID')}
        </CopyButton>
        <Button
          variant='outline'
          nativeButton={false}
          render={
            <a
              href={`https://t.me/${SUPPORT_TELEGRAM}`}
              target='_blank'
              rel='noopener noreferrer'
            />
          }
        >
          {t('Contact support')}
        </Button>
      </div>
    </div>
  )
}

interface CallDetailsProps {
  record: CallRecord | null
  now: number
  onClose: () => void
}

export function CallDetails(props: CallDetailsProps) {
  const { t } = useTranslation()
  const displayName = useModelDisplayName()
  const { record } = props

  return (
    <Sheet
      open={record !== null}
      onOpenChange={(open) => {
        if (!open) props.onClose()
      }}
    >
      <SheetContent className='w-full sm:max-w-md'>
        {record && (
          <>
            <SheetHeader>
              <SheetTitle>{displayName(record.model_name)}</SheetTitle>
              <SheetDescription>{callSpec(record, t)}</SheetDescription>
            </SheetHeader>
            <CallDetailsBody record={record} now={props.now} />
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
