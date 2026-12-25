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

/** What the one welcome-gift draw of a new account gave out. */
export type WelcomeGiftPrize =
  | { kind: 'vip'; days: number }
  /**
   * Test credit; `amount` is already formatted in the visitor's currency and
   * `validDays` is how long it stays in the wallet.
   */
  | { kind: 'credit'; amount: string; validDays?: number }
  /** Video cards; `validDays` is how long they can be used. */
  | { kind: 'cards'; cards: number; validDays?: number }
  /** The draw won nothing. */
  | { kind: 'none' }

/**
 * Where the gift box is in its show: waiting for a tap, shaking while the
 * draw runs, or open with the prize on display.
 */
export type GiftBoxStage = 'ready' | 'opening' | 'revealed'
