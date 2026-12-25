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
import { z } from 'zod'

import type { PricingValues } from '@/features/model-pricing/pricing'

// ============================================================================
// Model Types
// ============================================================================

/**
 * Bound channel information
 */
export interface BoundChannel {
  name: string
  type: number
}

/**
 * Model entity from API
 */
export type ModelSquareState = 'visible' | 'unavailable' | 'hidden' | 'partial'

export interface Model {
  square_state?: ModelSquareState
  has_metadata?: boolean
  configured_channel_count?: number
  id: number
  model_name: string
  /** Name shown to visitors; API calls still use model_name. */
  display_name?: string
  description?: string
  icon?: string
  tags?: string
  vendor_id?: number
  endpoints?: string
  supported_endpoints?: string[]
  status: number
  /** Shown to users while status is MODEL_STATUS.UNAVAILABLE. */
  unavailable_reason?: string
  sync_official: number
  created_time: number
  updated_time: number
  name_rule: number
  // Runtime fields
  bound_channels?: BoundChannel[]
  enable_groups?: string[]
  quota_types?: number[]
  matched_models?: string[]
  matched_count?: number
  /** The hidden old names a merge folded under this model on the list. */
  merged_from?: string[]
}

/**
 * Vendor entity from API
 */
export interface Vendor {
  model_count?: number
  version?: string
  id: number
  name: string
  description?: string
  icon?: string
  status: number
  created_time: number
  updated_time: number
}

/**
 * Prefill group entity
 */
export interface PrefillGroup {
  id: number
  name: string
  type: 'model' | 'tag' | 'endpoint'
  items: string | string[]
  description?: string
}

// ============================================================================
// API Request/Response Types
// ============================================================================

/**
 * The models section's other lists; without one it shows the standard models.
 */
export type ModelListView = 'cards' | 'onboarding'

/**
 * Get models list parameters
 */
export interface GetModelsParams {
  /** Keeps the models paid with video cards, or leaves them out. */
  video_cards?: 'only' | 'exclude'
  square_state?: ModelSquareState
  include_channel_models?: boolean
  /** Lists a merge's hidden old names under the merged model. */
  fold_merged?: boolean
  p?: number
  page_size?: number
  vendor?: string // vendor ID to filter by
  status?: string // filter by status
  sync_official?: string // filter by sync_official status
}

/**
 * Search models parameters
 */
export interface SearchModelsParams {
  video_cards?: 'only' | 'exclude'
  square_state?: ModelSquareState
  /** 'multi' keeps the models two or more channels serve. */
  lines?: 'multi'
  include_channel_models?: boolean
  fold_merged?: boolean
  keyword?: string
  vendor?: string // vendor ID to filter by
  status?: string // filter by status
  sync_official?: string // filter by sync_official status
  p?: number
  page_size?: number
}

/**
 * Get models response
 */
export interface GetModelsResponse {
  success: boolean
  message?: string
  data?: {
    items: Model[]
    total: number
    page: number
    page_size: number
    vendor_counts?: Record<string, number>
  }
}

/**
 * Get model detail response
 */
export interface GetModelResponse {
  success: boolean
  message?: string
  data?: Model
}

/**
 * Get vendors response
 */
export interface GetVendorsResponse {
  success: boolean
  message?: string
  data?: {
    items: Vendor[]
    total: number
    page: number
    page_size: number
  }
}

/**
 * Get vendor response
 */
export interface GetVendorResponse {
  success: boolean
  message?: string
  data?: Vendor
}

/**
 * Sync diff data
 */
export type MetadataSyncField =
  | 'description'
  | 'icon'
  | 'tags'
  | 'vendor'
  | 'endpoints'
  | 'name_rule'
  | 'status'
