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
import { describe, expect, test } from 'vitest'

import {
  getImagePricing,
  getOfficialVideoPricing,
  getPerVideoPricing,
  getReferenceOrderExample,
  getTokenVideoPricing,
  getVideoPricing,
  isVideoPricingSchema,
} from '../lib/video-pricing'
import type { BillingUsageSchema, PricingModel } from '../types'

const VIDEO_SCHEMA: BillingUsageSchema = {
  seconds: { type: 'number', unit: 'second' },
  reference_video_tokens: { type: 'number', unit: 'token' },
  resolution: { enum: ['480p', '720p', '1080p'] },
}

function videoModel(
  billingExpr: string,
  overrides: Partial<PricingModel> = {}
): PricingModel {
  return {
    id: 1,
    model_name: 'seedance-2.5',
    quota_type: 0,
    model_ratio: 1,
    completion_ratio: 1,
    enable_groups: ['default'],
    billing_mode: 'tiered_expr',
    billing_expr: billingExpr,
    billing_usage_schema: VIDEO_SCHEMA,
    model_limits: { minDuration: 4, maxDuration: 30 },
    ...overrides,
  }
}

const SEEDANCE_25_EXPR =
  'u("resolution") == "480p" ? tier("480p", u("reference_video_tokens") * 40 / 1000000 + u("seconds") * 0.6) : ' +
  'u("resolution") == "720p" ? tier("720p", u("reference_video_tokens") * 42 / 1000000 + u("seconds") * 1.5) : ' +
  'tier("1080p", u("reference_video_tokens") * 46 / 1000000 + u("seconds") * 3.7)'

describe('video pricing', () => {
  test('lists per-second and per-million reference prices per resolution in schema order', () => {
    const pricing = getVideoPricing(videoModel(SEEDANCE_25_EXPR))

    expect(pricing?.rows).toEqual([
      {
        option: '480p',
        secondPrice: 0.6,
        referencePricePerMillion: 40,
        tokensPerSecond: 10044,
      },
      {
        option: '720p',
        secondPrice: 1.5,
        referencePricePerMillion: 42,
        tokensPerSecond: 21600,
      },
      {
        option: '1080p',
        secondPrice: 3.7,
        referencePricePerMillion: 46,
        tokensPerSecond: 48600,
      },
    ])
    expect(pricing?.hasReferencePricing).toBe(true)
    expect(pricing?.durationRange).toEqual([4, 30])
  })

  test('omits the duration range for models whose plugin declares none', () => {
    const pricing = getVideoPricing(
      videoModel(SEEDANCE_25_EXPR, {
        model_name: 'unknown-video',
        model_limits: { ratios: ['16:9'] },
      })
    )

    expect(pricing?.durationRange).toBeUndefined()
  })

  test('keeps the generic display when an option adds a per-request charge', () => {
    const pricing = getVideoPricing(
      videoModel(
        'u("resolution") == "480p" ? tier("480p", u("seconds") * 0.6 + 0.1) : tier("720p", u("seconds") * 1.5)'
      )
    )

    expect(pricing).toBeNull()
  })

  test('keeps the generic display when request rules adjust the price', () => {
    const pricing = getVideoPricing(
      videoModel(
        `(${SEEDANCE_25_EXPR}) * (header("x-priority") == "high" ? 2 : 1)`
      )
    )

    expect(pricing).toBeNull()
  })

  test('recognizes only one-enum schemas metered in seconds with an optional token field', () => {
    expect(isVideoPricingSchema(VIDEO_SCHEMA)).toBe(true)
    expect(
      isVideoPricingSchema({
        seconds: { type: 'number', unit: 'second' },
        resolution: { enum: ['480p'] },
      })
    ).toBe(true)
    expect(
      isVideoPricingSchema({
        seconds: { type: 'number', unit: 'second' },
        resolution: { enum: ['480p'] },
        mode: { enum: ['std', 'pro'] },
      })
    ).toBe(false)
    expect(
      isVideoPricingSchema({
        tokens: { type: 'number', unit: 'token' },
        resolution: { enum: ['480p'] },
      })
    ).toBe(false)
  })

  test('bills a short reference video as 2/3 of the output, rounded up', () => {
    const pricing = getVideoPricing(videoModel(SEEDANCE_25_EXPR))
    if (!pricing) throw new Error('expected video pricing')

    const example = getReferenceOrderExample(pricing, 5, 15, '720p')

    expect(example).toMatchObject({
      option: '720p',
      billedReferenceSeconds: 10,
      tokens: 540000,
      pricePerMillion: 42,
    })
    expect(example?.cost).toBeCloseTo(22.68)
  })

  test('bills a long reference video by its own length', () => {
    const pricing = getVideoPricing(videoModel(SEEDANCE_25_EXPR))
    if (!pricing) throw new Error('expected video pricing')

    const example = getReferenceOrderExample(pricing, 12, 15, '720p')

    expect(example?.billedReferenceSeconds).toBe(12)
    expect(example?.tokens).toBe(27 * 21600)
  })

  test('prices the only option of a single-resolution model from one unconditional tier', () => {
    const pricing = getVideoPricing(
      videoModel('tier("720p", u("seconds") * 0.27)', {
        billing_usage_schema: {
          seconds: { type: 'number', unit: 'second' },
          resolution: { enum: ['720p'] },
        },
      })
    )

    expect(pricing?.rows).toEqual([
      { option: '720p', secondPrice: 0.27, tokensPerSecond: 21600 },
    ])
    expect(pricing?.hasReferencePricing).toBe(false)
  })

  test('keeps the generic display for an unconditional tier when several options exist', () => {
    expect(
      getVideoPricing(videoModel('tier("base", u("seconds") * 0.27)'))
    ).toBeNull()
  })

  test('reads the official price from its own expression and ignores the charged one', () => {
    const model = videoModel(SEEDANCE_25_EXPR, {
      official_price_expr: SEEDANCE_25_EXPR.replaceAll('* 0.6)', '* 0.9)'),
    })

    expect(getOfficialVideoPricing(model)?.rows[0].secondPrice).toBe(0.9)
    expect(getVideoPricing(model)?.rows[0].secondPrice).toBe(0.6)
    expect(
      getOfficialVideoPricing({ ...model, official_price_expr: ' ' })
    ).toBeNull()
  })
})

