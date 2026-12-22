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

import type {
  DiagnosisRules,
  ModelDiagnosis,
  RepriceProposal,
} from './lib/diagnosis'
import type {
  GetModelsParams,
  GetModelsResponse,
  GetModelResponse,
  GetVendorsResponse,
  GetVendorResponse,
  Model,
  Vendor,
  SearchModelsParams,
  SyncUpstreamResponse,
  PreviewUpstreamDiffResponse,
  MissingModelsResponse,
  OnboardingOverviewResponse,
  OnboardingDraft,
  DescriptionLLMConfig,
  PartnerPricing,
  PartnerPricingReport,
  TierMarkup,
  UpstreamApplyMarkup,
  UpstreamCostRise,
  UpstreamGoneLine,
  UpstreamPriceReportResponse,
  PrefillGroupsResponse,
  SyncLocale,
  SyncSource,
  MetadataSyncRequest,
  DeploymentSettingsResponse,
  ListDeploymentsResponse,
  ModelRoute,
  ModelRouteView,
  ModelLinesView,
  ModelRouteSettings,
  ModelMerge,
  ModelMergePreview,
  ModelMergeRequest,
} from './types'

// ============================================================================
// Model CRUD Operations
// ============================================================================

/**
 * Get paginated list of models
 */
export async function getModels(
  params: GetModelsParams = {}
): Promise<GetModelsResponse> {
  const res = await api.get('/api/models/', { params })
  return res.data
}

/**
 * Search models with filters
 */
export async function searchModels(
  params: SearchModelsParams
): Promise<GetModelsResponse> {
  const res = await api.get('/api/models/search', { params })
  return res.data
}

/**
 * Get single model by ID
 */
export async function getModel(id: number): Promise<GetModelResponse> {
  const res = await api.get(`/api/models/${id}`)
  return res.data
}

/**
 * Create new model
 */
export async function createModel(
  data: Partial<Model>
): Promise<{ success: boolean; message?: string; data?: Model }> {
  const res = await api.post('/api/models/', data, {
    skipBusinessError: true,
    skipErrorHandler: true,
  })
  return res.data
}

/**
 * Update existing model
 */
export async function updateModel(
  data: Partial<Model> & { id: number }
): Promise<{ success: boolean; message?: string; data?: Model }> {
  const res = await api.put('/api/models/', data, {
    skipBusinessError: true,
    skipErrorHandler: true,
  })
  return res.data
}

/**
 * Update model status only
 */
export async function updateModelStatus(
  id: number,
  status: number,
  unavailableReason = ''
): Promise<{ success: boolean; message?: string }> {
  const res = await api.put('/api/models/?status_only=true', {
    id,
    status,
    unavailable_reason: unavailableReason,
  })
  return res.data
}

/**
 * Delete model
 */
export async function deleteModel(
  id: number,
  removeFromChannels = false,
  removePricing = false
): Promise<{ success: boolean; message?: string; data: ModelDeleteResult }> {
  const res = await api.delete(`/api/models/${id}`, {
    params: {
      remove_from_channels: removeFromChannels,
      remove_pricing: removePricing,
    },
  })
  return res.data
}

// ============================================================================
// Vendor Management
// ============================================================================

/**
 * Get paginated list of vendors
 */
export async function getVendors(params?: {
  p?: number
  page_size?: number
}): Promise<GetVendorsResponse> {
  const res = await api.get('/api/vendors/', {
    params: params || { page_size: 1000 },
  })
  return res.data
}

/**
 * Search vendors
 */
export async function searchVendors(params: {
  association?: string
  keyword?: string
  p?: number
  page_size?: number
}): Promise<GetVendorsResponse> {
  const res = await api.get('/api/vendors/search', { params })
  return res.data
}

/**
 * Get single vendor by ID
 */
export async function getVendor(id: number): Promise<GetVendorResponse> {
  const res = await api.get(`/api/vendors/${id}`)
  return res.data
}

/**
 * Create new vendor
 */
export async function createVendor(
  data: Partial<Vendor>
): Promise<{ success: boolean; message?: string; data?: Vendor }> {
  const res = await api.post('/api/vendors/', data)
  return res.data
}

