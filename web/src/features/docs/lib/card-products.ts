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
import { modelDisplayName } from '@/features/pricing/lib/model-helpers'
import type { PricingModel } from '@/features/pricing/types'
import type { VideoCardPoolItem } from '@/features/video-cards/api'
import { officialModelName } from '@/features/video-cards/lib/model-card-art'

import type { DocContent } from '../types'

/** Where the chapter's text takes the table of model names. */
const NAMES_PLACEHOLDER = '{{CARD_MODEL_NAMES}}'

/**
 * Markdown rows naming each model of the card pool in requests, beside the
 * names of the standard models sold under the same official name. The pool
 * changes often, so the rows always come from what is on offer.
 */
export function cardModelRows(
  pool: readonly VideoCardPoolItem[],
  models: readonly PricingModel[],
  none: string
): string {
  const inPool = new Set(pool.map((item) => item.model))
  const rows = new Map<string, { standard: string[]; cards: string[] }>()
  for (const model of models) {
    if (!inPool.has(model.model_name)) continue
    const name = officialModelName(modelDisplayName(model))
    const row = rows.get(name) ?? { standard: [], cards: [] }
    row.cards.push(model.model_name)
    rows.set(name, row)
  }
  for (const model of models) {
    if (inPool.has(model.model_name)) continue
    rows
      .get(officialModelName(modelDisplayName(model)))
      ?.standard.push(model.model_name)
  }
  const code = (names: string[]) =>
    names.length > 0 ? names.map((name) => `\`${name}\``).join(', ') : none
  return [...rows]
    .map(([name, row]) => `| ${name} | ${code(row.standard)} | ${code(row.cards)} |`)
    .join('\n')
}

/**
 * The docs with the chapter on the two products, after authentication, and the
 * model square under the name these accounts see in the menu.
 */
export function withProductsChapter(
  content: DocContent,
  pool: readonly VideoCardPoolItem[],
  models: readonly PricingModel[]
): DocContent {
  const chapter = content.productsChapter
  const rows = cardModelRows(pool, models, chapter.none)
  const section = {
    ...chapter.section,
    blocks: chapter.section.blocks.map((block) =>
      block.type === 'markdown'
        ? { ...block, text: block.text.replace(NAMES_PLACEHOLDER, rows) }
        : block
    ),
  }
  const at = content.sections.findIndex((item) => item.id === 'authentication')
  return {
    ...content,
    groups: content.groups.map((group) =>
      group.sections.includes('authentication')
        ? { ...group, sections: [...group.sections, section.id] }
        : group
    ),
    sections: [
      ...content.sections.slice(0, at + 1),
      section,
      ...content.sections.slice(at + 1),
    ].map((item) => ({
      ...item,
      blocks: item.blocks.map((block) =>
        block.type === 'markdown'
          ? { ...block, text: block.text.replaceAll(...chapter.square) }
          : block
      ),
    })),
  }
}
