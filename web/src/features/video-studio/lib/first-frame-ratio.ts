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
import type { VideoTaskRequest } from '../types'

/** Shapes every supplier that needs one takes. */
const FRAME_RATIOS = ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'] as const

/** An image that has not loaded by then goes without its shape. */
const MEASURE_TIMEOUT_MS = 4000

/** The offered ratio closest to an image's own shape. */
export function closestFrameRatio(width: number, height: number): string {
  const shape = Math.log(width / height)
  const distance = (ratio: string) => {
    const [w, h] = ratio.split(':').map(Number)
    return Math.abs(Math.log(w / h) - shape)
  }
  return FRAME_RATIOS.reduce((best, ratio) =>
    distance(ratio) < distance(best) ? ratio : best
  )
}

function measureImage(
  url: string
): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const image = new Image()
    const timer = setTimeout(() => resolve(null), MEASURE_TIMEOUT_MS)
    const finish = (size: { width: number; height: number } | null) => {
      clearTimeout(timer)
      resolve(size)
    }
    image.addEventListener('load', () =>
      finish(
        image.naturalWidth > 0 && image.naturalHeight > 0
          ? { width: image.naturalWidth, height: image.naturalHeight }
          : null
      )
    )
    image.addEventListener('error', () => finish(null))
    image.src = url
  })
}

/**
 * Adds the shape of the first frame to a request that leaves the ratio to the
 * model. Most suppliers follow the picture by themselves; the ones that insist
 * on a ratio read it from here, so the picture is not cropped to a default.
 */
export async function withFirstFrameRatio(
  request: VideoTaskRequest
): Promise<VideoTaskRequest> {
  if (request.ratio || !request.first_image_url) return request
  const size = await measureImage(request.first_image_url)
  if (!size) return request
  return {
    ...request,
    first_image_ratio: closestFrameRatio(size.width, size.height),
  }
}