describe('per-second video pricing with a reference video switch', () => {
  const SWITCH_SCHEMA: BillingUsageSchema = {
    seconds: { type: 'number', unit: 'second' },
    video_input: { enum: ['none', 'video'] },
    resolution: { enum: ['480p', '720p', '1080p'] },
  }
  const SWITCH_EXPR =
    'u("resolution") == "480p" && u("video_input") == "none" ? tier("480p·none", u("seconds") * 0.5) : ' +
    'u("resolution") == "480p" && u("video_input") == "video" ? tier("480p·video", u("seconds") * 0.65) : ' +
    'u("resolution") == "720p" && u("video_input") == "none" ? tier("720p·none", u("seconds") * 0.8) : ' +
    'u("resolution") == "720p" && u("video_input") == "video" ? tier("720p·video", u("seconds") * 1.05) : ' +
    'u("resolution") == "1080p" && u("video_input") == "none" ? tier("1080p·none", u("seconds") * 1.45) : ' +
    'tier("1080p·video", u("seconds") * 1.9)'

  function switchModel(expression: string): PricingModel {
    return videoModel(expression, { billing_usage_schema: SWITCH_SCHEMA })
  }

  test('lists the plain and reference price per second of each resolution', () => {
    const pricing = getVideoPricing(switchModel(SWITCH_EXPR))

    expect(pricing?.optionField).toBe('resolution')
    expect(pricing?.hasReferencePricing).toBe(true)
    expect(
      pricing?.rows.map((row) => [
        row.option,
        row.secondPrice,
        row.referenceSecondPrice,
      ])
    ).toEqual([
      ['480p', 0.5, 0.65],
      ['720p', 0.8, 1.05],
      ['1080p', 1.45, 1.9],
    ])
    expect(pricing?.rows[0].referencePricePerMillion).toBeUndefined()
  })

  test('reads a boolean video_input switch tested only on reference tiers', () => {
    const pricing = getVideoPricing(
      videoModel(
        'u("resolution") == "480p" && u("video_input") == true ? tier("480p_video", u("seconds") * 0.65) : ' +
          'u("resolution") == "480p" ? tier("480p", u("seconds") * 0.5) : ' +
          'u("resolution") == "720p" && u("video_input") == true ? tier("720p_video", u("seconds") * 1.05) : ' +
          'tier("720p", u("seconds") * 0.8)',
        {
          billing_usage_schema: {
            seconds: { type: 'number', unit: 'second' },
            video_input: { type: 'boolean' },
            resolution: { enum: ['480p', '720p'] },
          },
        }
      )
    )

    expect(pricing?.hasReferencePricing).toBe(true)
    expect(
      pricing?.rows.map((row) => [
        row.option,
        row.secondPrice,
        row.referenceSecondPrice,
      ])
    ).toEqual([
      ['480p', 0.5, 0.65],
      ['720p', 0.8, 1.05],
    ])
  })

  test('ignores tiers for resolutions the model does not accept', () => {
    const pricing = getVideoPricing(
      videoModel(
        'u("resolution") == "480p" && u("video_input") == true ? tier("480p_video", u("seconds") * 0.65) : ' +
          'u("resolution") == "480p" ? tier("480p", u("seconds") * 0.5) : ' +
          'u("resolution") == "720p" && u("video_input") == true ? tier("720p_video", u("seconds") * 1.05) : ' +
          'u("resolution") == "720p" ? tier("720p", u("seconds") * 0.8) : ' +
          'u("resolution") == "1080p" && u("video_input") == true ? tier("1080p_video", u("seconds") * 1.9) : ' +
          'tier("1080p", u("seconds") * 1.45)',
        {
          billing_usage_schema: {
            seconds: { type: 'number', unit: 'second' },
            video_input: { type: 'boolean' },
            resolution: { enum: ['480p', '720p'] },
          },
        }
      )
    )

    expect(
      pricing?.rows.map((row) => [
        row.option,
        row.secondPrice,
        row.referenceSecondPrice,
      ])
    ).toEqual([
      ['480p', 0.5, 0.65],
      ['720p', 0.8, 1.05],
    ])
  })

  test('recognizes the switch only when its values are none and one other', () => {
    expect(isVideoPricingSchema(SWITCH_SCHEMA)).toBe(true)
    expect(
      isVideoPricingSchema({
        ...SWITCH_SCHEMA,
        video_input: { enum: ['none', 'video', 'audio'] },
      })
    ).toBe(false)
    expect(
      isVideoPricingSchema({
        ...SWITCH_SCHEMA,
        reference_video_tokens: { type: 'number', unit: 'token' },
      })
    ).toBe(false)
  })

  test('does not read any other none/value enum as a reference switch', () => {
    const { video_input: switchField, ...base } = SWITCH_SCHEMA
    const schema = { ...base, audio_input: switchField }

    expect(isVideoPricingSchema(schema)).toBe(false)
    expect(
      getVideoPricing(
        videoModel(SWITCH_EXPR.replaceAll('video_input', 'audio_input'), {
          billing_usage_schema: schema,
        })
      )
    ).toBeNull()
  })

  test('reads a single-resolution model from its reference switch alone', () => {
    const pricing = getVideoPricing(
      videoModel(
        'u("video_input") == "video" ? tier("video", u("seconds") * 1.05) : tier("none", u("seconds") * 0.8)',
        {
          billing_usage_schema: {
            ...SWITCH_SCHEMA,
            resolution: { enum: ['720p'] },
          },
        }
      )
    )

    expect(pricing?.rows).toHaveLength(1)
    expect(pricing?.rows[0]).toMatchObject({
      option: '720p',
      secondPrice: 0.8,
      referenceSecondPrice: 1.05,
    })
  })

  test('keeps the generic display when a resolution has no reference price', () => {
    const expression =
      'u("resolution") == "480p" && u("video_input") == "none" ? tier("480p·none", u("seconds") * 0.5) : ' +
      'u("resolution") == "480p" && u("video_input") == "video" ? tier("480p·video", u("seconds") * 0.65) : ' +
      'u("resolution") == "720p" && u("video_input") == "none" ? tier("720p·none", u("seconds") * 0.8) : ' +
      'tier("1080p·none", u("seconds") * 1.45)'

    expect(getVideoPricing(switchModel(expression))).toBeNull()
  })

  test('keeps the generic display when a resolution has only a reference price', () => {
    const expression =
      'u("resolution") == "480p" && u("video_input") == "none" ? tier("480p·none", u("seconds") * 0.5) : ' +
      'u("resolution") == "480p" && u("video_input") == "video" ? tier("480p·video", u("seconds") * 0.65) : ' +
      'tier("720p·video", u("seconds") * 1.05)'

    expect(getVideoPricing(switchModel(expression))).toBeNull()
  })
})