export type MetadataSyncValues = {
  description: string
  icon: string
  tags: string
  vendor: string
  endpoints: string
  name_rule: number
  status: number
}
export type MetadataSyncCandidate = {
  model_name: string
  kind:
    | 'create'
    | 'update'
    | 'unchanged'
    | 'blocked'
    | 'missing_upstream'
    | 'missing_vendor'
  scope: 'site' | 'catalog'
  record_version: string
  fields: Array<{
    field: MetadataSyncField
    local: string | number
    upstream: string | number
  }>
  upstream?: MetadataSyncValues
  vendor_to_create?: string
}
export type MetadataSyncSource = {
  locale: SyncLocale
  models_url: string
  vendors_url: string
  version: string
}
export type MetadataSyncPreview = {
  source: MetadataSyncSource
  candidates: MetadataSyncCandidate[]
}
export type MetadataSyncSelection = {
  model_name: string
  record_version: string
  create: boolean
  fields: MetadataSyncField[]
}
export type MetadataSyncRequest = {
  locale: SyncLocale
  source_version: string
  selections: MetadataSyncSelection[]
}
export type MetadataSyncResult = {
  created_models: string[]
  updated_models: MetadataSyncSelection[]
  created_vendors: string[]
}
export interface SyncUpstreamResponse {
  success: boolean
  message?: string
  data?: MetadataSyncResult
}
export interface PreviewUpstreamDiffResponse {
  success: boolean
  message?: string
  data?: MetadataSyncPreview
}

/**
 * A channel that offers or already serves an onboarding model
 */
export type OnboardingChannel = {
  id: number
  name: string
  type: number
  group: string
  status: number
  /** The channel's task plugin does not list this pending model yet. */
  plugin_missing?: boolean
  /** Task plugin bound to a Task Plugin channel. */
  plugin_key?: string
  /** Last attempt to adapt that plugin to the model from supplier prices. */
  plugin_adaptation?: OnboardingPluginAdaptation
}

export type OnboardingPluginAdaptation = {
  adapted: boolean
  /** Declared model the durations and ratios were copied from. */
  based_on?: string
  /** English message key of a failed or waiting attempt. */
  error?: string
  updated_at: number
}

/**
 * A concrete model name in the onboarding workbench
 */
export type OnboardingModel = {
  model_name: string
  pending_channels: OnboardingChannel[]
  removed_channels: OnboardingChannel[]
  channels: OnboardingChannel[]
  metadata_id: number
  metadata_rule?: string
  /** Prepared metadata of a model that has none yet. */
  draft?: OnboardingDraft
  /** Set aside by the admin: stays out of the to-do list until restored. */
  ignored?: boolean
}

export type OnboardingDraft = {
  description: string
  icon?: string
  /** Comma-separated. */
  tags?: string
  vendor_id?: number
  /** Model whose icon, tags and vendor were copied. */
  based_on?: string
  /** A language model wrote the description. */
  polished: boolean
  /** English message key of why the description was not polished. */
  error?: string
  generated_at: number
}

/** Result of one upstream sync run (system task upstream_price_check). */
export type OnboardingSyncSummary = {
  detection?: {
    checked_channels: number
    changed_channels: number
    detected_add_models: number
    detected_remove_models: number
    failed_channels: number
  }
  checked_channels: number
  failed_channels: number
  failures?: Array<{ channel_name: string; error: string }>
  changes: number
  applied_models?: string[]
  adapted_models?: string[]
  waiting_models?: number
  drafted_models?: string[]
  /** Lines whose cost fell, handled keeping the sale price. */
  lowered_lines?: string[]
  /** Lines whose cost rose and wait for review. */
  cost_rises?: number
  /** Serving lines the supplier's list dropped. */
  gone_lines?: number
}

export type DescriptionLLMConfig = {
  base_url: string
  model: string
  has_key: boolean
}

export interface OnboardingOverviewResponse {
  success: boolean
  message?: string
  data?: {
    items: OnboardingModel[]
    tags: string[]
  }
}

/**
 * A channel whose upstream new-api pricing can be watched
 */
export type UpstreamPriceChannel = {
  id: number
  name: string
  base_url: string
  has_token: boolean
  baseline_time: number
  latest_time: number
  status?: 'ok' | 'baseline' | 'error'
  error?: string
}

/**
 * One upstream pricing difference since the acknowledged baseline; an empty
 * model name with kind group_ratio is a supplier group ratio change
 */
export type UpstreamPriceChange = {
  channel_id: number
  channel_name: string
  model_name: string
  kind: 'added' | 'removed' | 'changed' | 'group_ratio'
  fields: Array<{ field: string; previous: unknown; current: unknown }>
}

