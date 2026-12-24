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
import { evaluateBillingExpression } from '@/features/pricing/lib/billing-expression/runtime'
import { groupModelsByCategory } from '@/features/pricing/lib/categories'
import { modelDisplayName } from '@/features/pricing/lib/model-helpers'
import {
  RESERVED_REFERENCE_VIDEO_SECONDS,
  VIDEO_TOKENS_PER_SECOND,
  getModelDurationRange,
  getPerVideoPricing,
  getTokenVideoPricing,
  getVideoPricing,
} from '@/features/pricing/lib/video-pricing'
import type {
  BillingUsageFieldSchema,
  BillingUsageSchema,
  ModelLimitMode,
  PricingCategory,
  PricingModel,
} from '@/features/pricing/types'

import {
  DEFAULT_STUDIO_DURATION,
  DEFAULT_STUDIO_RATIOS,
  REFERENCE_LIMITS,
  REFERENCE_TOKEN_NAMES,
  STUDIO_MODES,
  STUDIO_RATIOS,
  type StudioModel,
  type StudioModelAvailability,
} from '../constants'
import type {
  AssetKind,
  StudioAsset,
  StudioDraft,
  StudioMode,
  StudioRatio,
  VideoTaskRequest,
} from '../types'

/** Canvas mode of each mode a task plugin may declare. */
const DECLARED_MODES: Readonly<Record<ModelLimitMode, StudioMode>> = {
  text: 'text',
  first_frame: 'image',
  first_last_frame: 'frames',
  reference: 'reference',
}

/**
 * Models of the public pricing list that the canvas can submit: video models
 * priced per output second, per video or per video token by resolution, in
 * pricing list order.
 */
export function studioModelsFromPricing(
  models: readonly PricingModel[]
): StudioModel[] {
  return models.flatMap((model) => {
    const pricing =
      getVideoPricing(model) ??
      getPerVideoPricing(model) ??
      getTokenVideoPricing(model)
    let resolutions = model.video_card?.resolutions
    if (!resolutions) {
      resolutions =
        pricing?.optionField === 'resolution'
          ? pricing.rows.map((row) => row.option)
          : expressionPricedResolutions(model)
    }
    if (resolutions.length === 0) return []
    const declaredRatios = model.model_limits?.ratios ?? []
    const limits = model.model_limits
    const durations = limits?.durations
    // A declared 0 means the model takes none of that kind.
    const declaresReferences =
      limits?.maxReferenceImages !== undefined ||
      limits?.maxReferenceVideos !== undefined ||
      limits?.maxReferenceAudios !== undefined
    const declaredModes = new Set(
      (limits?.modes ?? []).map((mode) => DECLARED_MODES[mode])
    )
    const modes = STUDIO_MODES.filter((mode) => declaredModes.has(mode))
    return [
      {
        name: model.model_name,
        label: modelDisplayName(model),
        ...studioModelIcon(model),
        ...studioModelAvailability(model),
        ...(model.prompt_max_length
          ? { promptMaxLength: model.prompt_max_length }
          : {}),
        resolutions,
        duration:
          pricing?.durationRange ??
          getModelDurationRange(model) ??
          DEFAULT_STUDIO_DURATION,
        ...(durations?.length ? { durations } : {}),
        ratios: declaredRatios.length
          ? STUDIO_RATIOS.filter(
              (ratio) => ratio === 'auto' || declaredRatios.includes(ratio)
            )
          : DEFAULT_STUDIO_RATIOS,
        ...(declaresReferences
          ? {
              referenceLimits: {
                image: limits?.maxReferenceImages ?? REFERENCE_LIMITS.image,
                video: limits?.maxReferenceVideos ?? REFERENCE_LIMITS.video,
                audio: limits?.maxReferenceAudios ?? REFERENCE_LIMITS.audio,
              },
            }
          : {}),
        ...(modes.length ? { modes } : {}),
      },
    ]
  })
}

/** Modes the model takes, every mode when it declares none. */
export function studioModesOf(
  model?: Pick<StudioModel, 'modes'>
): readonly StudioMode[] {
  return model?.modes?.length ? model.modes : STUDIO_MODES
}

