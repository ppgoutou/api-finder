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

/** X account a visitor follows to open the kit. */
export const KIT_X_HANDLE = 'APIfinder_AI'
export const KIT_X_PROFILE_URL = `https://x.com/${KIT_X_HANDLE}`

/**
 * How far the user got: 0 nothing yet, 1 post verified, 2 follow confirmed,
 * 3 kit opened. The server decides each step.
 */
export type KitStage = 0 | 1 | 2 | 3

export interface KitState {
  stage: KitStage
  /** The verified post, canonical x.com link. */
  post?: string
  profile_opened: boolean
  /** Guide steps the user checked off. */
  done: string[]
}

/** What the creation page loads for a step's prompt. */
export interface KitStudioPreset {
  kind: 'video' | 'image'
  model: string
  mode?: 'text' | 'image' | 'frames' | 'reference'
  ratio?: string
}

/** A short clip or still showing what a step makes. */
export interface KitExample {
  type: 'video' | 'image'
  src: string
  poster?: string
}

export interface KitLesson {
  id: string
  title: string
  body: string
  tool?: string
  prompt?: string
  studio?: KitStudioPreset
  example?: KitExample
}

/** One video format with its own steps; the first is the default. */
export interface KitTemplate {
  id: string
  title: string
  summary: string
  lessons: KitLesson[]
}

export interface KitGuideData {
  templates: KitTemplate[]
  tips: string[]
}
