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
import { formatLogQuota } from '@/lib/format'
import { translateServerText } from '@/lib/server-error-message'

import { BONUS_LOG_TYPE_LABEL, LOG_TYPE_ENUM } from '../constants'
import type { UsageLog } from '../data/schema'
import type { LogOtherData } from '../types'
import {
  isViolationFeeLog,
  renderAuditContent,
  renderLogContent,
} from './format'
import {
  formatRecordedQuota,
  getTopupAmount,
  getTopupKind,
  getTopupMethodLabel,
  getTopupRemainingDetail,
} from './topup-log'
import { getLogTypeConfig } from './utils'

type Translate = (key: string, opts?: Record<string, unknown>) => string

/**
 * System logs that added their quota to the balance when they were written.
 * A pending or reversed invitation rebate did not, so it shows no amount.
 */
const CREDITED_BONUS_KEYS = new Set([
  'Daily check-in, received {{quota}}',
  'New user sign-up bonus {{quota}}',
  'Invitation code bonus {{quota}}',
  'Bonus for inviting a user {{quota}}',
  'Invitation rebate {{quota}} moved to balance',
])

/** The system log of a video card pack bought with balance. */
const CARD_EXCHANGE_KEY =
  'Exchanged {{amount}} yuan of balance for {{cards}} video cards'

/** The top-up logs of a video card pack bought with a payment or a code. */
const CARD_PURCHASE_KEYS = new Set([
  'Bought {{cards}} video cards, payment amount: {{amount}}',
  'Bought {{cards}} video cards, {{bonus}} extra cards added, payment amount: {{amount}}',
  'Got {{cards}} video cards with a redemption code, code ID {{id}}',
])

function getCardExchangeAmount(params?: Record<string, unknown>): string {
  // Records written before the quota was kept only have the yuan price.
  return `-${formatRecordedQuota(params?.quota ?? `¥${String(params?.amount)}`)}`
}

function withPlusSign(amount: string | null): string | null {
  if (!amount) return null
  return amount.startsWith('-') ? amount : `+${amount}`
}

/**
 * A finished task is charged for what it used, and the rest of the hold taken
 * at submission comes back as a refund row that carries both amounts. Null for
 * any other row, including the refund of a failed task's whole charge.
 */
export function getHoldRefund(
  type: number,
  other: LogOtherData | null
): { held: number; charged: number } | null {
  const held = other?.pre_consumed_quota
  const charged = other?.actual_quota
  if (type !== LOG_TYPE_ENUM.REFUND) return null
  if (typeof held !== 'number' || typeof charged !== 'number') return null
  return { held, charged }
}

/** A log's type label; the refund of an unused hold has its own. */
export function getLogTypeLabel(
  type: number,
  other: LogOtherData | null
): string {
  return getHoldRefund(type, other)
    ? 'Prepaid refund'
    : getLogTypeConfig(type).label
}

export function getBillingTypeLabel(
  type: number,
  other: LogOtherData | null
): string {
  if (type !== LOG_TYPE_ENUM.SYSTEM) return getLogTypeLabel(type, other)
  return other?.content_parts?.[0]?.key === CARD_EXCHANGE_KEY
    ? 'Exchange'
    : BONUS_LOG_TYPE_LABEL
}

/**
 * The signed balance change of a record, or the video cards that moved in its
 * place, or null when the log does not state one, such as a subscription purchase, whose text stays in the note.
 */
export function getBillingAmount(
  log: Pick<UsageLog, 'type' | 'quota'>,
  other: LogOtherData | null,
  t: Translate
): string | null {
  const quota = log.quota ?? 0
  // Video cards moved instead of balance.
  if (other?.video_cards) {
    const cards = t('{{count}} video cards', { count: other.video_cards })
    return log.type === LOG_TYPE_ENUM.REFUND ? `+${cards}` : `-${cards}`
  }
  switch (log.type) {
    case LOG_TYPE_ENUM.CONSUME:
      return quota > 0 ? `-${formatLogQuota(quota)}` : formatLogQuota(quota)
    case LOG_TYPE_ENUM.REFUND:
      return withPlusSign(formatLogQuota(quota))
    case LOG_TYPE_ENUM.TOPUP: {
      const part = other?.content_parts?.[0]
      if (part && CARD_PURCHASE_KEYS.has(part.key)) {
        const count =
          Number(part.params?.cards ?? 0) + Number(part.params?.bonus ?? 0)
        return `+${t('{{count}} video cards', { count })}`
      }
      return withPlusSign(getTopupAmount(other))
    }
    case LOG_TYPE_ENUM.SYSTEM: {
      const part = other?.content_parts?.[0]
      if (part?.key === CARD_EXCHANGE_KEY) {
        return getCardExchangeAmount(part.params)
      }
      return part && CREDITED_BONUS_KEYS.has(part.key)
        ? withPlusSign(formatRecordedQuota(part.params?.quota))
        : null
    }
    default:
      return null
  }
}

/** Says a hold refund's task was settled on what it used, with both amounts. */
export function getSettlementRefundText(
  type: number,
  other: LogOtherData | null,
  t: Translate
): string | null {
  const hold = getHoldRefund(type, other)
  if (!hold) return null
  return t(
    'Settled on actual usage: held {{held}}, charged {{charged}}, difference returned',
    {
      held: formatLogQuota(hold.held),
      charged: formatLogQuota(hold.charged),
    }
  )
}

/** What a record was for: the model charged, the top-up method, or the log text. */
export function getBillingDescription(
  log: Pick<UsageLog, 'type' | 'model_name' | 'content'>,
  other: LogOtherData | null,
  t: Translate
): string {
  const logText = renderLogContent(other, t) ?? log.content ?? ''
  switch (log.type) {
    case LOG_TYPE_ENUM.CONSUME:
      return isViolationFeeLog(other)
        ? t('Violation Fee')
        : log.model_name || logText
    case LOG_TYPE_ENUM.REFUND:
      return [
        log.model_name,
        other?.reason
          ? translateServerText(t, other.reason)
          : (getSettlementRefundText(log.type, other, t) ??
            t('Async task refund')),
      ]
        .filter(Boolean)
        .join(' · ')
    case LOG_TYPE_ENUM.TOPUP: {
      const kind = getTopupKind(other)
      if (!kind) return renderAuditContent(other, t) ?? logText
      return [getTopupMethodLabel(kind, t), getTopupRemainingDetail(other, t)]
        .filter(Boolean)
        .join(' · ')
    }
    default:
      return logText
  }
}