/**
 * The supplier's latest price for a served model as a local pricing draft;
 * error is a locale key when the supplier row cannot become one
 */
export type UpstreamModelPrice = {
  channel_id: number
  channel_name: string
  pricing?: PricingValues
  error?: string
  in_sync: boolean
  /** Priced by the number of videos alone, so video cards can pay for it. */
  per_video?: boolean
}

/** A fixed amount, in USD per second of video, added after the group ratio. */
export type TierMarkup = {
  field: string
  /** USD per unit of the field: per second, or per image of an image tier. */
  per_second: number
  /** Converts a token-priced tier; absent for other tiers. */
  tokens_per_second?: number
}

export type OnboardingMarkup = {
  /** The supplier expression the tier markups are added to. */
  base_expr?: string
  tiers: Record<string, TierMarkup> | null
  /** The supplier fixed price, in USD per request (per image). */
  base_price?: number
  /** A fixed amount, in USD per request (per image), added after the ratio. */
  per_request?: number
  /** The supplier line the price was last applied from. */
  channel_id?: number
}

/** New adjustments sent with an applied upstream price, replacing the saved ones. */
export type UpstreamApplyMarkup = {
  tiers?: Record<string, TierMarkup>
  per_request?: number
}

/**
 * One supplier line of a model: what it cost when last handled and what it
 * costs now, as local pricing drafts
 */
export type UpstreamModelLine = {
  channel_id: number
  channel_name: string
  /** False for a channel that only lists the model upstream. */
  serving: boolean
  baseline?: PricingValues
  latest?: PricingValues
  error?: string
  changed: boolean
  /** The supplier's latest list no longer has the model. */
  gone?: boolean
  /**
   * Set for a model priced by hand as multiples of this line's one base
   * price: how far the base moved, which applying moves every tier by.
   */
  price_ratio?: number
}

/**
 * A serving supplier line that costs more than when it was last handled.
 * Nothing is changed for it until an admin reviews it.
 */
export type UpstreamCostRise = {
  model_name: string
  channel_id: number
  channel_name: string
  /** The largest rise of one unit price, 0.1 for 10%. */
  max_rise: number
}

/** A serving supplier line whose model the supplier's list dropped. */
export type UpstreamGoneLine = {
  model_name: string
  channel_id: number
  channel_name: string
  /** The model's other serving lines still listed. */
  other_lines: number
}

/** A serving supplier line whose supplier reports the model down. */
export type UpstreamUnavailableLine = {
  model_name: string
  channel_id: number
  channel_name: string
  /** The supplier's word for it, such as "unavailable". */
  state: string
  /** The model's other lines that still take requests. */
  other_lines: number
}

export type UpstreamPriceReport = {
  channels: UpstreamPriceChannel[]
  changes: UpstreamPriceChange[]
  models?: Record<string, UpstreamModelPrice>
  /** Every watched supplier line of each model, serving lines first. */
  lines?: Record<string, UpstreamModelLine[]>
  markups?: Record<string, OnboardingMarkup>
  /**
   * Models sold for video cards alone: their price follows the supplier cost
   * by itself and is not set by hand.
   */
  card_models?: string[]
  /** The default group ratio customers pay. */
  price_factor?: number
  /** Option values no longer sold, per model: usage field → values. */
  withdrawn_options?: Record<string, Record<string, string[]>>
  /** Serving lines whose cost rose and wait for review. */
  cost_rises?: UpstreamCostRise[]
  /** Serving lines the supplier's list dropped, waiting for review. */
  gone_lines?: UpstreamGoneLine[]
  /** Serving lines the supplier lists but cannot serve now. */
  unavailable_lines?: UpstreamUnavailableLine[]
}

export interface UpstreamPriceReportResponse {
  success: boolean
  message?: string
  data?: UpstreamPriceReport
}

/**
 * Missing models response
 */
export interface MissingModelsResponse {
  success: boolean
  message?: string
  data?: string[]
}

/**
 * Prefill groups response
 */
export interface PrefillGroupsResponse {
  success: boolean
  message?: string
  data?: PrefillGroup[]
}

// ============================================================================
// Form Data Types
// ============================================================================

/**
 * Model form schema
 */
