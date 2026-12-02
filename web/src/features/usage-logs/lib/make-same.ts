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
import { restoredAssets } from '@/features/video-studio/lib/draft'
import type { StudioDraft } from '@/features/video-studio/types'
import type { StudioHandoff } from '@/stores/studio-handoff-store'

import type { RequestMaterials } from '../types'

/**
 * A logged generation request as a work for the creation page, to make the
 * same piece again: its model, prompt and reference files. The page fits
 * the model and settings to what the signed-in user can use.
 */
export function handoffFromMaterials(
  materials: RequestMaterials,
  model: string,
  requestPath = ''
): StudioHandoff {
  const references = materials.references ?? []
  const urlsOf = (...kinds: string[]) =>
    references
      .filter((reference) => kinds.includes(reference.kind))
      .map((reference) => reference.url)
  const draft: Partial<StudioDraft> = {
    prompt: materials.prompt ?? '',
    ...(model ? { model } : {}),
  }
  if (requestPath.includes('/images')) {
    return {
      kind: 'image',
      draft: {
        ...draft,
        references: restoredAssets(
          'image',
          urlsOf('image', 'first_frame', 'last_frame', 'file')
        ),
      },
      size: '',
    }
  }
  const [firstFrame] = restoredAssets('image', urlsOf('first_frame'))
  if (firstFrame) {
    const [lastFrame] = restoredAssets('image', urlsOf('last_frame'))
    return {
      kind: 'video',
      draft: {
        ...draft,
        mode: lastFrame ? 'frames' : 'image',
        firstFrame,
        lastFrame,
        references: [],
      },
    }
  }
  const restored = [
    ...restoredAssets('image', urlsOf('image', 'last_frame')),
    ...restoredAssets('video', urlsOf('video')),
    ...restoredAssets('audio', urlsOf('audio')),
  ]
  return {
    kind: 'video',
    draft: {
      ...draft,
      mode: restored.length ? 'reference' : 'text',
      references: restored,
    },
  }
}
