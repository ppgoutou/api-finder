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

import type { NewUserBonusInfo } from '../types'

export const NEW_USER_BONUS_OFFER_QUERY_KEY = [
  'wallet',
  'new-user-bonus-offer',
] as const

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** Seconds left split into hours, minutes and seconds, never below zero. */
export function countdownParts(secondsLeft: number): {
  hours: number
  minutes: number
  seconds: number
} {
  const s = Math.max(0, Math.floor(secondsLeft))
  return {
    hours: Math.floor(s / 3600),
    minutes: Math.floor((s % 3600) / 60),
    seconds: s % 60,
  }
}

/** Seconds left as HH:MM:SS. */
export function formatCountdown(secondsLeft: number): string {
  const s = Math.max(0, Math.floor(secondsLeft))
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`
}

/**
 * The new-user bonus a first top-up of `amount` earns, in the same unit as
 * `amount`; `amountUSD` is that amount in USD, for the cap. 0 when no offer
 * runs at `nowSeconds`.
 */
export function newUserBonusAmount(
  offer: NewUserBonusInfo | null | undefined,
  amount: number,
  amountUSD: number,
  nowSeconds: number
): number {
  if (!offer || offer.percent <= 0 || offer.ends_at <= nowSeconds) return 0
  if (amount <= 0 || amountUSD <= 0) return 0
  let bonusUSD = (amountUSD * offer.percent) / 100
  if (offer.max_bonus_usd > 0) {
    bonusUSD = Math.min(bonusUSD, offer.max_bonus_usd)
  }
  return (bonusUSD * amount) / amountUSD
}

/** Which part of the site a path is in, for showing the popup once in each. */
export function newUserBonusPopupArea(
  pathname: string
): 'studio' | 'wallet' | 'site' {
  if (pathname.startsWith('/video-studio')) return 'studio'
  if (pathname.startsWith('/wallet')) return 'wallet'
  return 'site'
}