/**
 * Update existing vendor
 */
export async function updateVendor(
  data: Partial<Vendor> & { id: number }
): Promise<{ success: boolean; message?: string; data?: Vendor }> {
  const res = await api.put('/api/vendors/', data)
  return res.data
}

/**
 * Delete vendor
 */
export async function deleteVendor(
  id: number
): Promise<{ success: boolean; message?: string }> {
  const res = await api.delete(`/api/vendors/${id}`)
  return res.data
}

// ============================================================================
// Sync Operations
// ============================================================================

/**
 * Sync upstream models (missing only or with overwrite)
 */
export async function syncUpstream(
  params: MetadataSyncRequest
): Promise<SyncUpstreamResponse> {
  const res = await api.post('/api/models/sync_upstream', params)
  return res.data
}

/**
 * Preview upstream diff
 */
export async function previewUpstreamDiff(params?: {
  locale?: SyncLocale
  source?: SyncSource
}): Promise<PreviewUpstreamDiffResponse> {
  const searchParams = new URLSearchParams()
  if (params?.locale) {
    searchParams.set('locale', params.locale)
  }
  if (params?.source) {
    searchParams.set('source', params.source)
  }
  const queryString = searchParams.toString()
  const url = queryString
    ? `/api/models/sync_upstream/preview?${queryString}`
    : '/api/models/sync_upstream/preview'
  const res = await api.get(url)
  return res.data
}

// ============================================================================
// Utility Operations
// ============================================================================

/**
 * Get missing models (used but not configured)
 */
export async function getMissingModels(): Promise<MissingModelsResponse> {
  const res = await api.get('/api/models/missing')
  return res.data
}

/**
 * Get pending upstream and configured models for the onboarding workbench
 */
export async function getModelOnboarding(): Promise<OnboardingOverviewResponse> {
  const res = await api.get('/api/models/onboarding')
  return res.data
}

/**
 * Add, ignore or remove upstream-changed models on one channel
 */
export async function applyChannelUpstreamModels(request: {
  id: number
  add_models?: string[]
  ignore_models?: string[]
  remove_models?: string[]
}): Promise<{ success: boolean; message?: string }> {
  const res = await api.post('/api/channel/upstream_updates/apply', request)
  return res.data
}

/**
 * Set models aside on the onboarding workbench, or restore them
 */
export async function setOnboardingIgnored(request: {
  model_names: string[]
  ignored: boolean
}): Promise<{ success: boolean; message?: string }> {
  const res = await api.post('/api/models/onboarding/ignore', request)
  return res.data
}

/**
 * Every model served by two or more channels, with its route and lines
 */
export async function getModelRoutes(): Promise<{
  success: boolean
  message?: string
  data?: ModelRouteView[]
}> {
  const res = await api.get('/api/models/routes')
  return res.data
}

/**
 * Save one model's route; the default mode removes it
 */
export async function setModelRoute(
  request: ModelRoute & { model_name: string }
): Promise<{ success: boolean; message?: string }> {
  const res = await api.put('/api/models/routes', request)
  return res.data
}

type ModelDiagnosisResponse = {
  success: boolean
  message?: string
  data?: ModelDiagnosis
}

/**
 * The open and ignored issues of the last model check
 */
export async function getModelDiagnosis(): Promise<ModelDiagnosisResponse> {
  const res = await api.get('/api/models/diagnosis')
  return res.data
}

/**
 * Check every model now
 */
export async function checkModelDiagnosis(): Promise<ModelDiagnosisResponse> {
  const res = await api.post('/api/models/diagnosis/check')
  return res.data
}

/**
 * Hide an issue for some hours (0 until its data changes), or show it again
 */
export async function ignoreModelIssue(request: {
  id: number
  hours?: number
  restore?: boolean
}): Promise<ModelDiagnosisResponse> {
  const res = await api.post('/api/models/diagnosis/ignore', request)
  return res.data
}

/**
 * Save the rules issues are judged by, and check again
 */
