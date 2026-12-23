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
import { LOG_TYPE_ENUM, TASK_STATUS } from '@/features/usage-logs/constants'
import {
  parseLogOther,
  renderLogContent,
} from '@/features/usage-logs/lib/format'
import { formatWorkCost } from '@/features/video-studio/lib/work-cost'
import { translateServerText } from '@/lib/server-error-message'

import type { CallKind, CallRecord, CallStatus } from '../types'

type Translate = (key: string, options?: Record<string, unknown>) => string

export const CALL_KIND_LABELS: Record<CallKind, string> = {
  video: 'Video',
  image: 'Image',
  chat: 'Chat',
}

export const CALL_STATUS_LABELS: Record<CallStatus, string> = {
  running: 'Generating',
  success: 'Success',
  failed: 'Failed',
}

export const CALL_STATUS_VARIANTS = {
  running: 'blue',
  success: 'green',
  failed: 'red',
} as const

export function callStatus(record: CallRecord): CallStatus {
  if (record.type === LOG_TYPE_ENUM.ERROR) return 'failed'
  if (!record.task || record.task.status === TASK_STATUS.SUCCESS) {
    return 'success'
  }
  return record.task.status === TASK_STATUS.FAILURE ? 'failed' : 'running'
}

/** When the request was sent, in Unix seconds. */
export function callTime(record: CallRecord): number {
  return record.task?.submit_time || record.created_at
}

/** How long a finished call took, or how long a running one has been going. */
export function callSeconds(record: CallRecord, now: number): number | null {
  const { task } = record
  if (!task) return record.use_time > 0 ? record.use_time : null
  if (callStatus(record) === 'running') return now - task.submit_time
  return task.finish_time ? task.finish_time - task.submit_time : null
}

/** What was asked for, such as "Video, 720p, 5s". */
export function callSpec(record: CallRecord, t: Translate): string {
  const other = parseLogOther(record.other)
  const facts = other?.usage_facts ?? {}
  const parts = [t(CALL_KIND_LABELS[record.kind])]
  const resolution = facts.resolution
  if (typeof resolution === 'string' && resolution) parts.push(resolution)
  const seconds = Number(facts.seconds)
  if (record.kind === 'video' && seconds > 0) {
    parts.push(t('{{seconds}}s', { seconds }))
  }
  if (record.kind === 'image' && other?.image_count) {
    parts.push(t('{{count}} images', { count: other.image_count }))
  }
  const tokens = record.prompt_tokens + record.completion_tokens
  if (record.kind === 'chat' && tokens > 0) {
    parts.push(t('{{tokens}} tokens', { tokens: tokens.toLocaleString() }))
  }
  return parts.join(' · ')
}

/** Why a call failed and what to do, in the viewer's language. */
export function callFailure(record: CallRecord, t: Translate): string {
  if (callStatus(record) !== 'failed') return ''
  if (record.task?.fail_reason) {
    return translateServerText(
      t,
      record.task.fail_reason,
      record.task.fail_reason_params
    )
  }
  return (
    renderLogContent(parseLogOther(record.other), t) ??
    translateServerText(t, record.content)
  )
}

/** What the call cost in the end; a refused request was never charged. */
export function callCost(record: CallRecord, t: Translate): string {
  const failed = callStatus(record) === 'failed'
  if (record.task?.video_cards) {
    return failed
      ? t('Cards returned')
      : t('{{count}} video cards', { count: record.task.video_cards })
  }
  if (failed) {
    if (record.task?.refunded_quota) return t('Refunded')
    if (!record.task?.quota) return t('Not charged')
  }
  return formatWorkCost(record.task?.quota ?? record.quota)
}

/** The API key used, or the site's own pages when there was none. */
export function callSource(record: CallRecord, t: Translate): string {
  if (record.token_id !== 0) return record.token_name
  return t('AI Studio')
}
