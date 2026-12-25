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
import type { CodeShopItem } from '@/features/wallet/types'
import { api } from '@/lib/api'

export const VIDEO_CARDS_QUERY_KEY = ['video-cards'] as const
export const VIDEO_CARD_SETTINGS_QUERY_KEY = ['video-card-settings'] as const
export const VIDEO_CARD_COSTS_QUERY_KEY = ['video-card-costs'] as const

/** Cards a user got at one time; they expire together. */
export type VideoCardBatch = {
  id: number
  /** `exchange` is from when packs were paid from the wallet balance. */
  source: 'purchase' | 'exchange' | 'gift' | 'admin'
  /** Pays for videos made on the site only, not for API requests. */
  web_only: boolean
  total: number
  /** How many of `total` came on top of a bought pack. */
  bonus?: number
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
  /** Kept from everyone but the testers until the pool opens to all. */
  testers_only?: boolean
}

/** A pack on offer, with the extra cards this user gets on top. */
export type VideoCardPack = {
  cards: number
  price_cny: number
  /** What the checkout charges. */
  price_usd: number
  /** The price as wallet quota, to show it in the site's currency. */
  quota: number
  /** Extra cards when this is the user's first payment. */
  new_user_bonus?: number
  /** Extra cards for paying in USDT. */
  usdt_bonus?: number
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

export type VideoCardPayMethod = 'stripe' | 'usdt'

/** `open: false` comes alone: the account is outside the card pool. */
export type VideoCardsData = {
  open: boolean
  /** Only the accounts on the tester list take part for now. */
  testing?: boolean
  cards?: number
  api_cards?: number
  batches?: VideoCardBatch[]
  pool?: VideoCardPoolItem[]
  packs?: VideoCardPack[]
  pay_methods?: VideoCardPayMethod[]
  /** Unix seconds; 0 when the new-user cards are not for this user. */
  new_user_ends_at?: number
  purchase_valid_days?: number
  /** Where redemption codes are sold; empty when nowhere. */
  code_shop_url?: string
  /** Shop products that sell card codes, cheapest first. */
  code_shop_items?: CodeShopItem[]
  code_enabled?: boolean
}

type ApiResponse<T> = { success: boolean; message?: string; data?: T }

export async function getVideoCards(): Promise<ApiResponse<VideoCardsData>> {
  const res = await api.get('/api/user/video-cards', {
    skipErrorHandler: true,
  })
  return res.data
}

/** The pool and the packs, for a visitor who is not signed in. */
export async function getVideoCardOffer(): Promise<
  ApiResponse<VideoCardsData>
> {
  const res = await api.get('/api/video-cards', { skipErrorHandler: true })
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

/** Opens a checkout for a pack; `quota` is the price the user was shown. */
export async function purchaseVideoCards(request: {
  cards: number
  quota: number
  payment_method: VideoCardPayMethod
  return_page: 'studio' | 'wallet'
}): Promise<{
  message?: string
  data?: { pay_link?: string; reused?: boolean }
}> {
  const res = await api.post('/api/user/video-cards/purchase', request, {
    skipBusinessError: true,
  })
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
  /**
   * What one video costs in yuan on the cheapest and the dearest supply line,
   * by resolution; one whose cost is not known is left out.
   */
  costs?: Array<{ resolution: string; low_cny: number; high_cny: number }>
  /** The least gross margin the model's orders may earn. */
  min_margin_percent?: number
}

export type VideoCardSettings = {
  enabled: boolean
  /** Every account takes part, not only the testers. */
  open_to_all: boolean
  tester_user_ids: number[]
  /** Customers who keep paying from the balance once the pool is open to all. */
  wallet_user_ids: number[]
  /** Refuse a request whose cards are worth too little for what it costs. */
  stop_at_loss: boolean
  pool: VideoCardPoolItem[]
  packs: Array<{
    cards: number
    price_usd: number
    new_user_bonus?: number
    usdt_bonus?: number
    recommended?: boolean
  }>
  purchase_valid_days: number
  gift_valid_days: number
  testers?: VideoCardTester[]
  /** What the pool can be picked from; read only. */
  models?: PerVideoModel[]
  /** Yuan per dollar, to set supply costs against pack prices; read only. */
  cny_per_usd?: number
}

export async function getVideoCardSettings(): Promise<
  ApiResponse<VideoCardSettings>
> {
  const res = await api.get('/api/video-card/settings')
  return res.data
}

/** The settings the settings page saves; the pool is saved on its own. */
export type VideoCardSettingsUpdate = Omit<
  VideoCardSettings,
  'pool' | 'testers' | 'models' | 'cny_per_usd'
>

export async function updateVideoCardSettings(
  settings: VideoCardSettingsUpdate
): Promise<ApiResponse<VideoCardSettings>> {
  const res = await api.put('/api/video-card/settings', settings)
  return res.data
}

/** Saves which models cards pay for, and how many a video takes. */
export async function updateVideoCardPool(
  pool: VideoCardPoolItem[]
): Promise<ApiResponse<VideoCardSettings>> {
  const res = await api.put('/api/video-card/pool', { pool })
  return res.data
}

export type VideoCardApiCallers = {
  /** How many days back the search reaches. */
  days: number
  /** Customers charged for a per-video model through an API key. */
  callers: Array<{
    user_id: number
    username: string
    requests: number
    /** Unix seconds. */
    last_at: number
  }>
}

export async function getVideoCardApiCallers(): Promise<
  ApiResponse<VideoCardApiCallers>
> {
  const res = await api.get('/api/video-card/api-callers')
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
  packs: Array<{ cards: number; price_usd: number; quota: number }>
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

/** One user's name and the cards they can still use. */
export async function getUserVideoCards(
  userId: number
): Promise<ApiResponse<{ username: string; batches: VideoCardBatch[] }>> {
  const res = await api.get(`/api/video-card/users/${userId}`)
  return res.data
}

/** Takes cards back from exactly these batches, or from none of them. */
export async function deductVideoCards(request: {
  user_id: number
  takes: Array<{ batch_id: number; cards: number }>
}): Promise<ApiResponse<null>> {
  const res = await api.post('/api/video-card/deduct', request)
  return res.data
}
