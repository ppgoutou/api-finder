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
import { getCurrencyDisplay } from '@/lib/currency'

/**
 * GA4 reads these event parameters as the session's traffic source, so an
 * in-page click that sends one starts a new session credited to that value.
 * Name where a click happened `placement` instead.
 */
type TrafficSourceParam =
  | 'source'
  | 'medium'
  | 'campaign'
  | 'term'
  | 'content'
  | 'campaign_id'
  | 'campaign_source'
  | 'campaign_medium'
  | 'campaign_name'
  | 'campaign_term'
  | 'campaign_content'

type AnalyticsParams = Record<string, string | number | boolean> & {
  [K in TrafficSourceParam]?: never
}

type GtagWindow = Window & {
  gtag?: (command: 'event', name: string, params?: AnalyticsParams) => void
}

/**
 * Sends a GA4 event through the gtag snippet in index.html. Does nothing when
 * the tag is missing or blocked, so callers never need to guard it.
 */
export function trackEvent(name: string, params?: AnalyticsParams): void {
  try {
    ;(window as GtagWindow).gtag?.('event', name, params)
  } catch {
    // Analytics must never break the page.
  }
}

/** A login this soon after the account was made is its sign-up. */
const SIGN_UP_WINDOW_SECONDS = 30 * 60
const SIGN_UP_SENT_KEY = 'analytics:sign-up-sent'

/**
 * Sends GA4 `sign_up` on the first login of a new account. Every login method
 * (password after registering, Google, GitHub, OTP…) ends here, so this is the
 * one place a sign-up is counted; the account id is kept so it is sent once.
 */
export function trackSignUp(
  user: { id: number; created_at?: number },
  method: string
): void {
  if (!user.created_at) return
  if (Date.now() / 1000 - user.created_at > SIGN_UP_WINDOW_SECONDS) return
  try {
    if (window.localStorage.getItem(SIGN_UP_SENT_KEY) === String(user.id)) {
      return
    }
    window.localStorage.setItem(SIGN_UP_SENT_KEY, String(user.id))
  } catch {
    // Without storage a reload may count the sign-up twice; still send it.
  }
  trackEvent('sign_up', { method: method || 'unknown' })
}

/**
 * Sends GA4 `purchase` for credit that reached the wallet. `value` is the
 * credited quota in USD, which includes any top-up bonus.
 */
export function trackPurchase(quota: number, method: string): void {
  if (!(quota > 0)) return
  let value: number
  try {
    const { quotaPerUnit } = getCurrencyDisplay().config
    value = Math.round((quota / quotaPerUnit) * 100) / 100
  } catch {
    // Analytics must never break the page.
    return
  }
  trackEvent('purchase', { currency: 'USD', value, payment_type: method })
}