export async function updateDiagnosisRules(
  rules: DiagnosisRules
): Promise<ModelDiagnosisResponse> {
  const res = await api.put('/api/models/diagnosis/rules', rules)
  return res.data
}

/**
 * Set or, with null, clear the margin floor of one model in percent
 */
export async function setModelMarginFloor(request: {
  model_name: string
  percent: number | null
}): Promise<ModelDiagnosisResponse> {
  const res = await api.put('/api/models/diagnosis/floor', request)
  return res.data
}

/**
 * The price adjustment that lifts a model to its margin floor, not saved
 */
export async function previewModelReprice(modelName: string): Promise<{
  success: boolean
  message?: string
  data?: RepriceProposal
}> {
  const res = await api.get('/api/models/diagnosis/reprice', {
    params: { model_name: modelName },
  })
  return res.data
}

/**
 * Every merged model name with the models it took over
 */
export async function getModelMerges(): Promise<{
  success: boolean
  message?: string
  data?: Record<string, ModelMerge>
}> {
  const res = await api.get('/api/models/merges')
  return res.data
}

/**
 * The supplier lines behind each named model, with cost, recent results and
 * order. Admin only: it shows supply prices.
 */
export async function getModelLines(names: string[]): Promise<{
  success: boolean
  message?: string
  data?: Record<string, ModelLinesView>
}> {
  const params = new URLSearchParams(names.map((name) => ['model', name]))
  const res = await api.get('/api/models/lines', { params })
  return res.data
}

/**
 * The routing and model auto pause settings
 */
export async function getModelRouteSettings(): Promise<{
  success: boolean
  message?: string
  data?: ModelRouteSettings
}> {
  const res = await api.get('/api/models/route-settings')
  return res.data
}

/**
 * Save the routing and model auto pause settings
 */
export async function updateModelRouteSettings(
  settings: ModelRouteSettings
): Promise<{ success: boolean; message?: string; data?: ModelRouteSettings }> {
  const res = await api.put('/api/models/route-settings', settings)
  return res.data
}

/**
 * Stop or resume one supplier line of a model without touching its channel
 */
export async function pauseModelLine(request: {
  model_name: string
  channel_id: number
  paused: boolean
  /** With paused: turn the line back on once the supplier reports the model healthy. */
  resume_when_healthy?: boolean
}): Promise<{ success: boolean; message?: string }> {
  const res = await api.post('/api/models/lines/pause', request)
  return res.data
}

/**
 * Take a model off one channel
 */
export async function removeModelLine(request: {
  model_name: string
  channel_id: number
}): Promise<{ success: boolean; message?: string }> {
  const res = await api.post('/api/models/lines/remove', request)
  return res.data
}

/**
 * Which supplier lines can serve a merged name, without changing anything
 */
export async function previewModelMerge(request: ModelMergeRequest): Promise<{
  success: boolean
  message?: string
  data?: ModelMergePreview
}> {
  const res = await api.post('/api/models/merges/preview', request)
  return res.data
}

/**
 * Put one model name on the supplier lines of the selected models
 */
export async function mergeModels(
  request: ModelMergeRequest
): Promise<{ success: boolean; message?: string; data?: ModelMerge }> {
  const res = await api.post('/api/models/merges', request)
  return res.data
}

/**
 * Undo a merge: the name leaves its lines and the old names are listed again
 */
export async function splitModel(
  target: string
): Promise<{ success: boolean; message?: string }> {
  const res = await api.post('/api/models/merges/split', { target })
  return res.data
}

/**
 * Last upstream pricing check, without fetching again
 */
export async function getUpstreamPrices(): Promise<UpstreamPriceReportResponse> {
  const res = await api.get('/api/models/onboarding/upstream_prices')
  return res.data
}

/**
 * Supplier lines whose cost rose or whose model the supplier dropped, both
 * waiting for review, and the models they cover
 */
export async function getUpstreamCostRises(): Promise<{
  success: boolean
  message?: string
  data?: {
    rises: UpstreamCostRise[]
    gone: UpstreamGoneLine[]
    models: string[]
  }
}> {
  const res = await api.get('/api/models/onboarding/upstream_prices/cost_rises')
  return res.data
}

