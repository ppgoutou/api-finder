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
import type { PartnerPricing } from '../types'

/** A margin typed as a percent, as a share; undefined when out of range. */
export function parseMargin(percent: string): number | undefined {
  const value = Number(percent)
  if (percent.trim() === '' || !Number.isFinite(value)) return undefined
  if (value < 0 || value > 90) return undefined
  return Math.round(value * 100) / 10000
}

export const asPercent = (margin: number) =>
  String(Math.round(margin * 10000) / 100)

/** One difference between a saved partner price and its edited copy. */
export type PartnerPricingChange =
  | { kind: 'margin'; from: number; to: number }
  | { kind: 'channel_group'; from: string; to: string }
  /** A model's own margin; undefined means it follows the group's. */
  | { kind: 'model_margin'; model: string; from?: number; to?: number }
  /** A model's own minimum margin; undefined means it follows the group's. */
  | { kind: 'model_floor'; model: string; from?: number; to?: number }
  /** A model's set price changed. */
  | { kind: 'price'; model: string }
  /** standard: the model is now charged the standard price. */
  | { kind: 'standard'; model: string; standard: boolean }
  /** Whether models without a price of their own pay the standard price. */
  | { kind: 'standard_by_default'; to: boolean }

/** What saving `after` over `before` changes, in a stable order. */
export function partnerPricingChanges(
  before: PartnerPricing,
  after: PartnerPricing
): PartnerPricingChange[] {
  const changes: PartnerPricingChange[] = []
  if (before.margin !== after.margin) {
    changes.push({ kind: 'margin', from: before.margin, to: after.margin })
  }
  if (before.channel_group !== after.channel_group) {
    changes.push({
      kind: 'channel_group',
      from: before.channel_group,
      to: after.channel_group,
    })
  }
  if (!!before.standard_by_default !== !!after.standard_by_default) {
    changes.push({
      kind: 'standard_by_default',
      to: !!after.standard_by_default,
    })
  }
  const models = new Set([
    ...Object.keys(before.models ?? {}),
    ...Object.keys(after.models ?? {}),
  ])
  for (const model of [...models].sort()) {
    const from = before.models?.[model]
    const to = after.models?.[model]
    if (from !== to) changes.push({ kind: 'model_margin', model, from, to })
  }
  const floored = new Set([
    ...Object.keys(before.floors ?? {}),
    ...Object.keys(after.floors ?? {}),
  ])
  for (const model of [...floored].sort()) {
    const from = before.floors?.[model]
    const to = after.floors?.[model]
    if (from !== to) changes.push({ kind: 'model_floor', model, from, to })
  }
  const priced = new Set([
    ...Object.keys(before.prices ?? {}),
    ...Object.keys(after.prices ?? {}),
  ])
  for (const model of [...priced].sort()) {
    const from = JSON.stringify(before.prices?.[model] ?? null)
    const to = JSON.stringify(after.prices?.[model] ?? null)
    if (from !== to) changes.push({ kind: 'price', model })
  }
  const wasStandard = new Set(before.standard_models ?? [])
  const isStandard = new Set(after.standard_models ?? [])
  for (const model of [...new Set([...wasStandard, ...isStandard])].sort()) {
    if (wasStandard.has(model) !== isStandard.has(model)) {
      changes.push({ kind: 'standard', model, standard: isStandard.has(model) })
    }
  }
  return changes
}