/** The model plaza icon of a pricing model, when it has one. */
export function studioModelIcon(model: PricingModel): { icon?: string } {
  const icon = model.icon || model.vendor_icon
  return icon ? { icon } : {}
}

/** Whether a pricing model is listed but refusing new requests. */
export function studioModelAvailability(
  model: PricingModel
): StudioModelAvailability {
  if (!model.unavailable) return {}
  return {
    unavailable: true,
    unavailableReason: model.unavailable_reason?.trim() || undefined,
  }
}

/**
 * Model to offer in place of an unavailable one: the first available model
 * of the same category, else the first available model.
 */
export function replacementModel<
  T extends StudioModelAvailability & { name: string; group?: string },
>(models: readonly T[], current: T): T | undefined {
  const available = models.filter((model) => !model.unavailable)
  return (
    available.find((model) => model.group === current.group) ?? available[0]
  )
}

/**
 * Studio models in the model plaza's order: by administrator category, each
 * tagged with its category name and whether the category marks it
 * Recommended, then the uncategorized ones by name. The pricing list's own
 * order is not stable between requests, so it is never used as is.
 */
export function inPlazaOrder<
  T extends { name: string; group?: string; recommended?: boolean },
>(
  models: readonly PricingModel[],
  categories: readonly PricingCategory[],
  toStudioModels: (models: readonly PricingModel[]) => T[]
): T[] {
  const byName = [...models].sort((a, b) =>
    a.model_name.localeCompare(b.model_name)
  )
  const sections = groupModelsByCategory(byName, [...categories])
  if (sections.length === 0) return toStudioModels(byName)
  const badgesById = new Map(
    categories.map((category) => [category.id, category.badges ?? {}])
  )
  return sections.flatMap((section) => {
    const badges = badgesById.get(section.id) ?? {}
    return toStudioModels(section.models).map((model) => ({
      ...model,
      group: section.name,
      recommended: badges[model.name]?.includes('recommended') === true,
    }))
  })
}

/**
 * The named model, else the first available one, else the first one;
 * undefined when there are none.
 */
export function findStudioModel<
  T extends StudioModelAvailability & { name: string },
>(models: readonly T[], name: string): T | undefined {
  return (
    models.find((model) => model.name === name) ??
    models.find((model) => !model.unavailable) ??
    models[0]
  )
}

/** Prompt token of a reference, such as "图片2" for the second image. */
export function referenceToken(kind: AssetKind, index: number): string {
  return `${REFERENCE_TOKEN_NAMES[kind]}${index + 1}`
}

/** Each reference with its prompt token, numbered per kind. */
export function labelReferences(
  references: StudioAsset[]
): { asset: StudioAsset; token: string }[] {
  const seen: Record<AssetKind, number> = { image: 0, video: 0, audio: 0 }
  return references.map((asset) => {
    const token = referenceToken(asset.kind, seen[asset.kind])
    seen[asset.kind] += 1
    return { asset, token }
  })
}

/**
 * Prompt text after a reference is removed: its "@" mentions disappear and
 * later references of the same kind move down one number, so every remaining
 * mention still points at the same file.
 */
export function removeReferenceFromPrompt(
  prompt: string,
  kind: AssetKind,
  removedIndex: number
): string {
  const name = REFERENCE_TOKEN_NAMES[kind]
  const pattern = new RegExp(`@${name}(\\d+)`, 'g')
  return prompt.replace(pattern, (match, digits: string) => {
    const index = Number(digits) - 1
    if (index === removedIndex) return ''
    if (index > removedIndex) return `@${referenceToken(kind, index - 1)}`
    return match
  })
}

/**
 * The length closest to seconds that the model takes, inside its range and,
 * for a model that lists its lengths, one of them (the shorter on a tie).
 */
export function fitStudioSeconds(model: StudioModel, seconds: number): number {
  const [shortest, longest] = model.duration
  const clamped = Math.min(Math.max(seconds, shortest), longest)
  if (!model.durations?.length) return clamped
  return model.durations.reduce((best, value) =>
    Math.abs(value - clamped) < Math.abs(best - clamped) ? value : best
  )
}

