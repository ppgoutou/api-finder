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
import { lexer, type Token } from 'marked'

import type { DocSection } from '../types'

/** A subheading inside a section, linked from the page navigation. */
export interface DocHeading {
  id: string
  title: string
}

/** A top-level Markdown token; subheadings carry the anchor they render with. */
export interface DocProseEntry {
  token: Token
  headingId?: string
}

/** A block of a section; `key` is its place in the section. */
export type DocOutlineBlock =
  | { type: 'code'; key: string; label: string; code: string }
  | { type: 'prose'; key: string; entries: DocProseEntry[] }

export interface DocOutlineSection {
  id: string
  title: string
  blocks: DocOutlineBlock[]
  headings: DocHeading[]
}

/**
 * Parses a section's Markdown once and numbers its subheadings, so the
 * navigation and the prose agree on every anchor. Anchors are
 * `<section id>-<n>`: the same in every language.
 */
export function outlineSection(
  section: DocSection,
  baseUrl: string
): DocOutlineSection {
  const headings: DocHeading[] = []
  const blocks = section.blocks.map((block, index): DocOutlineBlock => {
    const key = `${section.id}-block-${index}`
    if (block.type === 'code') {
      return {
        ...block,
        key,
        code: block.code.replaceAll('{{BASE_URL}}', baseUrl),
      }
    }
    const tokens = lexer(block.text.replaceAll('{{BASE_URL}}', baseUrl))
    const entries = tokens.map((token): DocProseEntry => {
      if (token.type !== 'heading') return { token }
      const headingId = `${section.id}-${headings.length + 1}`
      headings.push({
        id: headingId,
        title: String(token.text).replaceAll(/[`*]/g, ''),
      })
      return { token, headingId }
    })
    return { type: 'prose', key, entries }
  })
  return { id: section.id, title: section.title, blocks, headings }
}
