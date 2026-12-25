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
import type { TFunction } from 'i18next'

import { formatNumber, formatPercent } from '@/lib/format'

import type { RouteLineHour, TierMarkup } from '../types'

export type IssueSeverity = 'critical' | 'warning' | 'notice' | 'recovering'

export type IssueKind = 'unstable' | 'error' | 'margin' | 'upstream' | 'route'

/** What exactly is wrong, inside its kind. */
export type IssueTopic =
  | 'unstable'
  | 'slow'
  | 'unrecognized'
  | 'customer_error'
  | 'margin'
  | 'card_margin'
  | 'upstream_down'
  | 'upstream_gone'
  | 'cost_rise'
  | 'price_shape'
  | 'no_line'
  | 'single_line'
  | 'no_cost'
  | 'margin_refusal'
  | 'slower_main'

export type IssueLine = {
  channel_id: number
  channel_name: string
  successes: number
  total: number
  median_seconds: number
  paused?: boolean
  enabled: boolean
}

export type IssueReason = { text: string; count: number; ours?: boolean }

export type IssuePrice = {
  tier: string
  field: string
  before: number | null
  after: number | null
}

export type IssueMargin = { group: string; spec: string; margin: number }

/** What one video paid with video cards keeps at one option. */
export type IssueCardMargin = { spec: string; cards: number; margin: number }

/** The figures an issue was judged on; each topic fills its own part. */
export type IssueEvidence = {
  successes: number
  failures: number
  excluded: number
  refused: number
  users: number
  /** The last requests, oldest first, "1" for a success. */
  recent?: string
  recent_minutes?: number
  state?: 'ongoing' | 'new' | 'recovering' | 'few'
  hours?: RouteLineHour[]
  reasons?: IssueReason[]
  samples?: string[]
  supplier_samples?: string[]
  wallet_cause?: boolean
  lines?: IssueLine[]
  median_seconds?: number
  usual_seconds?: number
  upstream_model?: string
  upstream_state?: string
  other_lines: number
  prices?: IssuePrice[]
  margins?: IssueMargin[]
  /** A video card model's margins on its cards, lowest last. */
  card_margins?: IssueCardMargin[]
  /** Card orders under the floor are refused. */
  stops_at_loss?: boolean
  floor?: number
  routed?: boolean
  assumed_cost?: boolean
  can_reprice?: boolean
  max_raise?: number
  user_text?: { key: string; params?: Record<string, unknown> }
  count?: number
}

export type ModelIssue = {
  id: number
  kind: IssueKind
  topic: IssueTopic
  detail: string
  model_name: string
  channel_id: number
  channel_name: string
  severity: IssueSeverity
  status: 'open' | 'ignored'
  first_seen_at: number
  last_seen_at: number
  ignored_until: number
  evidence: IssueEvidence
}

/** What an administrator can change about how issues are judged. */
export type DiagnosisRules = {
  success_percent: number
  min_failures: number
  recent_requests: number
  recovered_run: number
  margin_below_points: number
  margin_near_points: number
  customer_errors: number
}

export type ModelDiagnosis = {
  issues: ModelIssue[]
  check: { at: number; failed: boolean; error?: string }
  rules: DiagnosisRules & { margin_floors?: Record<string, number> | null }
  default_rules: DiagnosisRules
  /** The routing settings' margin floor, as a fraction. */
  margin_floor: number
  check_every_minutes: number
}

export type RepriceRow = {
  spec: string
  group: string
  price_before: number
  price_after: number
  margin_before: number
  margin_after: number
}

/** The price adjustment that lifts a model to its margin floor. */
export type RepriceProposal = {
  model_name: string
  floor: number
  tiers: Record<string, TierMarkup>
  per_request: number
  rows: RepriceRow[]
}

export const ISSUE_SEVERITIES: readonly IssueSeverity[] = [
  'critical',
  'warning',
  'notice',
  'recovering',
]

export const ISSUE_KINDS: readonly IssueKind[] = [
  'unstable',
  'error',
  'margin',
  'upstream',
  'route',
]

export function severityLabel(severity: IssueSeverity, t: TFunction): string {
  switch (severity) {
    case 'critical':
      return t('Serious')
    case 'warning':
      return t('Warning')
    case 'notice':
      return t('Hint')
    default:
      return t('Recovering')
  }
}

export const SEVERITY_BADGE = {
  critical: 'danger',
  warning: 'warning',
  notice: 'info',
  recovering: 'success',
} as const

export function kindLabel(kind: IssueKind, t: TFunction): string {
  switch (kind) {
    case 'unstable':
      return t('Unstable')
    case 'error':
      return t('Error texts')
    case 'margin':
      return t('Low margin')
    case 'upstream':
      return t('Takedowns and price changes')
    default:
      return t('Routing problems')
  }
}

export function openIssues(issues: ModelIssue[] | undefined): ModelIssue[] {
  return (issues ?? []).filter((issue) => issue.status === 'open')
}

/** What the tab badge counts: open issues someone should act on. */
export function urgentIssueCount(issues: ModelIssue[] | undefined): number {
  return openIssues(issues).filter(
    (issue) => issue.severity === 'critical' || issue.severity === 'warning'
  ).length
}

/** The lines that take the model's requests now, besides the issue's own. */
export function otherActiveLines(issue: ModelIssue): IssueLine[] {
  return (issue.evidence.lines ?? []).filter(
    (line) =>
      line.enabled && !line.paused && line.channel_id !== issue.channel_id
  )
}

export function recentCounts(recent: string | undefined) {
  const total = recent?.length ?? 0
  const successes = [...(recent ?? '')].filter((c) => c === '1').length
  return { successes, total }
}

/** A share of a whole in percent, with one decimal at most. */
export function percentText(part: number, whole: number): string {
  if (whole <= 0) return '—'
  return formatPercent(Math.round((part / whole) * 1000) / 10)
}

export function marginText(margin: number): string {
  return formatPercent(Math.round(margin * 1000) / 10)
}

export function minutesText(seconds: number, t: TFunction): string {
  if (seconds < 60) return t('{{seconds}}s', { seconds })
  if (seconds >= 2 * 60 * 60) {
    return t('{{count}} hours', { count: Math.round(seconds / 3600) })
  }
  return t('{{minutes}} min', {
    minutes: formatNumber(Math.round(seconds / 60)),
  })
}

export function lowestMargin(issue: ModelIssue): IssueMargin | undefined {
  return issue.evidence.margins?.at(-1)
}

export function lowestCardMargin(
  issue: ModelIssue
): IssueCardMargin | undefined {
  return issue.evidence.card_margins?.at(-1)
}
