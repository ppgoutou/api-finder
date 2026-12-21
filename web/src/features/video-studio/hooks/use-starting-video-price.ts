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
import { DEFAULT_DRAFT } from '../constants'
import { fitDraftToModel } from '../lib/draft'
import { useStudioModels } from './use-studio-models'
import { useStudioPricer } from './use-studio-price'

/** The cheapest video the viewer can make, at its settings. */
export interface StartingVideoPrice {
  /** Formatted in the site currency, after the viewer's group discount. */
  label: string
  /** Such as 480P. */
  resolution: string
  seconds: number
}

/**
 * What the viewer's cheapest video costs: each available model at 480p and
 * 5 seconds, or the nearest settings it takes; null while prices load.
 */
export function useStartingVideoPrice(): StartingVideoPrice | null {
  const models = useStudioModels()
  const priceOf = useStudioPricer()
  let cheapest: (StartingVideoPrice & { costUSD: number }) | null = null
  for (const model of models) {
    if (model.unavailable) continue
    const draft = fitDraftToModel(
      { ...DEFAULT_DRAFT, model: model.name, resolution: '480p', seconds: 5 },
      models
    )
    const price = priceOf(draft)
    if (!price || price.costUSD <= 0) continue
    if (cheapest && cheapest.costUSD <= price.costUSD) continue
    cheapest = {
      costUSD: price.costUSD,
      label: price.label,
      resolution: draft.resolution.toUpperCase(),
      seconds: draft.seconds,
    }
  }
  if (!cheapest) return null
  return {
    label: cheapest.label,
    resolution: cheapest.resolution,
    seconds: cheapest.seconds,
  }
}
