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
import type { TimeGranularity } from '@/lib/time'

// ============================================================================
// Quota & Usage Data Types
// ============================================================================

export interface QuotaDataItem {
  id?: number
  user_id?: number
  username?: string
  model_name?: string
  created_at: number
  token_used?: number
  count?: number
  quota?: number
}

export interface FlowQuotaDataItem {
  user_id?: number
  username?: string
  node_name?: string
  use_group?: string
  token_id?: number
  token_name?: string
  channel_id?: number
  channel_name?: string
  model_name?: string
  token_used?: number
  count?: number
  quota?: number
}

export type FlowMetric = 'quota' | 'tokens' | 'requests'

export type FlowOverflowMode = 'aggregate' | 'hide'

export type FlowRole = 'user' | 'admin' | 'root'

export type FlowNodeKind =
  | 'user'
  | 'node'
  | 'token'
  | 'group'
  | 'model'
  | 'channel'

export interface FlowNodeFilter {
  kind: FlowNodeKind
  id: string
}

export interface FlowLinkSelection {
  source: string
  target: string
}

export interface FlowBuildOptions {
  role?: FlowRole
  selectedUsers?: string[]
  selectedNodes?: FlowNodeFilter[]
  activeNode?: FlowNodeFilter
  activeLink?: FlowLinkSelection
  colorPalette?: readonly string[]
  visibleStages?: FlowNodeKind[]
  topNodeLimit?: number
  overflowMode?: FlowOverflowMode
  // When true, sensitive node labels (users, tokens, nodes, groups, channels)
  // are partially masked in the rendered graph while keeping node identity so
  // the Sankey shape stays intact.
  maskSensitive?: boolean
  // Resolves the label for a token whose record no longer exists (deleted).
  // Lets the caller inject a localized string such as "Deleted (123)".
  deletedTokenLabel?: (tokenId: number) => string
  otherNodeLabel?: (kind: FlowNodeKind) => string
}

export interface DashboardFlowNode {
  id: string
  label: string
  kind: FlowNodeKind
  value: number
  requests: number
  quota: number
  tokens: number
  color: string
  colorKey: string
  highlighted?: boolean
  dimmed?: boolean
}

export interface DashboardFlowLink {
  source: string
  target: string
  value: number
  requests: number
  quota: number
  tokens: number
  sourceLabel: string
  targetLabel: string
  color: string
  linkColor: string
  linkAlpha: number
  hoverColor: string
  colorKey: string
  share: number
  highlighted?: boolean
  dimmed?: boolean
}

export interface DashboardFlowGraph {
  nodes: DashboardFlowNode[]
  links: DashboardFlowLink[]
}

export interface FlowUserFilterOption {
  value: string
  label: string
  valueLabel: string
  valueRaw: number
  color: string
}

export interface FlowNodeFilterOption {
  kind: FlowNodeKind
  value: string
  label: string
  valueLabel: string
  valueRaw: number
  color: string
}

export interface FlowFilterOptions {
  users: FlowUserFilterOption[]
  nodes: FlowNodeFilterOption[]
}

export interface FlowSummary {
  quota: number
  tokens: number
  requests: number
}

export interface ProcessedFlowData {
  summary: FlowSummary
  flow: DashboardFlowGraph
  filterOptions: FlowFilterOptions
}

// ============================================================================
// Dashboard Filter Types
// ============================================================================

export interface DashboardFilters {
  start_timestamp?: Date
  end_timestamp?: Date
  time_granularity?: TimeGranularity
  username?: string
}

export type ConsumptionDistributionChartType = 'bar' | 'area'

export type ModelAnalyticsChartTab = 'trend' | 'proportion' | 'top'

export interface DashboardChartPreferences {
  consumptionDistributionChart: ConsumptionDistributionChartType
  modelAnalyticsChart: ModelAnalyticsChartTab
  defaultTimeRangeDays: number
  defaultTimeGranularity: TimeGranularity
}

// User analytics selections are held by the dashboard parent so they survive
// switching between dashboard sub-sections, matching the model/flow filters.
export interface UserChartsFilters {
  timeGranularity: TimeGranularity
  selectedRange: number
  topUserLimit: number
}

