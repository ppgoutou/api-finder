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
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { TFunction } from 'i18next'
import { describe, expect, it, vi } from 'vitest'

import { ModelCard } from '../components/model-card'
import { getCardSpecTags } from '../lib/card-specs'
import { getVideoPricing } from '../lib/video-pricing'
import type { ModelLimits, PricingModel } from '../types'

// Interpolates like i18next with English keys, so labels read as in English.
const t = ((key: string, options?: Record<string, unknown>) =>
  key.replaceAll(/\{\{(\w+)\}\}/g, (_, name: string) =>
    String(options?.[name])
  )) as unknown as TFunction

/** A per-second video model that bills reference video seconds like output. */
function happyWan(overrides: Partial<PricingModel> = {}): PricingModel {
  return {
    id: 1,
    model_name: 'happywan',
    description: 'A long description that the card no longer shows.',
    quota_type: 0,
    model_ratio: 1,
    completion_ratio: 1,
    billing_mode: 'tiered_expr',
    billing_expr:
      'u("resolution") == "480p" ? tier("480p", (u("seconds") + u("input_video_seconds")) * 0.02) : tier("720p", (u("seconds") + u("input_video_seconds")) * 0.04)',
    billing_usage_schema: {
      resolution: { enum: ['480p', '720p'] },
      seconds: { type: 'number', unit: 'second' },
      input_video_seconds: { type: 'number', unit: 'second' },
    },
    model_limits: {
      minDuration: 4,
      maxDuration: 45,
      ratios: ['16:9', '9:16', '1:1', '21:9', '4:3', '3:4'],
      maxReferenceImages: 50,
      maxReferenceVideos: 10,
      maxReferenceAudios: 10,
      modes: ['text', 'reference'],
    },
    enable_groups: ['default'],
    group_ratio: { default: 1 },
    ...overrides,
  }
}

function labels(limits: ModelLimits, kind: 'video' | 'image' = 'video') {
  return getCardSpecTags({ model_limits: limits }, kind, null, t).map(
    (tag) => tag.label
  )
}

describe('card spec tags', () => {
  it('lists a fully specified video model as duration, ratios, modes and references', () => {
    const model = happyWan()

    const tags = getCardSpecTags(model, 'video', getVideoPricing(model), t)

    expect(tags.map((tag) => tag.label)).toEqual([
      '4–45 s',
      'All ratios',
      'Text to video',
      'Reference generation',
      'Ref images 50',
      'Ref videos 10',
      'Ref audio 10',
    ])
    const charged = tags.filter((tag) => tag.tone === 'charge')
    expect(charged.map((tag) => tag.key)).toEqual(['ref-videos'])
    expect(charged[0].tip).toMatch(/added to the length you generate/)
  })

  it('shows one length when the minimum and maximum are the same', () => {
    expect(labels({ minDuration: 15, maxDuration: 15 })).toContain('15 s')
  })

  it('names up to three ratios and counts more that are not all the common ones', () => {
    expect(labels({ ratios: ['16:9', '9:16', '21:9'] }, 'image')).toContain(
      '16:9 / 9:16 / 21:9'
    )
    const tags = getCardSpecTags(
      { model_limits: { ratios: ['16:9', '9:16', '1:1', '4:3', '3:4'] } },
      'video',
      null,
      t
    )
    expect(tags[0]).toMatchObject({
      label: '5 ratios',
      title: '16:9 / 9:16 / 1:1 / 4:3 / 3:4',
    })
  })

  it('leaves out reference media a model does not take and keeps text to video', () => {
    expect(
      labels({
        maxReferenceImages: 0,
        maxReferenceVideos: 0,
        maxReferenceAudios: 0,
        modes: ['text', 'first_frame', 'first_last_frame'],
      })
    ).toEqual(['Text to video', 'First frame', 'First and last frame'])
  })

  it('offers image to image only to an image model that takes reference images', () => {
    expect(labels({ maxReferenceImages: 0 }, 'image')).toEqual([
      'Text to image',
    ])
    expect(labels({ maxReferenceImages: 10 }, 'image')).toEqual([
      'Text to image',
      'Image to image',
      'Ref images 10',
    ])
  })

  it('gives no tags to a model that declares no limits', () => {
    expect(getCardSpecTags({}, 'video', null, t)).toEqual([])
  })
})

describe('model card spec tags', () => {
  it('replaces the description and the extra-cost note with tags, the reference video one explaining its cost on click', async () => {
    const user = userEvent.setup()
    render(<ModelCard model={happyWan()} onClick={vi.fn()} />)

    expect(
      screen.getByRole('list', { name: 'Model specs' })
    ).toBeInTheDocument()
    expect(
      screen.queryByText('A long description that the card no longer shows.')
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText('Reference videos and extra input images cost more')
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Ref videos 10/ }))

    expect(
      await screen.findByText(/added to the length you generate/)
    ).toBeVisible()
  })

  it('keeps room for two rows of tags when the tags fit on one, so prices line up across cards', () => {
    render(
      <ModelCard
        model={happyWan({
          model_limits: { minDuration: 4, maxDuration: 30 },
        })}
        onClick={vi.fn()}
      />
    )

    const specs = screen.getByRole('list', { name: 'Model specs' })
    expect(specs).toHaveClass('min-h-13.5', 'content-start')
  })

  it('keeps the description of a model without specs', () => {
    render(
      <ModelCard
        model={happyWan({
          billing_mode: undefined,
          billing_expr: undefined,
          billing_usage_schema: undefined,
          model_limits: undefined,
          model_price: 0.01,
          quota_type: 1,
        })}
        onClick={vi.fn()}
      />
    )

    expect(
      screen.getByText('A long description that the card no longer shows.')
    ).toBeVisible()
    expect(
      screen.queryByRole('list', { name: 'Model specs' })
    ).not.toBeInTheDocument()
  })
})
