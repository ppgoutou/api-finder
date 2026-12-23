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

/** A run of prose in Markdown, or a code sample with a copy button. */
export type DocBlock =
  | { type: 'markdown'; text: string }
  | { type: 'code'; label: string; code: string }

export interface DocSection {
  /** Anchor id, shared by every language so links stay stable. */
  id: string
  title: string
  blocks: DocBlock[]
}

/** A titled run of sections in the page navigation. */
export interface DocGroup {
  title: string
  /** Section ids, in reading order. */
  sections: string[]
}

export interface DocContent {
  title: string
  intro: string
  groups: DocGroup[]
  sections: DocSection[]
  /** How the two products are paid for; only for accounts in the card pool. */
  productsChapter: {
    section: DocSection
    /** Shown in the table of names where a model has none. */
    none: string
    /** What the menu calls the model square, and its name beside video cards. */
    square: readonly [string, string]
  }
}