describe('per-video pricing', () => {
  const PER_VIDEO_SCHEMA: BillingUsageSchema = {
    resolution: { enum: ['720p'] },
    videos: { type: 'number', unit: 'count' },
  }

  test('reads the flat price of a single-resolution model billed per video', () => {
    const pricing = getPerVideoPricing(
      videoModel('tier("base", u("videos") * 1.28)', {
        model_name: 'seedance-2.5-G2-V',
        billing_usage_schema: PER_VIDEO_SCHEMA,
      })
    )

    expect(pricing).toEqual({
      optionField: 'resolution',
      hasReferencePricing: false,
      durationRange: [4, 30],
      rows: [{ option: '720p', secondPrice: 0, videoPrice: 1.28 }],
    })
  })

  test('returns null for per-second models, items counted by another option and per-video models with a fixed charge', () => {
    expect(getPerVideoPricing(videoModel(SEEDANCE_25_EXPR))).toBeNull()
    expect(
      getPerVideoPricing(
        videoModel('tier("music", u("clips") * 0.22)', {
          billing_usage_schema: {
            action: { enum: ['music'] },
            clips: { type: 'number', unit: 'count' },
          },
        })
      )
    ).toBeNull()
    expect(
      getPerVideoPricing(
        videoModel('tier("base", u("videos") * 1.28 + 0.5)', {
          billing_usage_schema: PER_VIDEO_SCHEMA,
        })
      )
    ).toBeNull()
  })

  const TOKEN_SCHEMA: BillingUsageSchema = {
    resolution: { enum: ['480p', '720p'] },
    tokens: { type: 'number', unit: 'token' },
    video_input: { enum: ['none', 'video'] },
  }

  test('derives per-second prices of token-billed models from plain orders', () => {
    const pricing = getTokenVideoPricing(
      videoModel(
        'u("resolution") == "480p" && u("video_input") == "video" ? tier("480p·video", u("tokens") * 9.984 / 1000000) : ' +
          'u("resolution") == "480p" && u("video_input") == "none" ? tier("480p·none", u("tokens") * 16.692 / 1000000) : ' +
          'u("resolution") == "720p" && u("video_input") == "video" ? tier("720p·video", u("tokens") * 9.984 / 1000000) : ' +
          'tier("720p·none", u("tokens") * 16 / 1000000)',
        { model_name: 'seedance-2-5-lite', billing_usage_schema: TOKEN_SCHEMA }
      )
    )

    expect(pricing?.hasReferencePricing).toBe(true)
    expect(pricing?.durationRange).toEqual([4, 30])
    expect(
      pricing?.rows.map((row) => [row.option, row.tokensPerSecond])
    ).toEqual([
      ['480p', 10044],
      ['720p', 21600],
    ])
    expect(pricing?.rows[0].secondPrice).toBeCloseTo(0.167654, 6)
    expect(pricing?.rows[1].secondPrice).toBeCloseTo(0.3456, 6)
  })

  test('takes tokens per second from the plugin examples when it publishes them', () => {
    const pricing = getTokenVideoPricing(
      videoModel(
        'u("resolution") == "480p" && u("video_input") == "video" ? tier("480p·video", u("tokens") * 9.984 / 1000000) : ' +
          'u("resolution") == "480p" && u("video_input") == "none" ? tier("480p·none", u("tokens") * 16.692 / 1000000) : ' +
          'u("resolution") == "720p" && u("video_input") == "video" ? tier("720p·video", u("tokens") * 9.984 / 1000000) : ' +
          'tier("720p·none", u("tokens") * 16 / 1000000)',
        {
          model_name: 'A-seedance-2.5-P',
          billing_usage_schema: TOKEN_SCHEMA,
          billing_usage_examples: [
            {
              label: '480p · 5s',
              facts: { tokens: 48038, video_input: 'none', resolution: '480p' },
            },
            {
              label: '480p · 5s · ref video',
              facts: {
                tokens: 81664,
                video_input: 'video',
                resolution: '480p',
              },
            },
          ],
        }
      )
    )

    expect(
      pricing?.rows.map((row) => [row.option, row.tokensPerSecond])
    ).toEqual([
      ['480p', 9607.6],
      ['720p', 21600],
    ])
    expect(pricing?.rows[0].secondPrice).toBeCloseTo(0.16037, 6)
  })

  test('reads a single-resolution token model and rejects per-second schemas', () => {
    const pricing = getTokenVideoPricing(
      videoModel(
        'u("video_input") == "video" ? tier("720p·video", u("tokens") * 5 / 1000000) : tier("720p·none", u("tokens") * 8 / 1000000)',
        {
          billing_usage_schema: {
            ...TOKEN_SCHEMA,
            resolution: { enum: ['720p'] },
          },
        }
      )
    )
    expect(pricing?.rows).toEqual([
      { option: '720p', secondPrice: 0.1728, tokensPerSecond: 21600 },
    ])
    expect(getTokenVideoPricing(videoModel(SEEDANCE_25_EXPR))).toBeNull()
  })
})