/**
 * Fetch every watched channel's upstream pricing and diff it with the
 * baseline; given models limit the fetch to the channels that carry them
 */
export async function checkUpstreamPrices(
  modelNames?: string[]
): Promise<UpstreamPriceReportResponse> {
  const res = await api.post(
    '/api/models/onboarding/upstream_prices/check',
    modelNames?.length ? { model_names: modelNames } : undefined
  )
  return res.data
}

/**
 * Accept the latest upstream prices as the new baseline
 */
export async function acknowledgeUpstreamPrices(request: {
  channel_id?: number
  model_names?: string[]
  group_ratio?: boolean
}): Promise<UpstreamPriceReportResponse> {
  const res = await api.post(
    '/api/models/onboarding/upstream_prices/acknowledge',
    request
  )
  return res.data
}

/**
 * Stop selling a model through supplier lines that no longer offer it: it
 * leaves those channels while another line serves it, otherwise the model is
 * taken down whole (hidden, off every channel, charged price removed)
 */
export async function takeDownUpstreamModel(request: {
  model_name: string
  channel_id?: number
  channel_ids?: number[]
}): Promise<UpstreamPriceReportResponse> {
  const res = await api.post(
    '/api/models/onboarding/upstream_prices/takedown',
    request
  )
  return res.data
}

/**
 * Handle a line whose supplier reports the model down: the line is paused
 * while another line serves the model, otherwise the model's status becomes
 * temporarily unavailable
 */
export async function markUpstreamUnavailable(request: {
  model_name: string
  channel_id: number
}): Promise<UpstreamPriceReportResponse> {
  const res = await api.post(
    '/api/models/onboarding/upstream_prices/unavailable',
    request
  )
  return res.data
}

/**
 * A model's description and, when the description LLM is set up, a version
 * rewritten for the options that are no longer sold
 */
export async function suggestWithdrawnDescription(modelName: string): Promise<{
  success: boolean
  message?: string
  data?: { description: string; suggestion: string }
}> {
  const res = await api.post(
    '/api/models/onboarding/upstream_prices/withdrawn_description',
    { model_name: modelName }
  )
  return res.data
}

/**
 * Save the description confirmed after options were withdrawn
 */
export async function saveWithdrawnDescription(request: {
  model_name: string
  description: string
}): Promise<{ success: boolean; message?: string }> {
  const res = await api.put(
    '/api/models/onboarding/upstream_prices/withdrawn_description',
    request
  )
  return res.data
}

/**
 * Set one model's price to its latest upstream price
 */
export async function applyUpstreamPrice(request: {
  model_name: string
  /** Replaces the saved adjustments; absent keeps them. */
  markup?: UpstreamApplyMarkup
  /** The supplier line to price from; absent takes the compared one. */
  channel_id?: number
}): Promise<UpstreamPriceReportResponse> {
  const res = await api.post(
    '/api/models/onboarding/upstream_prices/apply',
    request
  )
  return res.data
}

/**
 * Set or clear the markups of one model: per-second tiers of an expression
 * price (no tiers clears), or one per-request amount of a fixed price (0
 * clears)
 */
export async function setPriceMarkup(request: {
  model_name: string
  tiers?: Record<string, TierMarkup>
  per_request?: number
}): Promise<UpstreamPriceReportResponse> {
  const res = await api.put(
    '/api/models/onboarding/upstream_prices/markup',
    request
  )
  return res.data
}

/**
 * Store or clear (empty token) the supplier access token of one channel
 */
export async function setUpstreamPricingToken(request: {
  channel_id: number
  token: string
}): Promise<{ success: boolean; message?: string }> {
  const res = await api.put(
    '/api/models/onboarding/upstream_prices/token',
    request
  )
  return res.data
}

/**
 * Queue one run that detects upstream models, checks supplier prices,
 * adapts task plugins and drafts metadata; returns the system task to follow
 */
export async function startOnboardingSync(): Promise<{
  success: boolean
  message?: string
  data?: { task_id: string; status: string; created: boolean }
}> {
  const res = await api.post('/api/models/onboarding/upstream_prices/sync')
  return res.data
}

