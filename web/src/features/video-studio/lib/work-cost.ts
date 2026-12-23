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
import { formatQuotaWithCurrency } from '@/lib/currency'

type Translate = (key: string, options?: Record<string, unknown>) => string

/** The billing fields of a task that say what it cost its owner. */
interface WorkCharge {
  quota?: number
  refunded_quota?: number
  video_cards?: number
  video_cards_refunded?: number
}

/**
 * What a finished work cost: its video cards when cards paid for it, else its
 * charge; empty when it cost nothing.
 */
export function workCostLabel(task: WorkCharge, t: Translate): string {
  if (task.video_cards) {
    return t('{{count}} video cards', { count: task.video_cards })
  }
  return task.quota ? formatWorkCost(task.quota) : ''
}

/** What a failed work gave back, or undefined when it gave nothing back. */
export function workRefundNote(
  task: WorkCharge,
  t: Translate
): string | undefined {
  if (task.video_cards_refunded) {
    return t('{{count}} video cards returned', {
      count: task.video_cards_refunded,
    })
  }
  if (task.refunded_quota) {
    return t('Refunded {{amount}}', {
      amount: formatWorkCost(task.refunded_quota),
    })
  }
  return undefined
}

/** What a work cost, to the cent: the usage logs keep the full precision. */
export function formatWorkCost(quota: number): string {
  return formatQuotaWithCurrency(quota, {
    digitsLarge: 2,
    digitsSmall: 2,
    abbreviate: false,
  })
}