describe('video models pricing reference media on top', () => {
  const MEDIA_SCHEMA: BillingUsageSchema = {
    seconds: { type: 'number', unit: 'second' },
    resolution: { enum: ['480P', '768P'] },
    input_images: { type: 'number', unit: 'count' },
    input_video_seconds: { type: 'number', unit: 'second' },
  }
  const MEDIA_EXPR =
    'u("resolution") == "768P" ? tier("768P", (u("seconds") * 10 + u("input_video_seconds") * 20 + max(u("input_images") - 2, 0) * 40) / 5) : ' +
    'tier("480P", (u("seconds") * 5 + u("input_video_seconds") * 15 + max(u("input_images") - 2, 0) * 40) / 5)'

  test('reads each price and the free images when an allowance is priced', () => {
    const pricing = getVideoPricing(
      videoModel(MEDIA_EXPR, {
        billing_usage_schema: MEDIA_SCHEMA,
        model_limits: { minDuration: 5, maxDuration: 15 },
      })
    )

    expect(pricing?.rows).toMatchObject([
      {
        option: '480P',
        secondPrice: 1,
        inputVideoSecondPrice: 3,
        inputImagePrice: 8,
        freeInputImages: 2,
      },
      {
        option: '768P',
        secondPrice: 2,
        inputVideoSecondPrice: 4,
        inputImagePrice: 8,
        freeInputImages: 2,
      },
    ])
    expect(pricing?.hasReferencePricing).toBe(false)
    expect(pricing?.durationRange).toEqual([5, 15])
  })

  test('reads an image price without an allowance as none free', () => {
    const pricing = getVideoPricing(
      videoModel(
        'tier("768P", u("seconds") * 2 + u("input_images") * 3 + u("input_video_seconds") * 0)',
        {
          billing_usage_schema: {
            ...MEDIA_SCHEMA,
            resolution: { enum: ['768P'] },
          },
        }
      )
    )

    expect(pricing?.rows[0]).toMatchObject({
      secondPrice: 2,
      inputImagePrice: 3,
      freeInputImages: 0,
    })
    expect(pricing?.rows[0].inputVideoSecondPrice).toBeUndefined()
  })

  test.each([
    ['a floor other than zero', 'max(u("input_images") - 2, 1)'],
    ['an allowance on another field', 'max(u("unknown") - 2, 0)'],
    ['a max of two usages', 'max(u("input_images"), u("seconds"))'],
  ])('gives no video pricing for %s', (_name, term) => {
    const expression = `tier("768P", u("seconds") * 2 + ${term} * 3)`
    expect(
      getVideoPricing(
        videoModel(expression, {
          billing_usage_schema: {
            ...MEDIA_SCHEMA,
            resolution: { enum: ['768P'] },
          },
        })
      )
    ).toBeNull()
  })

  test('still rejects a second unknown per-second field', () => {
    expect(
      isVideoPricingSchema({
        seconds: { type: 'number', unit: 'second' },
        other_seconds: { type: 'number', unit: 'second' },
        resolution: { enum: ['768P'] },
      })
    ).toBe(false)
  })
})