/**
 * Prepare one model's metadata draft again
 */
export async function draftOnboardingModel(modelName: string): Promise<{
  success: boolean
  message?: string
  data?: OnboardingDraft
}> {
  const res = await api.post('/api/models/onboarding/upstream_prices/draft', {
    model_name: modelName,
  })
  return res.data
}

/**
 * Read one model's description live from its supplier
 */
export async function fetchSupplierDescription(modelName: string): Promise<{
  success: boolean
  message?: string
  data?: {
    description: string
    channel_name?: string
    prices_removed?: boolean
  }
}> {
  const res = await api.post(
    '/api/models/onboarding/upstream_prices/description',
    { model_name: modelName }
  )
  return res.data
}

/**
 * The chat endpoint that polishes draft descriptions; the key is never returned
 */
export async function getDescriptionLLM(): Promise<{
  success: boolean
  message?: string
  data?: DescriptionLLMConfig
}> {
  const res = await api.get(
    '/api/models/onboarding/upstream_prices/description_llm'
  )
  return res.data
}

/**
 * Save the chat endpoint; omit api_key to keep the stored one
 */
export async function setDescriptionLLM(request: {
  base_url: string
  model: string
  api_key?: string
}): Promise<{
  success: boolean
  message?: string
  data?: DescriptionLLMConfig
}> {
  const res = await api.put(
    '/api/models/onboarding/upstream_prices/description_llm',
    request
  )
  return res.data
}

/**
 * List the models the chat endpoint offers; omit api_key to use the stored one
 */
export async function listDescriptionLLMModels(request: {
  base_url: string
  api_key?: string
}): Promise<{
  success: boolean
  message?: string
  data?: string[]
}> {
  const res = await api.post(
    '/api/models/onboarding/upstream_prices/description_llm/models',
    request
  )
  return res.data
}

/**
 * Queue an upstream model check across every enabled channel
 */
export async function detectAllChannelUpstreamModels(): Promise<{
  success: boolean
  message?: string
}> {
  const res = await api.post('/api/channel/upstream_updates/detect_all')
  return res.data
}

/**
 * Get prefill groups
 */
export async function getPrefillGroups(
  type?: 'model' | 'tag' | 'endpoint'
): Promise<PrefillGroupsResponse> {
  const res = await api.get('/api/prefill_group', {
    params: type ? { type } : undefined,
  })
  return res.data
}

/**
 * Create prefill group
 */
export async function createPrefillGroup(data: {
  name: string
  type: 'model' | 'tag' | 'endpoint'
  items: string | string[]
  description?: string
}): Promise<{ success: boolean; message?: string }> {
  const res = await api.post('/api/prefill_group', data)
  return res.data
}

/**
 * Update prefill group
 */
export async function updatePrefillGroup(data: {
  id: number
  type?: 'model' | 'tag' | 'endpoint'
  name?: string
  items?: string | string[]
  description?: string
}): Promise<{ success: boolean; message?: string }> {
  const res = await api.put('/api/prefill_group', data)
  return res.data
}

/**
 * Delete prefill group
 */
export async function deletePrefillGroup(
  id: number
): Promise<{ success: boolean; message?: string }> {
  const res = await api.delete(`/api/prefill_group/${id}`)
  return res.data
}

// ============================================================================
// Deployment Operations
// ============================================================================

/**
 * Get deployment settings (io.net config)
 */
export async function getDeploymentSettings(): Promise<DeploymentSettingsResponse> {
  const res = await api.get('/api/deployments/settings')
  return res.data
}

/**
 * Test deployment connection
 */
export async function testDeploymentConnection(): Promise<{
  success: boolean
  message?: string
}> {
  const config = { skipErrorHandler: true } as unknown as Parameters<
    typeof api.post
  >[2]
  const res = await api.post(
    '/api/deployments/settings/test-connection',
    {},
    config
  )
  return res.data
}

/**
 * Test deployment connection with optional api_key (allow test before saving)
 */
