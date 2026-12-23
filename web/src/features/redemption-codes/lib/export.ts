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
import type { TFunction } from 'i18next'

import { toCsvLine } from '@/features/usage-logs/lib/export'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { formatTimestampToDate } from '@/lib/format'

import { REDEMPTION_STATUSES } from '../constants'
import type { Redemption } from '../types'
import { isRedemptionExpired } from './utils'

export function redemptionCsvHeader(t: TFunction): string {
  return toCsvLine([
    t('ID'),
    t('Redemption Code'),
    t('Name'),
    t('Amount'),
    t('Status'),
    t('Created At'),
    t('Expires'),
    t('Redeemed By'),
    t('Redeemed at'),
    t('Video cards'),
  ])
}

export function redemptionCsvRow(code: Redemption, t: TFunction): string {
  const status = isRedemptionExpired(code.expired_time, code.status)
    ? 'Expired'
    : REDEMPTION_STATUSES[code.status]?.labelKey
  return toCsvLine([
    String(code.id),
    code.key,
    code.name,
    formatQuotaWithCurrency(code.quota, { abbreviate: false }),
    status ? t(status) : '',
    formatTimestampToDate(code.created_time),
    code.expired_time > 0
      ? formatTimestampToDate(code.expired_time)
      : t('Never expires'),
    code.used_username || (code.used_user_id ? `ID ${code.used_user_id}` : ''),
    code.redeemed_time > 0 ? formatTimestampToDate(code.redeemed_time) : '',
    code.video_cards ? String(code.video_cards) : '',
  ])
}

export function downloadTextFile(filename: string, content: string): void {
  const url = URL.createObjectURL(
    new Blob([content], { type: 'text/plain;charset=utf-8' })
  )
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