export const modelFormSchema = z.object({
  id: z.number().optional(),
  model_name: z.string().min(1, 'Model name is required'),
  description: z.string().default(''),
  icon: z.string().default(''),
  tags: z.array(z.string()).default([]),
  vendor_id: z.number().optional(),
  endpoints: z.string().default(''),
  name_rule: z.number().min(0).max(3).default(0),
  status: z.boolean().default(true),
  sync_official: z.boolean().default(true),
})

export type ModelFormValues = z.infer<typeof modelFormSchema>

/**
 * Vendor form schema
 */
export const vendorFormSchema = z.object({
  id: z.number().optional(),
  name: z
    .string()
    .trim()
    .min(1, 'Vendor name is required')
    .max(128, 'Vendor name and icon must not exceed 128 characters.'),
  description: z.string().default(''),
  icon: z
    .string()
    .max(128, 'Vendor name and icon must not exceed 128 characters.')
    .default(''),
  version: z.string().optional(),
})

export type VendorFormValues = z.infer<typeof vendorFormSchema>

/**
 * Prefill group form schema
 */
export const prefillGroupFormSchema = z.object({
  id: z.number().optional(),
  name: z.string().min(1, 'Group name is required'),
  description: z.string().optional(),
  type: z.enum(['model', 'tag', 'endpoint']),
  items: z.union([z.string(), z.array(z.string())]),
})

export type PrefillGroupFormValues = z.infer<typeof prefillGroupFormSchema>

// ============================================================================
// Utility Types
// ============================================================================

/**
 * Name rule type
 */
export type NameRule = 0 | 1 | 2 | 3 // exact, prefix, contains, suffix

/**
 * Model status type
 */
export const MODEL_STATUS = {
  DISABLED: 0,
  ENABLED: 1,
  /** Listed but refusing new requests, such as when the supplier is out of stock. */
  UNAVAILABLE: 2,
} as const

export type ModelStatus = (typeof MODEL_STATUS)[keyof typeof MODEL_STATUS]

/**
 * Quota type
 */
export type QuotaType = 0 | 1 // usage-based, per-call

/**
 * Sync locale
 */
export type SyncLocale = 'zh' | 'zh-CN' | 'en' | 'ja'

/**
 * Sync upstream source
 */
export type SyncSource = 'official'

// ============================================================================
// Model Deployments Types
// ============================================================================

/**
 * Model tab type
 */
export type ModelTabCategory =
  | 'metadata'
  | 'diagnosis'
  | 'prices'
  | 'partners'
  | 'routes'
  | 'vendors'
  | 'categories'
  | 'deployments'

/**
 * Deployment entity from API
 */
export interface Deployment {
  id: string | number
  container_name?: string
  deployment_name?: string
  name?: string
  status?: string
  provider?: string
  /**
   * Human readable string returned by backend, e.g. "2 hour 15 minutes"
   * or "completed".
   */
  time_remaining?: string
  /**
   * Remaining minutes (numeric) returned by backend.
   */
  compute_minutes_remaining?: number
  /**
   * Served minutes (numeric) returned by backend.
   */
  compute_minutes_served?: number
  /**
   * Completed percent (0-100) returned by backend.
   */
  completed_percent?: number
  hardware_info?: string | Record<string, unknown>
  hardware_name?: string
  brand_name?: string
  hardware_quantity?: number
  created_at?: string | number
  updated_at?: string | number
  [key: string]: unknown
}

/**
 * Deployment settings response
 */
export interface DeploymentSettingsResponse {
  success: boolean
  message?: string
  data?: {
    enabled?: boolean
    [key: string]: unknown
  }
}

/**
 * List deployments response
 */
export interface ListDeploymentsResponse {
  success: boolean
  message?: string
  data?: {
    items?: Deployment[]
    total?: number
    page?: number
    page_size?: number
    status_counts?: Record<string, number>
  }
}

/**
 * Deployment logs response
 */
export interface DeploymentLogsResponse {
  success: boolean
  message?: string
  data?: {
    logs?: Array<{
      timestamp?: string
      level?: string
      message?: string
      source?: string
    }>
    cursor?: string
  }
}

/** How a model picks among its supplier lines; 'success' unless set. */
export type ModelRouteMode =
  | 'success'
  | 'failover'
  | 'weighted'
  | 'tiered'
  | 'cost'