export async function testDeploymentConnectionWithKey(
  apiKey?: string
): Promise<{
  success: boolean
  message?: string
}> {
  const payload =
    typeof apiKey === 'string' && apiKey.trim()
      ? { api_key: apiKey.trim() }
      : {}
  const config = { skipErrorHandler: true } as unknown as Parameters<
    typeof api.post
  >[2]
  const res = await api.post(
    '/api/deployments/settings/test-connection',
    payload,
    config
  )
  return res.data
}

/**
 * List deployments
 */
export async function listDeployments(params: {
  p?: number
  page_size?: number
  status?: string
}): Promise<ListDeploymentsResponse> {
  const res = await api.get('/api/deployments/', { params })
  return res.data
}

/**
 * Search deployments (keyword + status)
 *
 * Backend exposes a dedicated `/api/deployments/search` route that supports
 * filtering by keyword (and status). Use this when keyword is provided.
 */
export async function searchDeployments(params: {
  p?: number
  page_size?: number
  status?: string
  keyword?: string
}): Promise<ListDeploymentsResponse> {
  const res = await api.get('/api/deployments/search', { params })
  return res.data
}

/**
 * Get deployment details
 */
export async function getDeployment(id: string | number): Promise<{
  success: boolean
  message?: string
  data?: Record<string, unknown>
}> {
  const res = await api.get(`/api/deployments/${id}`)
  return res.data
}

/**
 * List deployment containers
 */
export async function listDeploymentContainers(
  deploymentId: string | number
): Promise<{
  success: boolean
  message?: string
  data?: {
    total?: number
    containers?: Array<Record<string, unknown>>
  }
}> {
  const res = await api.get(`/api/deployments/${deploymentId}/containers`)
  return res.data
}

/**
 * Get single container details
 */
export async function getDeploymentContainerDetails(
  deploymentId: string | number,
  containerId: string
): Promise<{
  success: boolean
  message?: string
  data?: Record<string, unknown>
}> {
  const res = await api.get(
    `/api/deployments/${deploymentId}/containers/${encodeURIComponent(containerId)}`
  )
  return res.data
}

/**
 * Delete deployment
 */
export async function deleteDeployment(
  id: string | number
): Promise<{ success: boolean; message?: string }> {
  const res = await api.delete(`/api/deployments/${id}`)
  return res.data
}

/**
 * Get deployment logs (raw)
 */
export async function getDeploymentLogs(
  deploymentId: string | number,
  params: {
    container_id: string
    stream?: 'stdout' | 'stderr' | 'all' | string
    level?: string
    cursor?: string
    limit?: number
    follow?: boolean
    start_time?: string
    end_time?: string
  }
): Promise<{ success: boolean; message?: string; data?: string }> {
  const res = await api.get(`/api/deployments/${deploymentId}/logs`, { params })
  return res.data
}

/**
 * Get hardware types for deployment
 */
export async function getHardwareTypes(): Promise<{
  success: boolean
  data?: { hardware_types?: Array<Record<string, unknown>> }
}> {
  const res = await api.get('/api/deployments/hardware-types')
  return res.data
}

/**
 * Get locations for deployment
 */
export async function getDeploymentLocations(): Promise<{
  success: boolean
  message?: string
  data?: { locations?: Array<Record<string, unknown>>; total?: number }
}> {
  const res = await api.get('/api/deployments/locations')
  return res.data
}

/**
 * Get available replicas
 */
export async function getAvailableReplicas(params: {
  hardware_id: string
  gpu_count: number
}): Promise<{
  success: boolean
  data?: { replicas?: Array<Record<string, unknown>> }
}> {
  const res = await api.get('/api/deployments/available-replicas', { params })
  return res.data
}

/**
 * Estimate deployment price
 */