describe('published prices', () => {
  // What the server publishes to non-administrators: prices multiplied by the
  // factor moved out of the group ratio, the expression otherwise unchanged.
  const FACTOR = 2.5
  const PUBLISHED_SEEDANCE_25_EXPR =
    'u("resolution") == "480p" ? tier("480p", u("reference_video_tokens") * 100 / 1000000 + u("seconds") * 1.5) : ' +
    'u("resolution") == "720p" ? tier("720p", u("reference_video_tokens") * 105 / 1000000 + u("seconds") * 3.75) : ' +
    'tier("1080p", u("reference_video_tokens") * 115 / 1000000 + u("seconds") * 9.25)'

  test('reads scaled prices at the factor when an expression is published scaled', () => {
    const original = getVideoPricing(videoModel(SEEDANCE_25_EXPR))
    const published = getVideoPricing(videoModel(PUBLISHED_SEEDANCE_25_EXPR))

    expect(published?.rows.map((row) => row.option)).toEqual(
      original?.rows.map((row) => row.option)
    )
    published?.rows.forEach((row, index) => {
      const source = original?.rows[index]
      expect(row.secondPrice).toBeCloseTo((source?.secondPrice ?? 0) * FACTOR)
      expect(row.referencePricePerMillion).toBeCloseTo(
        (source?.referencePricePerMillion ?? 0) * FACTOR
      )
    })
  })
})