/** How a model keeps a customer session on one line. */
export type ModelRouteSessionMode = 'off' | 'prefer' | 'strict'

export type ModelRouteLine = {
  channel_id: number
  weight?: number
  /** The line's place in a tiered route, 1 to 9; unset is 1. */
  tier?: number
  off?: boolean
}

export type ModelRoute = {
  mode: ModelRouteMode
  lines?: ModelRouteLine[]
  /** This model's margin floor in percent; unset follows the settings. */
  min_margin_percent?: number
  /** A user group's own mode and paused lines, on top of the route. */
  group_routes?: Record<string, ModelRouteGroup>
  /** Unset follows the session rules of the system settings. */
  session_mode?: ModelRouteSessionMode
  /** This model's retries; unset follows the routing settings. */
  retry_times?: number
  /** This model's longest wait; unset follows the routing settings. */
  max_wait_seconds?: number
}

export type ModelRouteGroup = {
  mode: ModelRouteMode
  /** Lines this group does not use. */
  off?: number[]
}

export type ModelRouteLineView = {
  channel_id: number
  channel_name: string
  enabled: boolean
  priority: number
  weight: number
  /** Supply cost of the reference request, in the site's price unit. */
  cost?: number
  success: { successes: number; total: number }
  /** Results in each of the last 24 clock hours, oldest first. */
  hourly?: RouteLineHour[]
  /** The user groups the channel serves; requests stay inside their group. */
  groups: string[]
  /** False for a line alone in its groups, which a route cannot affect. */
  routable: boolean
}

/** One clock hour of a line's results; ts is the hour's start in seconds. */
export type RouteLineHour = {
  ts: number
  successes: number
  total: number
  /** Successes of the hour that came with a generation time: tasks. */
  timed?: number
  /** Their generation times added up, in seconds. */
  seconds?: number
  /** The longest of them, in seconds. */
  slowest?: number
}

/** The model's price and line costs at one priced option, such as 720p. */
export type ModelRouteSpec = {
  /** The option values; empty when no option changes the price. */
  label: string
  /** Sale price before the group ratio, in the site's price unit. */
  price?: number
  /** Supply cost by channel id. */
  costs: Record<string, number>
  /**
   * For a video card model at an option it offers: the cards one request
   * takes, and what they bring in at the least a card is sold for.
   */
  cards?: number
  card_charge?: number
}

export type ModelRouteView = {
  model_name: string
  route: ModelRoute
  specs?: ModelRouteSpec[]
  /** Price ratio of each user group the lines serve. */
  group_ratios?: Record<string, number>
  /**
   * Nobody pays for the model from the balance: its margins are those of its
   * video cards, the same for every user group.
   */
  cards_alone?: boolean
  /** Requests the margin floor refused in the last 24 hours. */
  refusals_24h?: number
  cost_example?: string
  lines: ModelRouteLineView[]
  /**
   * For each user group two or more lines serve: channel ids in the order
   * attempts use them, one list per attempt.
   */
  orders: { group: string; order: number[][] }[]
}

/** Routing and model auto pause settings shared by every model. */
export type ModelRouteSettings = {
  /** Further channels a failed request tries after the first attempt. */
  retry_times: number
  /** How far back success rates and success-first routes look. */
  success_window_minutes: number
  /** Least margin a routed model's request may earn on its line; 0 is off. */
  min_margin_percent: number
  /** Margin refusals of one model in an hour that alert Feishu; 0 is off. */
  margin_alert_per_hour: number
  /** Cost-first, weighted and tiered: success rate under which a line goes last; 0 is off. */
  success_floor_percent: number
  /** Attempts a line needs in the window before the success floor applies. */
  success_floor_min_requests: number
  /** Cost-first: lines this close to the cheapest go by success rate. */
  cost_tolerance_percent: number
  /** Share of ranked routes' requests that start on a backup line; 0 is off. */
  backup_share_percent: number
  /** Seconds after which a request stops retrying; 0 is unlimited. */
  max_wait_seconds: number
  breaker_enabled: boolean
  breaker_failure_threshold: number
  breaker_min_minutes: number
  breaker_reset_minutes: number
  breaker_min_users: number
  breaker_slow_failure_threshold: number
  breaker_slow_min_users: number
  breaker_slow_min_minutes: number
  breaker_slow_reset_minutes: number
  breaker_pause_minutes: number
  breaker_takedown_hint_hours: number
  breaker_notify_enabled: boolean
}

