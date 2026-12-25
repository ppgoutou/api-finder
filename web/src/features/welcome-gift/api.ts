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
import { api } from '@/lib/api'

export const WELCOME_GIFT_QUERY_KEY = ['welcome-gift'] as const

/** The user's welcome-gift draw as the server stores it. */
export type WelcomeGiftDraw = {
  kind: 'vip' | 'credit' | 'cards' | 'none'
  vip_days: number
  credit_cny: number
  quota: number
  vip_end_time: number
  created_at: number
  /** When a credit prize expires; sent with the draw itself only. */
  credit_expires_at?: number
  /** How many video cards a cards prize gave. */
  cards?: number
  /** When a cards prize expires; sent with the draw itself only. */
  cards_expires_at?: number
}

export type WelcomeGiftStatusResponse = {
  success: boolean
  message?: string
  data?: {
    eligible: boolean
    draw: WelcomeGiftDraw | null
    /** Drew the gift but has not been charged for anything yet. */
    first_video_pending?: boolean
  }
}

export type WelcomeGiftDrawResponse = {
  success: boolean
  message?: string
  data?: WelcomeGiftDraw
}

/** Whether the signed-in user can still open their welcome gift. */
export async function getWelcomeGift(): Promise<WelcomeGiftStatusResponse> {
  const res = await api.get('/api/user/welcome-gift')
  return res.data
}

/** Runs the user's one draw; the server picks and grants the prize. */
export async function drawWelcomeGift(): Promise<WelcomeGiftDrawResponse> {
  const res = await api.post('/api/user/welcome-gift/draw')
  return res.data
}