// ============================================================================
// API Info Types
// ============================================================================

export interface ApiInfoItem {
  url: string
  route: string
  description: string
  color: string
}

// ============================================================================
// Chart Types
// ============================================================================

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type VChartSpec = Record<string, any>

export interface ProcessedChartData {
  spec_pie: VChartSpec
  spec_line: VChartSpec
  spec_area: VChartSpec
  spec_model_line: VChartSpec
  spec_rank_bar: VChartSpec
  totalQuotaDisplay: string
  totalCountDisplay: string
}

export interface ProcessedUserChartData {
  spec_user_rank: VChartSpec
  spec_user_trend: VChartSpec
}

// ============================================================================
// Announcement Types
// ============================================================================

export interface AnnouncementItem {
  id?: number
  content: string
  publishDate?: string
  type?: 'default' | 'ongoing' | 'success' | 'warning' | 'error'
  extra?: string
}

// ============================================================================
// Business dashboard (/api/data/ops)
// ============================================================================

export interface OpsPeriodStats {
  topup_quota: number
  topup_orders: number
  refund_quota: number
  refund_orders: number
  disputed_orders: number
  closed_orders: number
  new_users: number
  payers: number
  new_payers: number
  active_users: number
  used_quota: number
  other_credit_quota: number
  test_credit_quota: number
  registered_payers: number
  repeat_payers: number
  /** Codes redeemed in the period, when the channel filter includes them. */
  redemptions: number
  redemption_quota: number
  task_success: number
  task_failure: number
  /** How long successful tasks took from submission to completion; 0 without any. */
  task_avg_seconds: number
  task_median_seconds: number
}

export interface OpsWallet {
  topup_quota: number
  all_channels_quota: number
  /** Usage without the quota held by tasks that have not finished. */
  used_quota: number
  pending_task_quota: number
  /** Every positive wallet balance. */
  balance_quota: number
  /** The part of balance_quota that came from top-ups, codes and test credit. */
  prepaid_unspent_quota: number
  negative_users: number
  negative_quota: number
  other_credit: {
    redemption_quota: number
    rebate_quota: number
    checkin_quota: number
  }
  recent_used_quota: number
  recent_used_seconds: number
  test_credit: {
    granted_quota: number
    used_quota: number
    users: number
    /** Taken back from wallets when grants expired unspent. */
    expired_quota?: number
    used_up_users: number
    paid_after_users: number
  }
}

export interface OpsChannelStats {
  channel: string
  total_quota: number
  topup_quota: number
  topup_orders: number
  pending: number
  overdue: number
  closed_orders: number
  failed_orders: number
  expired_orders: number
  refund_orders: number
  disputed_orders: number
}

export interface OpsTrendDay {
  date: string
  topups: Record<string, number>
  used_quota: number
  new_users: number
  active_users: number
  new_payers: number
  task_success: number
  task_failure: number
}

export interface OpsModelUsage {
  model_name: string
  count: number
  quota: number
}

export interface OpsModelPerf {
  model_name: string
  requests: number
  successes: number
  avg_latency_ms: number
  avg_ttft_ms: number
}

export interface OpsUpstream {
  channel_id: number
  name: string
  quota: number
  cost_quota: number
  /** Whether the supplier's charges were read: ok, no_token or error. */
  cost_status: 'ok' | 'no_token' | 'error' | ''
  cost_error?: string
  count: number
  balance: number
  balance_updated_time: number
  task_success: number
  task_failure: number
  /**
   * What users were charged on the channel in each of the last seven
   * 24-hour spans, oldest first; null without usage.
   */
  recent_daily_quota: number[] | null
  /** The same for the last hour, net of refunds. */
  recent_hour_quota: number
  /** Supplier cost added up from task charges, for suppliers without logs. */
  task_cost_quota: number
  /** Tasks that carried a charge, and tasks priced at the same ratio. */
  task_cost_charged: number
  task_cost_estimated: number
  /** Cost at the supply price on the billing logs, the revenue they cover, and the rest estimated at the same ratio. */
  supply_cost_quota: number
  supply_covered_quota: number
  supply_estimated_quota: number
  /** Where cost_quota came from: what the supplier reported, else the supply price. */
  cost_source?: 'supply' | 'supplier' | 'tasks'
}

