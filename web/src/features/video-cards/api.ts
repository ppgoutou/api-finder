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

export const VIDEO_CARDS_QUERY_KEY = ['video-cards'] as const
export const VIDEO_CARD_SETTINGS_QUERY_KEY = ['video-card-settings'] as const
export const VIDEO_CARD_COSTS_QUERY_KEY = ['video-card-costs'] as const

/** Cards a user got at one time; they expire together. */
export type VideoCardBatch = {
  id: number
  source: 'exchange' | 'gift' | 'admin'
  /** Pays for videos made on the site only, not for API requests. */
  web_only: boolean
  total: number
  remaining: number
  /** Unix seconds. */
  expires_at: number
  created_at: number
  note?: string
}

/** What one video of a pool model costs in cards. */
export type VideoCardPoolItem = {
  model: string
  /** Cost at any resolution not listed below; 0 leaves those out. */
  cards: number
  resolution_cards?: Record<string, number>
}

/** A pack the user can pay for from the wallet balance. */
export type VideoCardPack = {
  cards: number
  price_cny: number
  /** The price in wallet quota. */
  quota: number
  recommended?: boolean
}

export type VideoCardLog = {
  id: number
  batch_id: number
  kind: 'grant' | 'consume' | 'refund' | 'deduct'
  cards: number
  /** The task a consumption or a refund belongs to. */
  ref: string
  model_name: string
  resolution: string
  created_at: number
}

/** `open: false` comes alone: the account is outside the card pool. */
export type VideoCardsData = {
  open: boolean
  cards?: number
  api_cards?: number
  batches?: VideoCardBatch[]
  pool?: VideoCardPoolItem[]
  packs?: VideoCardPack[]
  purchase_valid_days?: number
}

type ApiResponse<T> = { success: boolean; message?: string; data?: T }

export async function getVideoCards(): Promise<ApiResponse<VideoCardsData>> {
  const res = await api.get('/api/user/video-cards', {
    skipErrorHandler: true,
  })
  return res.data
}

export async function getVideoCardLogs(
  page: number,
  pageSize: number
): Promise<ApiResponse<{ items: VideoCardLog[]; total: number }>> {
  const res = await api.get('/api/user/video-cards/logs', {
    params: { p: page, page_size: pageSize },
  })
  return res.data
}

/** Pays the pack from the wallet; `quota` is the price the user was shown. */
export async function exchangeVideoCards(
  cards: number,
  quota: number
): Promise<ApiResponse<VideoCardBatch>> {
  const res = await api.post('/api/user/video-cards/exchange', { cards, quota })
  return res.data
}

export type VideoCardTester = { id: number; username: string; cards: number }

/** A model on sale at one price per video, which the pool may take in. */
export type PerVideoModel = {
  model: string
  display_name?: string
  /** Lowercase; empty when the model has no choice of resolution. */
  resolutions: string[]
  /** Refuses new requests for now. */
  unavailable?: boolean
}

export type VideoCardSettings = {
  enabled: boolean
  tester_user_ids: number[]
  pool: VideoCardPoolItem[]
  packs: Array<{ cards: number; price_cny: number; recommended?: boolean }>
  purchase_valid_days: number
  gift_valid_days: number
  testers?: VideoCardTester[]
  /** What the pool can be picked from; read only. */
  models?: PerVideoModel[]
}

export async function getVideoCardSettings(): Promise<
  ApiResponse<VideoCardSettings>
> {
  const res = await api.get('/api/video-card/settings')
  return res.data
}

export async function updateVideoCardSettings(
  settings: VideoCardSettings
): Promise<ApiResponse<VideoCardSettings>> {
  const res = await api.put('/api/video-card/settings', settings)
  return res.data
}

/** What the videos paid with cards cost at the supplier, for one resolution. */
export type VideoCardModelCost = {
  model_name: string
  resolution: string
  tasks: number
  cards: number
  /** What the cards were bought for, in quota; 0 for free ones. */
  paid_quota: number
  /** Cards of the tasks whose supply cost is known; supply_quota covers them. */
  costed_cards: number
  supply_quota: number
}

export type VideoCardCosts = {
  /** How many days back the figures reach. */
  days: number
  models: VideoCardModelCost[]
  packs: Array<{ cards: number; price_cny: number; quota: number }>
}

export async function getVideoCardCosts(): Promise<
  ApiResponse<VideoCardCosts>
> {
  const res = await api.get('/api/video-card/costs')
  return res.data
}

export async function grantVideoCards(request: {
  user_id: number
  cards: number
  web_only: boolean
  note: string
}): Promise<ApiResponse<VideoCardBatch>> {
  const res = await api.post('/api/video-card/grant', request)
  return res.data
}

export async function deductVideoCards(request: {
  user_id: number
  cards: number
}): Promise<ApiResponse<null>> {
  const res = await api.post('/api/video-card/deduct', request)
  return res.data
}
