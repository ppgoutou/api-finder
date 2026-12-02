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
import { describe, expect, it } from 'vitest'

import { handoffFromMaterials } from '../make-same'

describe('handoffFromMaterials', () => {
  it('loads a video request with its references in reference mode', () => {
    const handoff = handoffFromMaterials(
      {
        prompt: '声音参考@音频1',
        references: [
          { kind: 'audio', url: 'https://m.example/a.wav' },
          { kind: 'image', url: 'https://m.example/b.png' },
        ],
      },
      'magi-2-12s-AM',
      '/v1/videos'
    )
    expect(handoff.kind).toBe('video')
    expect(handoff.draft.model).toBe('magi-2-12s-AM')
    expect(handoff.draft.prompt).toBe('声音参考@音频1')
    expect(handoff.draft.mode).toBe('reference')
    expect(
      handoff.draft.references?.map((asset) => [asset.kind, asset.url])
    ).toEqual([
      ['image', 'https://m.example/b.png'],
      ['audio', 'https://m.example/a.wav'],
    ])
  })

  it('loads first and last frames in frames mode', () => {
    const handoff = handoffFromMaterials(
      {
        prompt: 'p',
        references: [
          { kind: 'first_frame', url: 'https://m.example/1.png' },
          { kind: 'last_frame', url: 'https://m.example/2.png' },
        ],
      },
      'seedance-2.5-YH'
    )
    expect(handoff.draft.mode).toBe('frames')
    expect(handoff.draft.firstFrame?.url).toBe('https://m.example/1.png')
    expect(handoff.draft.lastFrame?.url).toBe('https://m.example/2.png')
  })

  it('sends an image generation request to the image tab', () => {
    const handoff = handoffFromMaterials(
      {
        prompt: 'p',
        references: [{ kind: 'image', url: 'https://m.example/r.png' }],
      },
      'banana-pro',
      '/v1/images/generations'
    )
    expect(handoff.kind).toBe('image')
    expect(handoff.draft.references).toHaveLength(1)
  })

  it('opens a request without references as text', () => {
    expect(handoffFromMaterials({ prompt: 'p' }, 'm').draft.mode).toBe('text')
  })
})