export interface OpsTopUser {
  user_id: number
  username: string
  quota: number
  balance: number
  last_used_at: number
}

export interface OpsFunnel {
  registered: number
  active: number
  paid: number
  repeat: number
}

export interface OpsSource {
  method: 'google' | 'direct'
  invited: boolean
  users: number
  payers: number
  quota: number
}

export interface OpsInviter {
  user_id: number
  username: string
  invited: number
  payers: number
  quota: number
}

export interface OpsTopupTier {
  /** Upper bound in USD; 0 for the open-ended top tier. */
  max_usd: number
  first_orders: number
  repeat_orders: number
  first_quota: number
  repeat_quota: number
}

export interface OpsModelDuration {
  model_name: string
  tasks: number
  p50_seconds: number
  p90_seconds: number
}

/** One supplier account shared by every enabled channel on its host. */
export interface OpsSupplierBalance {
  host: string
  /** The supplier's brand, read from its channel names. */
  name?: string
  channels: { id: number; name: string }[]
  /** How the balance is read; empty when no reader is set up. */
  source: 'monitor' | 'new_api' | ''
  /** The balance as the supplier holds it. */
  amount?: number
  currency?: 'CNY' | 'USD'
  /** The balance in the site's internal dollars. */
  balance_usd?: number
  error?: string
}

export interface OpsSupplierBalances {
  suppliers: OpsSupplierBalance[]
  checked_at: number
}

export interface OpsDashboardData {
  current: OpsPeriodStats
  previous: OpsPeriodStats
  wallet: OpsWallet
  users: {
    registered: number
    total_payers: number
    repeat_payers: number
    dormant: number
  }
  pending: { pending: number; overdue: number }
  channels: OpsChannelStats[]
  trend: OpsTrendDay[]
  models: OpsModelUsage[]
  model_perf: OpsModelPerf[]
  tasks: {
    success: number
    failure: number
    in_progress: number
    queued: number
    fail_reasons: { reason: string; count: number }[]
  }
  upstream: OpsUpstream[]
  top_users: OpsTopUser[]
  alerts: {
    overdue_orders: number
    usdt_exceptions: number
    disputed_orders: number
    low_balance_channels: number
  }
  /** Figures of the present moment, which no period changes. */
  live: { tasks_in_progress: number; tasks_queued: number }
  funnel: OpsFunnel
  sources: OpsSource[]
  inviters: OpsInviter[]
  topup_tiers: OpsTopupTier[]
  model_durations: OpsModelDuration[]
}

/** Running tasks of one model that report the same progress. */
export interface LiveProgressCount {
  progress: number
  count: number
  /** How many of them have run longer than five minutes. */
  overdue: number
}

export interface LiveTaskModel {
  /** Empty when the task names no model. */
  model_name: string
  queued: number
  running: number
  overdue: number
  progress: LiveProgressCount[]
}

/** The task state right now, plus the results of today's tasks. */
export interface LiveTasks {
  now: number
  queued: number
  running: number
  overdue: number
  queued_longest_seconds: number
  success: number
  failure: number
  models: LiveTaskModel[]
  /** 24 hours, oldest first, by the hour a task was created. */
  hours: { start: number; success: number; failure: number }[]
}

export interface LiveUsageRow {
  name: string
  channel_id?: number
  count: number
  quota: number
}

/** What users were billed today, net of refunds, and the last 24 hours. */
export interface LiveUsage {
  now: number
  quota: number
  count: number
  rpm: number
  tpm: number
  models: LiveUsageRow[]
  channels: LiveUsageRow[]
  /** 24 hours, oldest first; start is the hour's first second. */
  hours: { start: number; count: number }[]
}

export interface LiveFailureGroup {
  category?: string
  channel_id?: number
  name?: string
  count: number
}

export interface LiveFailures {
  total: number
  categories: LiveFailureGroup[]
  channels: LiveFailureGroup[]
}
