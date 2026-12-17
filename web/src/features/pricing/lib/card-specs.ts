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
import type { TFunction } from 'i18next'

import type { PricingModel } from '../types'
import { getModelDurationRange, type VideoPricing } from './video-pricing'

/**
 * One short fact about what a model takes or makes, shown as a tag on its
 * card in place of the long description.
 */
export type CardSpecTag = {
  key: string
  label: string
  /** `mode` marks a way to start a request; `charge` an input that costs more. */
  tone: 'neutral' | 'mode' | 'charge'
  /** What the input costs, opened from a `charge` tag. */
  tip?: string
  /** Every value a summarized tag stands for, such as each aspect ratio. */
  title?: string
}

/** The ratios a video model must offer to read as "All ratios". */
const COMMON_VIDEO_RATIOS = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9']
/** The ratios an image model must offer to read as "All ratios". */
const COMMON_IMAGE_RATIOS = ['1:1', '16:9', '9:16', '4:3', '3:4']
/** Up to this many ratios are listed by name; more are counted. */
const LISTED_RATIOS = 3

/**
 * The card tags of a video or image model, from the limits its task plugin
 * declares and the reference media its billing charges for. Models that
 * declare no limits get none, and keep their description instead.
 */
export function getCardSpecTags(
  model: Pick<Partial<PricingModel>, 'model_limits'>,
  kind: 'video' | 'image',
  videoPricing: VideoPricing | null | undefined,
  t: TFunction
): CardSpecTag[] {
  const limits = model.model_limits
  if (!limits) return []
  const tags: CardSpecTag[] = []

  const duration = getModelDurationRange(model)
  if (kind === 'video' && duration) {
    tags.push({
      key: 'duration',
      tone: 'neutral',
      label:
        duration[0] === duration[1]
          ? t('{{seconds}} s', { seconds: duration[0] })
          : t('{{min}}–{{max}} s', { min: duration[0], max: duration[1] }),
    })
  }

  const ratios = limits.ratios ?? []
  if (ratios.length > 0) {
    const common = kind === 'video' ? COMMON_VIDEO_RATIOS : COMMON_IMAGE_RATIOS
    let label = t('{{number}} ratios', { number: ratios.length })
    if (common.every((ratio) => ratios.includes(ratio))) {
      label = t('All ratios')
    } else if (ratios.length <= LISTED_RATIOS) {
      label = ratios.join(' / ')
    }
    tags.push({
      key: 'ratios',
      tone: 'neutral',
      label,
      title: ratios.join(' / '),
    })
  }

  const images = limits.maxReferenceImages ?? 0
  const videos = limits.maxReferenceVideos ?? 0
  const audios = limits.maxReferenceAudios ?? 0
  if (kind === 'image') {
    tags.push({ key: 'text', tone: 'mode', label: t('Text to image') })
    if (images > 0) {
      tags.push({ key: 'edit', tone: 'mode', label: t('Image to image') })
    }
  } else {
    const modes =
      limits.modes ??
      (images + videos + audios > 0 ? ['text', 'reference'] : ['text'])
    const modeLabels: Record<string, string> = {
      text: t('Text to video'),
      reference: t('Reference generation'),
      first_frame: t('First frame'),
      first_last_frame: t('First and last frame'),
    }
    for (const mode of modes) {
      tags.push({ key: `mode-${mode}`, tone: 'mode', label: modeLabels[mode] })
    }
  }

  const rows = videoPricing?.rows ?? []
  const imageRow = rows.find((row) => row.inputImagePrice !== undefined)
  const videoRow = rows.find((row) => row.inputVideoSecondPrice !== undefined)
  if (images > 0) {
    let tip: string | undefined
    if (imageRow?.freeInputImages) {
      tip = t(
        'The first {{number}} reference images are free; each one after that costs extra.',
        { number: imageRow.freeInputImages }
      )
    } else if (imageRow) {
      tip = t('Each reference image costs extra.')
    }
    tags.push({
      key: 'ref-images',
      tone: tip ? 'charge' : 'neutral',
      label: t('Ref images {{number}}', { number: images }),
      tip,
    })
  }
  if (videos > 0) {
    let tip: string | undefined
    if (videoRow && videoRow.inputVideoSecondPrice === videoRow.secondPrice) {
      tip = t(
        'Reference videos are billed by the second too: their length is added to the length you generate, at the price of the chosen resolution. For example, 10 s generated + a 5 s reference = 15 s billed.'
      )
    } else if (videoRow) {
      tip = t(
        'Reference videos are billed by the second, on top of the length you generate.'
      )
    } else if (videoPricing?.hasReferencePricing) {
      tip = t(
        'Orders with a reference video are priced separately; see the details page.'
      )
    }
    tags.push({
      key: 'ref-videos',
      tone: tip ? 'charge' : 'neutral',
      label: t('Ref videos {{number}}', { number: videos }),
      tip,
    })
  }
  if (audios > 0) {
    tags.push({
      key: 'ref-audios',
      tone: 'neutral',
      label: t('Ref audio {{number}}', { number: audios }),
    })
  }
  return tags
}
