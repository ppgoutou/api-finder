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
/** Where the lowest card of a drawn pile sits, in px from the bottom. */
export const CARD_STACK_BASE = 18
/** How far each card of a drawn pile sits above the one below, in px. */
export const CARD_STACK_STEP = 3

/**
 * How many cards a pack's pile is drawn with: more for a bigger pack, but
 * slowly, so that 200 cards stay a pile and 10 are still one.
 */
export function packStackLayers(cards: number): number {
  return Math.min(22, Math.max(3, Math.round(Math.max(cards, 0) ** 0.57)))
}
