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
/** A model a landing page covers, as the server lists it. */
export interface LandingModel {
  id: string
  href: string
  name: string
  summary: string
}

export interface LandingLink {
  href: string
  label: string
}

/** The index a landing page belongs to: /video-api or /image-api. */
export type LandingKind = 'video' | 'image'

/** One model family landing page; the server writes its copy. */
export interface LandingPage {
  slug: string
  name: string
  kind: LandingKind
  title: string
  description: string
  intro: string
  highlights: string[]
  sections: { heading: string; body: string }[]
  faq: { question: string; answer: string }[]
  href: string
  models: LandingModel[]
  related: LandingLink[]
  sample: string
  /** The same page in the other language, if it has one. */
  alternate?: string
}

/** The language of a landing page: English, or Japanese under /ja. */
export type LandingLang = 'en' | 'ja'

export interface LandingHub {
  title: string
  description: string
  pages: LandingPage[]
  alternate?: string
}
