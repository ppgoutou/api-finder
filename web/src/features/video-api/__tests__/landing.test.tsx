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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { getLandingPage } from '../api'
import { VideoApiLanding } from '../index'
import type { LandingPage } from '../types'

vi.mock('@/components/layout', () => ({
  PublicLayout: (props: { children: ReactNode }) => (
    <main>{props.children}</main>
  ),
}))

vi.mock('@tanstack/react-router', () => ({
  Link: (props: {
    to: string
    params?: { modelId?: string }
    children: ReactNode
    className?: string
  }) => (
    <a
      href={
        props.params?.modelId ? `/pricing/${props.params.modelId}` : props.to
      }
    >
      {props.children}
    </a>
  ),
  useNavigate: () => vi.fn(),
}))

vi.mock('@/features/errors/not-found-error', () => ({
  NotFoundError: () => <p>not found</p>,
}))

// Prices have not loaded, so the page links each model's pricing page.
vi.mock('@/features/pricing/hooks', () => ({
  usePricingData: () => ({
    models: [],
    categories: [],
    priceRate: 1,
    usdExchangeRate: 1,
  }),
  useCardPerformance: () => new Map(),
}))
vi.mock('@/features/pricing/hooks/use-vip-price-context', () => ({
  useVipPriceContext: () => undefined,
}))

vi.mock('../api', () => ({
  getLandingPage: vi.fn(),
  getLandingHub: vi.fn(),
}))

const page: LandingPage = {
  slug: 'seedance-2-0',
  name: 'Seedance 2.0',
  kind: 'video',
  title: 'Seedance 2.0 API',
  description: 'd',
  intro: 'Seedance 2.0 is ByteDance video model.',
  highlights: ['480p to 1080p'],
  sections: [{ heading: 'How billing works', body: 'Per second.' }],
  faq: [{ question: 'Is Seedance 2.0 open source?', answer: 'No.' }],
  href: '/video-api/seedance-2-0',
  models: [
    {
      id: 'seedance-2.0-fast-YH',
      href: '/pricing/seedance-2.0-fast-YH',
      name: 'Seedance 2.0 Fast (F)',
      summary: '',
    },
  ],
  related: [{ href: '/video-api/wan-3', label: 'Wan 3.0 API' }],
  sample: 'curl https://api.example.com/v1/videos',
}

function renderLanding(kind: 'video' | 'image' = 'video') {
  const client = new QueryClient()
  return render(
    <QueryClientProvider client={client}>
      <VideoApiLanding slug='seedance-2-0' kind={kind} />
    </QueryClientProvider>
  )
}

describe('VideoApiLanding', () => {
  it('shows the family copy, FAQ, sample and model links when the page exists', async () => {
    vi.mocked(getLandingPage).mockResolvedValue({ success: true, data: page })

    renderLanding()

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Seedance 2.0 API',
      })
    ).toBeInTheDocument()
    expect(screen.getByText('Is Seedance 2.0 open source?')).toBeInTheDocument()
    // The sample is coloured token by token, so read the block as a whole.
    expect(screen.getByRole('figure').textContent).toContain(
      'curl https://api.example.com/v1/videos'
    )
    expect(
      screen.getByRole('link', { name: 'Seedance 2.0 Fast (F)' })
    ).toHaveAttribute('href', '/pricing/seedance-2.0-fast-YH')
    expect(screen.getByRole('link', { name: 'Wan 3.0 API' })).toHaveAttribute(
      'href',
      '/video-api/wan-3'
    )
  })

  it('asks for an image family and links the image index on image pages', async () => {
    vi.mocked(getLandingPage).mockResolvedValue({
      success: true,
      data: { ...page, kind: 'image', related: [] },
    })

    renderLanding('image')

    expect(
      await screen.findByRole('link', { name: 'Image APIs' })
    ).toHaveAttribute('href', '/image-api')
    expect(getLandingPage).toHaveBeenLastCalledWith(
      'image',
      'seedance-2-0',
      'en'
    )
  })

  it('shows the not-found page when the server has no such family', async () => {
    vi.mocked(getLandingPage).mockRejectedValue(new Error('404'))

    renderLanding()

    expect(await screen.findByText('not found')).toBeInTheDocument()
  })
})
