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
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  closestFrameRatio,
  withFirstFrameRatio,
} from '../lib/first-frame-ratio'

const REQUEST = {
  model: 'seedance-2.5-card',
  prompt: 'a lake',
  seconds: 15,
  resolution: '480p',
}

/** Stands in for the browser's image loading. */
function imagesOf(size: { width: number; height: number } | null) {
  const loaded: string[] = []
  vi.stubGlobal(
    'Image',
    class extends EventTarget {
      naturalWidth = size?.width ?? 0
      naturalHeight = size?.height ?? 0
      set src(url: string) {
        loaded.push(url)
        queueMicrotask(() =>
          this.dispatchEvent(new Event(size ? 'load' : 'error'))
        )
      }
    }
  )
  return loaded
}

afterEach(() => vi.unstubAllGlobals())

describe('closestFrameRatio', () => {
  it.each([
    [1920, 1080, '16:9'],
    [1080, 1920, '9:16'],
    [1024, 1024, '1:1'],
    [1200, 1600, '3:4'],
    [1500, 1000, '4:3'],
    [2560, 1080, '21:9'],
    [400, 2000, '9:16'],
  ])('%d x %d is %s', (width, height, ratio) => {
    expect(closestFrameRatio(width, height)).toBe(ratio)
  })
})

describe('withFirstFrameRatio', () => {
  const framed = { ...REQUEST, first_image_url: 'https://site.example/f.png' }

  it('adds the shape of the first frame when the ratio is automatic', async () => {
    imagesOf({ width: 1080, height: 1920 })
    expect(await withFirstFrameRatio(framed)).toEqual({
      ...framed,
      first_image_ratio: '9:16',
    })
  })

  it('leaves a chosen ratio and an order without a first frame alone', async () => {
    const loaded = imagesOf({ width: 1080, height: 1920 })
    const chosen = { ...framed, ratio: '1:1' }
    expect(await withFirstFrameRatio(chosen)).toBe(chosen)
    expect(await withFirstFrameRatio(REQUEST)).toBe(REQUEST)
    expect(loaded).toEqual([])
  })

  it('sends the order without a shape when the image cannot be read', async () => {
    imagesOf(null)
    expect(await withFirstFrameRatio(framed)).toBe(framed)
  })
})