export async function estimatePrice(params: {
  location_ids: Array<string | number>
  hardware_id: string | number
  gpus_per_container: number
  duration_hours: number
  replica_count: number
  currency?: string
}): Promise<{
  success: boolean
  message?: string
  data?: Record<string, unknown>
}> {
  const locationIds = (params.location_ids || [])
    .map((x) => Number(x))
    .filter((n) => Number.isInteger(n) && n > 0)
  const hardwareId = Number(params.hardware_id)
  const duration = Number(params.duration_hours)
  const gpus = Number(params.gpus_per_container)
  const replicaCount = Number(params.replica_count)
  const currency =
    typeof params.currency === 'string' && params.currency.trim()
      ? params.currency.trim().toLowerCase()
      : 'usdc'

  const payload = {
    location_ids: locationIds,
    hardware_id: hardwareId,
    gpus_per_container: gpus,
    duration_hours: duration,
    replica_count: replicaCount,
    currency,
    duration_type: 'hour',
    duration_qty: duration,
    hardware_qty: gpus,
  }

  const res = await api.post('/api/deployments/price-estimation', payload)
  return res.data
}

/**
 * Create deployment
 */
export async function createDeployment(data: {
  resource_private_name: string
  duration_hours: number
  gpus_per_container: number
  hardware_id: number
  location_ids: number[]
  container_config: {
    replica_count: number
    env_variables?: Record<string, string>
    secret_env_variables?: Record<string, string>
    entrypoint?: string[]
    traffic_port?: number
    args?: string[]
  }
  registry_config: {
    image_url: string
    registry_username?: string
    registry_secret?: string
  }
}): Promise<{
  success: boolean
  message?: string
  data?: Record<string, unknown>
}> {
  const res = await api.post('/api/deployments/', data)
  return res.data
}

/**
 * Update deployment configuration
 */
export async function updateDeployment(
  id: string | number,
  data: {
    env_variables?: Record<string, string>
    secret_env_variables?: Record<string, string>
    entrypoint?: string[]
    traffic_port?: number | null
    image_url?: string
    registry_username?: string
    registry_secret?: string
    args?: string[]
    command?: string
  }
): Promise<{
  success: boolean
  message?: string
  data?: Record<string, unknown>
}> {
  const payload: Record<string, unknown> = { ...data }
  if (data.traffic_port === null) {
    delete payload.traffic_port
  }
  const res = await api.put(`/api/deployments/${id}`, payload)
  return res.data
}

/**
 * Update deployment name
 */
export async function updateDeploymentName(
  id: string | number,
  name: string
): Promise<{
  success: boolean
  message?: string
  data?: Record<string, unknown>
}> {
  const res = await api.put(`/api/deployments/${id}/name`, { name })
  return res.data
}

/**
 * Extend deployment duration
 */
export async function extendDeployment(
  id: string | number,
  durationHours: number
): Promise<{
  success: boolean
  message?: string
  data?: Record<string, unknown>
}> {
  const res = await api.post(`/api/deployments/${id}/extend`, {
    duration_hours: durationHours,
  })
  return res.data
}

/**
 * Check cluster name availability
 */
export async function checkClusterNameAvailability(name: string): Promise<{
  success: boolean
  message?: string
  data?: { available?: boolean; name?: string }
}> {
  const res = await api.get('/api/deployments/check-name', {
    params: { name },
  })
  return res.data
}

export interface ModelDeleteResult {
  deleted_count: number
  updated_channels: number
}

export async function deleteModels(
  modelIds: number[],
  removeFromChannels = false,
  removePricing = false
): Promise<{ success: boolean; message?: string; data: ModelDeleteResult }> {
  const res = await api.post('/api/models/delete', {
    model_ids: modelIds,
    remove_from_channels: removeFromChannels,
    remove_pricing: removePricing,
  })
  return res.data
}

/** Margin-priced partner groups and the supply prices they are priced on. */
export async function getPartnerPricing(): Promise<{
  success: boolean
  message?: string
  data?: PartnerPricingReport
}> {
  const res = await api.get('/api/models/partner_pricing')
  return res.data
}

/**
 * Add, change or (with null pricing) remove one margin-priced group.
 * previous is the pricing the change was made from, null when adding: the
 * server refuses it if the group's pricing changed elsewhere meanwhile.
 */
export async function setPartnerPricing(
  group: string,
  pricing: PartnerPricing | null,
  previous: PartnerPricing | null
): Promise<{
  success: boolean
  message?: string
  data?: PartnerPricingReport
}> {
  const res = await api.put('/api/models/partner_pricing', {
    group,
    pricing,
    previous,
  })
  return res.data
}
