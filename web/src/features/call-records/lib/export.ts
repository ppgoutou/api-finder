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
import { toCsvLine } from '@/features/usage-logs/lib/export'
import { formatTimestampToDate } from '@/lib/format'

import type { CallRecord } from '../types'
import {
  CALL_STATUS_LABELS,
  callCost,
  callFailure,
  callSeconds,
  callSource,
  callSpec,
  callStatus,
  callTime,
} from './call'

type Translate = (key: string, options?: Record<string, unknown>) => string

export function callCsvHeader(t: Translate): string {
  return toCsvLine([
    t('Time'),
    t('Model'),
    t('Type'),
    t('Status'),
    t('Duration'),
    t('Source'),
    t('Cost'),
    t('Task ID'),
    t('Request ID'),
    t('IP'),
    t('Fail Reason'),
  ])
}

export function callCsvRow(record: CallRecord, t: Translate): string {
  const seconds = callSeconds(record, Math.floor(Date.now() / 1000))
  return toCsvLine([
    formatTimestampToDate(callTime(record)),
    record.model_name,
    callSpec(record, t),
    t(CALL_STATUS_LABELS[callStatus(record)]),
    seconds === null ? '' : `${seconds}s`,
    callSource(record, t),
    callCost(record, t),
    record.task?.task_id ?? '',
    record.request_id,
    record.ip,
    callFailure(record, t),
  ])
}