/** One supplier line behind a model on the model list. Admin only. */
export type ModelLineView = {
  channel_id: number
  channel_name: string
  enabled: boolean
  groups: string[]
  /** The name the supplier knows the model by. */
  upstream_model: string
  /** Supply cost of the reference request, in the site's price unit. */
  cost?: number
  success: { successes: number; total: number }
  /** A paused line takes none of the model's requests. */
  paused: boolean
  /** The paused line turns back on once the supplier reports the model healthy. */
  resume_when_healthy: boolean
  /** The supplier reports model health, so the line can be paused until it recovers. */
  health_reported: boolean
  /** The attempt the line gets now inside its groups, from 1; 0 when it does not serve. */
  position: number
  /**
   * Whether a request of one of the line's groups can pick another enabled
   * line instead. A line alone in its groups, such as a channel opened for
   * one customer group, is not routed and cannot be paused.
   */
  routable: boolean
}

export type ModelLinesView = {
  mode: ModelRouteMode
  lines: ModelLineView[]
}

/** One merged model name and what the merge changed. */
export type ModelMerge = {
  sources: string[]
  channels: number[]
  hidden?: string[]
  price_from?: string
  created_metadata?: boolean
  created_at: number
}

export type ModelMergeLine = {
  channel_id: number
  channel_name: string
  enabled: boolean
  /** The selected models this channel serves. */
  sources: string[]
  /** Names of the supplier plugins that run them on this channel. */
  plugins: string[]
  /** The channel already lists the merged name. */
  serves: boolean
  /** The channel can serve the merged name. */
  ready: boolean
  /** Why a line is not ready. */
  reason?: 'plugin' | 'not_plugin'
}

export type ModelMergeSource = {
  model_name: string
  display_name?: string
  has_metadata: boolean
  /** The model has one price of its own to copy. */
  priced: boolean
  /** Ready suppliers that price does not work for. */
  misfit: string[]
}

export type ModelMergePreview = {
  target: string
  target_error?: 'empty' | 'invalid' | 'source'
  target_priced: boolean
  target_has_metadata: boolean
  sources: ModelMergeSource[]
  lines: ModelMergeLine[]
  missing_plugins: string[]
}

export type ModelMergeRequest = {
  target: string
  sources: string[]
  price_from?: string
  metadata_from?: string
  hide_sources?: boolean
}

/**
 * One model's price for a partner, set once at the margin: its expression or
 * fixed price, and what the admin changed tiers or the fixed price by since,
 * in USD per unit.
 */
export type PartnerPrice = {
  base_expr?: string
  base_price?: number
  tiers?: Record<string, TierMarkup> | null
  per_request?: number
}

/**
 * A large customer's group: each model priced once at the margin over its
 * supply price and kept, never earning less than the margin afterwards.
 */
export type PartnerPricing = {
  /** The minimum share of the customer's price kept as profit, 0 to 0.9. */
  margin: number
  /** The group whose channels the customer's keys use. */
  channel_group: string
  /** Models first priced at their own margin; empty once they are priced. */
  models?: Record<string, number>
  /** The prices set for the customer, by model. */
  prices?: Record<string, PartnerPrice>
  /** Models left out of margin pricing, charged the standard price. */
  standard_models?: string[]
  /** Only models with a price or an own margin are priced; the rest, new ones included, pay the standard price. */
  standard_by_default?: boolean
  /** Models with their own minimum margin, in place of the group's. */
  floors?: Record<string, number>
}

export type PartnerPricingReport = {
  groups: Record<string, PartnerPricing>
  group_names: string[]
  /** Users in each group; a group with none is left out. */
  user_counts?: Record<string, number>
  /** The models on sale in each group, as its pricing list shows them. */
  live_models?: Record<string, string[]>
  /** Models whose price is still their supply price plus a markup. */
  supply: Record<string, OnboardingMarkup>
  price_factor: number
}
