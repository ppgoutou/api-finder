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
// ----------------------------------------------------------------------------
// Pricing Types
// ----------------------------------------------------------------------------

export type PricingVendor = {
  id: number
  name: string
  icon?: string
  description?: string
}

/** Highlight label an administrator can put on a model card. */
export type PricingModelBadge =
  | 'recommended'
  | 'hot'
  | 'new'
  | 'stable'
  | 'beta'

/** Administrator-defined pricing page category; models are in display order. */
export type PricingCategory = {
  id: string
  name: string
  description?: string
  models: string[]
  /** Card badges keyed by model name, for models of this category. */
  badges?: Record<string, PricingModelBadge[]>
  /**
   * Display-only official price its models show when they have none of their
   * own. Only the administrator option holds it; the public list leaves it out.
   */
  official_price_expr?: string
  /** Official price table its models show when they have none of their own. */
  official_price?: OfficialPriceTable
  /**
   * Official price tables of single models of this category, keyed by model
   * name; such a model shows its table instead of the category's.
   */
  model_official_prices?: Record<string, OfficialPriceTable>
}

/**
 * A display-only official price entered the way the pricing page shows it, in
 * USD before any group ratio. A video model shows the rows of its options. A
 * video row may also carry the vendor's own CNY list price, which interfaces
 * showing CNY display instead of converting the USD price.
 */
export type OfficialPriceTable =
  | {
      kind: 'video'
      rows: {
        option: string
        second: number
        reference_second?: number
        second_cny?: number
        reference_second_cny?: number
      }[]
    }
  | {
      kind: 'token'
      input: number
      output: number
      cache_read?: number
      cache_write?: number
    }

export type BillingUsageUnit = 'second' | 'count' | 'token' | 'credit'

export type BillingUsageFieldSchema = {
  type?: 'number' | 'boolean'
  unit?: BillingUsageUnit
  unitLabel?: string | Record<string, string>
  enum?: string[]
  enumLabels?: Record<string, string | Record<string, string>>
  description?: string | Record<string, string>
}

export type BillingUsageSchema = Record<string, BillingUsageFieldSchema>

export type BillingUsageExample = {
  label: string
  facts: Record<string, string | number>
}

export type BillingPluginVariant = {
  plugin_key: string
  plugin_name: string
  icon?: string
  billing_expr: string
  billing_mode?: 'ratio' | 'tiered_expr'
  billing_usage_schema: BillingUsageSchema
  billing_usage_examples?: BillingUsageExample[]
}

export type PricingModel = {
  billing_plugin_variants?: BillingPluginVariant[]
  id: number
  model_name: string
  /** Name shown to visitors; API calls use model_name. */
  display_name?: string
  description?: string
  /** The description with every language, before `description` is localized. */
  description_blocks?: string
  icon?: string
  vendor_id?: number
  vendor_name?: string
  vendor_icon?: string
  vendor_description?: string
  quota_type: number
  model_ratio: number
  completion_ratio: number
  model_price?: number
  cache_ratio?: number | null
  create_cache_ratio?: number | null
  image_ratio?: number | null
  audio_ratio?: number | null
  audio_completion_ratio?: number | null
  enable_groups: string[]
  tags?: string
  supported_endpoint_types?: string[]
  key?: string
  group_ratio?: Record<string, number>
  /** Billing mode (e.g. "tiered_expr") used to flag dynamic pricing */
  billing_mode?: string
  /** Raw expression describing dynamic / tiered billing */
  billing_expr?: string
  /** Display-only vendor price in the billing expression language; never charged. */
  official_price_expr?: string
  /** Official price table inherited from the model's pricing category. */
  official_price?: OfficialPriceTable
  /** Task-plugin usage facts and their billing units. */
  billing_usage_schema?: BillingUsageSchema
  /** Display-only labeled usage vectors for pricing examples. */
  billing_usage_examples?: BillingUsageExample[]
  /** What the serving task plugin says the model can generate. */
  model_limits?: ModelLimits
  /** Longest prompt, in Unicode characters, a task plugin model accepts. */
  prompt_max_length?: number
  /** Listed but refusing new requests, such as when the supplier is out of stock. */
  unavailable?: boolean
  /** Administrator note shown while the model is unavailable. */
  unavailable_reason?: string
  /**
   * The viewer gets this model for video cards alone, at the resolutions
   * listed. Its price is withheld, except from administrators.
   */
  video_card?: { resolutions: string[] }
  /** Pricing version returned by backend, useful for cache busting */
  pricing_version?: string
  /**
   * Optional model metadata fields reserved for backend-provided catalog data.
   * Keep them data-driven; do not synthesize display values on the client.
   */
  context_length?: number
  max_output_tokens?: number
  knowledge_cutoff?: string
  release_date?: string
  parameter_count?: string
  input_modalities?: Modality[]
  output_modalities?: Modality[]
  capabilities?: ModelCapability[]
}

/** A way a video request may start, as a task plugin declares it. */
export type ModelLimitMode =
  | 'text'
  | 'first_frame'
  | 'first_last_frame'
  | 'reference'

/**
 * Generation limits a task plugin declares for a model: whole-second duration
 * range, optionally the only lengths inside it, W:H aspect ratios, the most
 * reference images, videos and audio clips one request takes, and the ways a
 * request may start (every way when unset).
 */
export type ModelLimits = {
  minDuration?: number
  maxDuration?: number
  durations?: number[]
  ratios?: string[]
  maxReferenceImages?: number
  maxReferenceVideos?: number
  maxReferenceAudios?: number
  modes?: ModelLimitMode[]
}

/** Input/output modalities supported by a model. */
export type Modality = 'text' | 'image' | 'audio' | 'video' | 'file'

/** Functional capabilities a model exposes. */
export type ModelCapability =
  | 'function_calling'
  | 'streaming'
  | 'vision'
  | 'json_mode'
  | 'structured_output'
  | 'reasoning'
  | 'tools'
  | 'system_prompt'
  | 'web_search'
  | 'code_interpreter'
  | 'caching'
  | 'embeddings'

export type PricingData = {
  success: boolean
  message?: string
  data: PricingModel[]
  vendors: PricingVendor[]
  categories?: PricingCategory[]
  group_ratio: Record<string, number>
  usable_group: Record<string, { desc: string; ratio: number }>
  supported_endpoint: Record<string, string>
  auto_groups: string[]
}

export type TokenUnit = 'M' | 'K'
export type PriceType =
  | 'input'
  | 'output'
  | 'cache'
  | 'create_cache'
  | 'image'
  | 'audio_input'
  | 'audio_output'
export type QuotaType = 0 | 1 // 0: token-based, 1: per-request