/**
 * Keeps model, mode, ratio, resolution and duration inside what the available
 * models support. A mode the model does not take falls back to reference
 * files, else to the model's first mode; frame images move along as
 * references while there are none. Leaves the draft unchanged while there
 * are no models.
 */
export function fitDraftToModel(
  draft: StudioDraft,
  models: readonly StudioModel[]
): StudioDraft {
  const model = findStudioModel(models, draft.model)
  if (!model) return draft
  const ratio: StudioRatio = model.ratios.includes(draft.ratio)
    ? draft.ratio
    : 'auto'
  const modes = studioModesOf(model)
  let mode = draft.mode
  let references = draft.references
  if (!modes.includes(mode)) {
    mode = modes.includes('reference') ? 'reference' : modes[0]
    if (mode === 'reference' && references.length === 0) {
      references = draftAssets(draft)
    }
  }
  return {
    ...draft,
    model: model.name,
    mode,
    references,
    ratio,
    resolution: model.resolutions.includes(draft.resolution)
      ? draft.resolution
      : (model.resolutions.at(-1) ?? draft.resolution),
    seconds: fitStudioSeconds(model, draft.seconds),
  }
}

let nextRestoredId = 0

/**
 * Already uploaded files as ready assets, so a past request can go back on
 * the canvas. They show the public URL; once it expires the submission
 * fails and the user uploads the file again.
 */