describe('image pricing with tiers the model does not declare', () => {
  const imageModel = (
    billingExpr: string,
    schema: BillingUsageSchema
  ): PricingModel =>
    videoModel(billingExpr, {
      model_name: 'nanobanana-3',
      billing_usage_schema: schema,
      model_limits: undefined,
    })
  const RESOLUTION_SCHEMA: BillingUsageSchema = {
    image_count: { type: 'number', unit: 'count' },
    resolution: { enum: ['1K', '2K', '4K'] },
  }

  test('ignores a fallback tier left over once every declared resolution is priced', () => {
    const pricing = getImagePricing(
      imageModel(
        'u("resolution") == "1K" ? tier("1K", u("image_count") * 0.02) : ' +
          'u("resolution") == "2K" ? tier("2K", u("image_count") * 0.03) : ' +
          'u("resolution") == "4K" ? tier("4K", u("image_count") * 0.04) : ' +
          'tier("8K", u("image_count") * 0.06)',
        RESOLUTION_SCHEMA
      )
    )

    expect(pricing).toEqual({
      optionField: 'resolution',
      rows: [
        { option: '1K', price: 0.02 },
        { option: '2K', price: 0.03 },
        { option: '4K', price: 0.04 },
      ],
    })
  })

  test('keeps the generic display when a declared resolution has no price of its own', () => {
    const pricing = getImagePricing(
      imageModel(
        'u("resolution") == "1K" ? tier("1K", u("image_count") * 0.02) : ' +
          'u("resolution") == "8K" ? tier("8K", u("image_count") * 0.06) : ' +
          'tier("rest", u("image_count") * 0.04)',
        RESOLUTION_SCHEMA
      )
    )

    expect(pricing).toBeNull()
  })
})
