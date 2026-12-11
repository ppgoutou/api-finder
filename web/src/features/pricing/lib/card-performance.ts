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

/** Average request time, rounded to whole seconds above one minute. */
export function formatCardLatency(ms: number, t: TFunction): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—'
  if (ms < 10_000) return t('{{seconds}}s', { seconds: (ms / 1000).toFixed(1) })
  const seconds = Math.round(ms / 1000)
  if (seconds < 60) return t('{{seconds}}s', { seconds })
  return t('{{minutes}}m {{seconds}}s', {
    minutes: Math.floor(seconds / 60),
    seconds: seconds % 60,
  })
}

/** How a card grades a success rate: 95% and up, 80% and up, or below. */
export type CardRateGrade = 'up' | 'degraded' | 'down'

export function cardRateGrade(rate: number): CardRateGrade {
  if (rate >= 95) return 'up'
  if (rate >= 80) return 'degraded'
  return 'down'
}

/** Bar and dot colour of each grade. */
export const CARD_RATE_FILL_CLASS: Record<CardRateGrade, string> = {
  up: 'bg-uptime-up',
  degraded: 'bg-uptime-degraded',
  down: 'bg-uptime-down',
}

/** Text colour of each grade, dark enough for 4.5:1 on the card. */
export const CARD_RATE_TEXT_CLASS: Record<CardRateGrade, string> = {
  up: 'text-success',
  degraded: 'text-warning',
  down: 'text-destructive',
}

/** A success rate with one decimal, as the card shows it. */
export function formatCardRate(rate: number): string {
  if (!Number.isFinite(rate)) return '—'
  return `${rate.toFixed(1)}%`
}