export function restoredAssets(
  kind: AssetKind,
  urls: readonly string[]
): StudioAsset[] {
  return urls.map((url) => {
    nextRestoredId += 1
    const fileName = decodeURIComponent(
      url.split(/[?#]/)[0].split('/').pop() || url
    )
    return {
      id: `restored-${nextRestoredId}`,
      kind,
      fileName,
      previewUrl: url,
      status: 'ready',
      progress: 100,
      url,
    }
  })
}

/** The draft a submitted video request came from, to edit it again. */
export function draftFromVideoRequest(
  request: VideoTaskRequest
): Partial<StudioDraft> {
  const ratio = STUDIO_RATIOS.find((value) => value === request.ratio) ?? 'auto'
  const draft: Partial<StudioDraft> = {
    model: request.model,
    prompt: request.prompt,
    ratio,
    resolution: request.resolution,
    seconds: request.seconds,
    count: 1,
  }
  if (request.first_image_url) {
    const [firstFrame] = restoredAssets('image', [request.first_image_url])
    const [lastFrame] = restoredAssets(
      'image',
      request.last_image_url ? [request.last_image_url] : []
    )
    return {
      ...draft,
      mode: lastFrame ? 'frames' : 'image',
      firstFrame,
      lastFrame,
      references: [],
    }
  }
  const references = [
    ...restoredAssets('image', request.images ?? []),
    ...restoredAssets('video', request.videos ?? []),
    ...restoredAssets('audio', request.audios ?? []),
  ]
  return {
    ...draft,
    mode: references.length ? 'reference' : 'text',
    references,
  }
}

/** The files the draft's mode sends with the request. */
export function draftAssets(draft: StudioDraft): StudioAsset[] {
  if (draft.mode === 'text') return []
  if (draft.mode === 'reference') return draft.references
  const frames =
    draft.mode === 'image'
      ? [draft.firstFrame]
      : [draft.firstFrame, draft.lastFrame]
  return frames.flatMap((asset) => (asset ? [asset] : []))
}

/** Most reference files of each kind the model takes. */
export function referenceLimitsOf(
  model?: Pick<StudioModel, 'referenceLimits'>
): Readonly<Record<AssetKind, number>> {
  return model?.referenceLimits ?? REFERENCE_LIMITS
}

/** References past the model's limit of their kind, in upload order. */
export function excessReferences(
  references: readonly StudioAsset[],
  limits: Readonly<Record<AssetKind, number>>
): StudioAsset[] {
  const seen: Record<AssetKind, number> = { image: 0, video: 0, audio: 0 }
  return references.filter((asset) => {
    seen[asset.kind] += 1
    return seen[asset.kind] > limits[asset.kind]
  })
}

export function countReferences(
  references: StudioAsset[]
): Record<AssetKind, number> {
  const counts: Record<AssetKind, number> = { image: 0, video: 0, audio: 0 }
  for (const asset of references) counts[asset.kind] += 1
  return counts
}

/** i18n key of the reason the draft cannot be submitted, or null. */
export function validateDraft(
  draft: StudioDraft,
  model?: Pick<StudioModel, 'referenceLimits'>
): string | null {
  if (!draft.prompt.trim()) return 'Describe the video you want'
  const assets = draftAssets(draft)
  if (assets.some((asset) => asset.status === 'uploading')) {
    return 'Wait for the uploads to finish'
  }
  if (assets.some((asset) => asset.status !== 'ready' || !asset.url)) {
    return 'Remove the files that failed to upload'
  }
  if (draft.mode === 'text') return null
  if (draft.mode === 'image' || draft.mode === 'frames') {
    if (!draft.firstFrame) return 'Add a first frame image'
    return draft.mode === 'frames' && !draft.lastFrame
      ? 'Add a last frame image'
      : null
  }
  if (excessReferences(draft.references, referenceLimitsOf(model)).length > 0) {
    return 'Too many reference files'
  }
  const counts = countReferences(draft.references)
  if (counts.audio > 0 && counts.image + counts.video === 0) {
    return 'Audio needs an image or video reference too'
  }
  return null
}

/** Body of POST /pg/videos for a valid draft already fitted to its model. */
export function buildVideoRequest(fitted: StudioDraft): VideoTaskRequest {
  const body: VideoTaskRequest = {
    model: fitted.model,
    prompt: fitted.prompt.trim(),
    seconds: fitted.seconds,
    resolution: fitted.resolution,
  }
  if (fitted.ratio !== 'auto') body.ratio = fitted.ratio

  if (fitted.mode === 'text') return body
  if (fitted.mode === 'image' || fitted.mode === 'frames') {
    if (fitted.firstFrame?.url) body.first_image_url = fitted.firstFrame.url
    if (fitted.mode === 'frames' && fitted.lastFrame?.url) {
      body.last_image_url = fitted.lastFrame.url
    }
    return body
  }
  const urlsOf = (kind: AssetKind) =>
    fitted.references.flatMap((asset) =>
      asset.kind === kind && asset.url ? [asset.url] : []
    )
  const images = urlsOf('image')
  const videos = urlsOf('video')
  const audios = urlsOf('audio')
  if (images.length) body.images = images
  if (videos.length) body.videos = videos
  if (audios.length) body.audios = audios
  return body
}

export interface PriceRow {
  /** USD per output second. */
  secondPrice: number
  /** USD per million tokens when the request carries a reference video. */
  referencePricePerMillion?: number
  /** USD per output second when the request carries a reference video. */
  referenceSecondPrice?: number
  tokensPerSecond?: number
  /** USD per video of any length, for models billed per video. */
  videoPrice?: number
  /** USD per reference video second, charged on top of the output seconds. */
  inputVideoSecondPrice?: number
  /** USD per input image beyond the free ones, charged on top. */
  inputImagePrice?: number
  freeInputImages?: number
}

/**
 * Estimated charge in USD before the group discount. Requests with a
 * reference video are billed by tokens on output seconds plus reference
 * seconds, at least 2/3 of the output rounded up, which is how the server
 * settles them while the reference length is unknown. Models with a per-second
 * reference price bill those requests by output seconds alone. Models pricing
 * reference media on top add the reference length the server reserves and the
 * input images beyond the free ones.
 */
export function estimateDraftCostUSD(
  row: PriceRow,
  seconds: number,
  count: number,
  hasReferenceVideo: boolean,
  inputImages = 0
): number {
  if (row.videoPrice !== undefined) return row.videoPrice * count
  if (hasReferenceVideo && row.referenceSecondPrice !== undefined) {
    return row.referenceSecondPrice * seconds * count
  }
  if (
    hasReferenceVideo &&
    row.referencePricePerMillion !== undefined &&
    row.tokensPerSecond
  ) {
    const billedSeconds = seconds + Math.ceil((seconds * 2) / 3)
    const tokens = billedSeconds * row.tokensPerSecond
    return ((tokens * row.referencePricePerMillion) / 1_000_000) * count
  }
  const referenceCost = hasReferenceVideo
    ? (row.inputVideoSecondPrice ?? 0) * RESERVED_REFERENCE_VIDEO_SECONDS
    : 0
  const imageCost =
    (row.inputImagePrice ?? 0) *
    Math.max(inputImages - (row.freeInputImages ?? 0), 0)
  return (row.secondPrice * seconds + referenceCost + imageCost) * count
}

/** What a studio request asks for, as far as its price depends on it. */
export interface VideoCostInput {
  resolution: string
  seconds: number
  count: number
  hasReferenceVideo: boolean
  inputImages: number
}

/** Usage fields that meter what a video request generates. */
const VIDEO_QUANTITY_FIELDS = ['seconds', 'videos', 'tokens']

/**
 * The usage facts the task plugin reports for the request, field by field as
 * the model's usage schema declares them. Null when the schema has a field the
 * studio cannot fill, so no price is guessed.
 */
function videoUsageFacts(
  schema: BillingUsageSchema,
  input: VideoCostInput
): Record<string, string | number | boolean> | null {
  const facts: Record<string, string | number | boolean> = {}
  for (const [field, definition] of Object.entries(schema)) {
    const value = videoUsageFact(field, definition, input)
    if (value === null) return null
    facts[field] = value
  }
  return facts
}

function videoUsageFact(
  field: string,
  definition: BillingUsageFieldSchema,
  input: VideoCostInput
): string | number | boolean | null {
  if (field === 'resolution') return input.resolution
  if (field === 'video_input') {
    if (definition.type === 'boolean') return input.hasReferenceVideo
    const withVideo = definition.enum?.find((value) => value !== 'none')
    return input.hasReferenceVideo && withVideo ? withVideo : 'none'
  }
  if (definition.type !== 'number') return null
  switch (field) {
    case 'seconds':
      return input.seconds
    case 'videos':
      return 1
    case 'input_images':
      return input.inputImages
    case 'input_video_seconds':
      return input.hasReferenceVideo ? RESERVED_REFERENCE_VIDEO_SECONDS : 0
    case 'tokens': {
      // Reference orders are billed on output plus at least 2/3 of it.
      const billedSeconds = input.hasReferenceVideo
        ? input.seconds + Math.ceil((input.seconds * 2) / 3)
        : input.seconds
      const perSecond = VIDEO_TOKENS_PER_SECOND[input.resolution]
      return perSecond ? billedSeconds * perSecond : null
    }
  }
  return null
}

/**
 * Estimated charge in USD before the group discount, from the model's billing
 * expression run on the usage facts of the request. Null when the model has
 * no expression, its schema has a field the studio cannot fill, or the
 * expression cannot be evaluated.
 */
export function estimateVideoCostByExpressionUSD(
  model: PricingModel,
  input: VideoCostInput
): number | null {
  const schema = model.billing_usage_schema
  if (model.billing_mode !== 'tiered_expr' || !model.billing_expr || !schema) {
    return null
  }
  const usage = videoUsageFacts(schema, input)
  if (!usage) return null
  const result = evaluateBillingExpression(model.billing_expr, { usage })
  if (result.status !== 'success') return null
  // Task usage prices are per unit, so the cost is already in USD.
  return result.cost * input.count
}

/**
 * Resolutions of a video model whose price the pricing page cannot lay out as
 * a table, such as one with an unusual reference video condition: every
 * declared resolution whose plain request the expression can price. Empty for
 * models that do not generate video.
 */
function expressionPricedResolutions(model: PricingModel): string[] {
  const schema = model.billing_usage_schema
  const quantities = VIDEO_QUANTITY_FIELDS.filter(
    (field) => schema?.[field]?.type === 'number'
  )
  if (!schema || quantities.length === 0) return []
  const seconds =
    getModelDurationRange(model)?.[0] ?? DEFAULT_STUDIO_DURATION[0]
  return (schema.resolution?.enum ?? []).filter(
    (resolution) =>
      estimateVideoCostByExpressionUSD(model, {
        resolution,
        seconds,
        count: 1,
        hasReferenceVideo: false,
        inputImages: 0,
      }) !== null
  )
}
