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
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { ModelDetailsApi } from '../components/model-details-api'
import { buildSupportedParameters } from '../lib/mock-stats'
import { buildVideoSample, videoSampleRequest } from '../lib/video-code-sample'
import type { ModelLimits, PricingModel } from '../types'

vi.mock('@/hooks/use-status', () => ({
  useStatus: () => ({ status: { server_address: 'https://api.test/' } }),
}))
vi.mock('@/components/ai-elements/code-block', () => ({
  CodeBlock: (props: { code: string }) => (
    <pre data-testid='code'>{props.code}</pre>
  ),
  CodeBlockCopyButton: () => null,
}))
vi.mock('@tanstack/react-router', () => ({
  Link: (props: { to: string; children: ReactNode }) => (
    <a href={props.to}>{props.children}</a>
  ),
}))

const ENDPOINTS = { openai: { path: '/v1/chat/completions', method: 'POST' } }

function model(overrides: Partial<PricingModel>): PricingModel {
  return {
    id: 1,
    model_name: 'seedance-2.6-flash',
    quota_type: 0,
    model_ratio: 1,
    completion_ratio: 1,
    enable_groups: ['default'],
    supported_endpoint_types: ['openai'],
    ...overrides,
  }
}

const flash = model({
  model_limits: {
    minDuration: 4,
    maxDuration: 30,
    ratios: ['16:9', '9:16'],
    maxReferenceImages: 10,
    maxReferenceVideos: 5,
    maxReferenceAudios: 0,
  },
  billing_usage_schema: { resolution: { enum: ['720p', '1080p'] } },
})

describe('video model code samples', () => {
  it('shows the video task API instead of a chat request for a video model', () => {
    render(<ModelDetailsApi model={flash} endpointMap={ENDPOINTS} />)

    const code = screen.getByTestId('code').textContent
    expect(code).toContain('curl https://api.test/v1/videos \\')
    expect(code).toContain('"model": "seedance-2.6-flash"')
    expect(code).toContain('/v1/videos/$TASK_ID/content')
    expect(code).not.toContain('chat/completions')
    expect(code).not.toContain('quantum')
    expect(
      screen.getByRole('link', { name: 'Full video API docs' })
    ).toHaveAttribute('href', '/docs')
  })

  it('keeps the chat sample for a model that declares no video duration', () => {
    render(
      <ModelDetailsApi
        model={model({ model_name: 'DeepSeek-Flash' })}
        endpointMap={ENDPOINTS}
      />
    )

    expect(screen.getByTestId('code').textContent).toContain(
      'https://api.test/v1/chat/completions'
    )
  })

  it('shows no rate limit table, since the site publishes no per-group limits', () => {
    render(<ModelDetailsApi model={flash} endpointMap={ENDPOINTS} />)

    expect(screen.getByText('Supported parameters')).toBeInTheDocument()
    expect(screen.queryByText('Rate limits')).not.toBeInTheDocument()
    expect(screen.queryByText('RPM')).not.toBeInTheDocument()
  })

  it('sends the same request body in every language', () => {
    const body = {
      model: 'seedance-2.6-flash',
      prompt: 'A red sports car drifts through a rainy neon street at night',
      seconds: 5,
      resolution: '720p',
      ratio: '16:9',
    }
    expect(videoSampleRequest(flash)).toEqual(body)

    const ctx = { baseUrl: 'https://api.test', apiKeyEnv: 'API_KEY' }
    const python = buildVideoSample('python', flash, ctx)
    const node = buildVideoSample('javascript', flash, ctx)
    expect(python).toContain('"seconds": 5,\n      "resolution": "720p"')
    expect(python).toContain('f"{BASE_URL}/v1/videos/{task_id}/content"')
    expect(node).toContain('"seconds": 5,\n    "resolution": "720p"')
    expect(node).toContain('`${BASE_URL}/v1/videos/${taskId}/content`')
  })

  const limitCases: {
    name: string
    limits: ModelLimits
    expected: Record<string, unknown>
  }[] = [
    {
      name: 'a fixed-length model uses a length it offers',
      limits: { minDuration: 15, maxDuration: 15, durations: [15] },
      expected: { seconds: 15 },
    },
    {
      name: 'a short-clip model stays inside its range',
      limits: { minDuration: 2, maxDuration: 4 },
      expected: { seconds: 4 },
    },
    {
      name: 'a reference-only model sends a reference image',
      limits: { minDuration: 4, maxDuration: 12, modes: ['reference'] },
      expected: { seconds: 5, images: ['https://example.com/reference.jpg'] },
    },
    {
      name: 'a first-and-last-frame model sends both frames',
      limits: { minDuration: 5, maxDuration: 10, modes: ['first_last_frame'] },
      expected: {
        seconds: 5,
        first_image_url: 'https://example.com/reference.jpg',
        last_image_url: 'https://example.com/reference.jpg',
      },
    },
  ]

  it.each(limitCases)('$name', (c) => {
    const request = videoSampleRequest(model({ model_limits: c.limits }))

    expect(request).toMatchObject(c.expected)
    expect(request).not.toHaveProperty('resolution')
  })

  it('lists the task API parameters with the limits the model declares', () => {
    const params = buildSupportedParameters(flash)

    expect(params.map((p) => p.name)).toEqual([
      'prompt',
      'seconds',
      'resolution',
      'ratio',
      'images',
      'videos',
    ])
    expect(params[1].range).toBe('4 ~ 30')
    expect(params[2].enumValues).toEqual(['720p', '1080p'])
    expect(params[4].range).toBe('≤ 10')
  })
})
